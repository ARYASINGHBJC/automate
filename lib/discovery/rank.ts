// Copyright (c) 2024 gsync
// Adapted from Gsync/jobsync's MIT-licensed ATS ranking logic.
// Source: https://github.com/Gsync/jobsync/blob/main/src/lib/scraper/ats/rank.ts

export type JobText = { title: string; description: string; location?: string; postedAt?: string };
export type RankComponents = { titleScore: number; keywordScore: number; locationMatch: boolean; titleHits: string[]; keywordHits: string[] };
const TITLE_WEIGHT = 0.6;
const SKILL_WEIGHT = 0.4;
const TITLE_STOP = new Set(["of", "and", "the", "a", "an", "for", "to", "in", "at", "with", "or"]);

function tokenize(value: string) {
  return value.toLowerCase().split(/[^a-z0-9+#]+/).filter(token => token.length > 1 && !TITLE_STOP.has(token));
}

function termInText(text: string, term: string) {
  const clean = term.trim().toLowerCase();
  if (!clean) return false;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, "i").test(text);
}

export function buildIdf(corpus: JobText[]) {
  const haystacks = corpus.map(job => `${job.title} ${job.description}`.toLowerCase());
  const denominator = Math.log(haystacks.length + 1);
  const cache = new Map<string, number>();
  return (term: string) => {
    if (!haystacks.length || !denominator) return 1;
    const key = term.trim().toLowerCase();
    if (!key) return 0;
    const previous = cache.get(key);
    if (previous !== undefined) return previous;
    const frequency = haystacks.filter(text => termInText(text, key)).length;
    const score = Math.log((haystacks.length + 1) / (frequency + 1)) / denominator;
    cache.set(key, score);
    return score;
  };
}

export function locationMatches(location = "", targets: string[] = []) {
  if (!targets.length) return true;
  return targets.some(target => termInText(location.toLowerCase(), target));
}

export function scoreJob(job: JobText, roles: string[], skills: string[], idf: (term: string) => number) {
  const targetTokens = new Set(roles.flatMap(tokenize));
  const titleTokens = new Set(tokenize(job.title));
  const titleHits = [...targetTokens].filter(token => titleTokens.has(token));
  const keywordTerms = [...new Set(skills.map(term => term.trim().toLowerCase()).filter(Boolean))];
  const description = `${job.title} ${job.description}`.toLowerCase();
  const keywordHits = keywordTerms.filter(term => termInText(description, term));
  const titleScore = Math.min(1, titleHits.reduce((sum, token) => sum + idf(token), 0) / 2);
  const keywordScore = Math.min(1, keywordHits.reduce((sum, token) => sum + idf(token), 0) / 3);
  const age = job.postedAt ? Math.max(0, 1 - Math.max(0, Date.now() - Date.parse(job.postedAt)) / 86_400_000 / 180) : 0;
  const fit = Math.round((TITLE_WEIGHT * titleScore + SKILL_WEIGHT * keywordScore + age * 0.01) * 100);
  const components: RankComponents = { titleScore, keywordScore, locationMatch: true, titleHits, keywordHits };
  return { fit, components };
}

export function passesRelevanceFloor(components: RankComponents) {
  return components.titleHits.length > 0 || components.keywordHits.length > 0;
}
