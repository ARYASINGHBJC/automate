import { NextResponse } from "next/server";
import { buildIdf, locationMatches, passesRelevanceFloor, scoreJob } from "@/lib/discovery/rank";

export const runtime = "nodejs";

type PublicJob = {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
  postedAt?: string;
  salary?: string;
  board: "Greenhouse" | "Ashby" | "Lever";
  fit: number;
  matched: string[];
  locationMatch: boolean;
  sponsorship: "Mentioned \u2014 verify details" | "Not stated";
};

type Board = { provider: "Greenhouse" | "Ashby" | "Lever"; token: string; name: string; eu?: boolean };

const RX_SPONSOR = /visa sponsorship|sponsor(?:ship)? (?:is )?(?:available|provided|offered)|immigration sponsorship|work permit sponsorship|visa support/i;
const RX_PAY = /(?:\u20b9|INR\s?)(?:\d[\d,.]*\s?[-\u2013\u2014]\s?)?(?:\d[\d,.]*)\s?(?:LPA|lakh|lakhs|per annum)|(?:USD|EUR|GBP|CAD|SGD)\s?\$?\s?\d[\d,.]*(?:\s?[-\u2013\u2014]\s?(?:USD|EUR|GBP|CAD|SGD)?\s?\$?\s?\d[\d,.]*)?(?:\s?per year|\s?\/\s?year|\s?annual)?|\$\s?\d[\d,.]*(?:\s?[-\u2013\u2014]\s?\$?\s?\d[\d,.]*)?(?:\s?per year|\s?\/\s?year)?/i;

function parseBoard(input: string): Board {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Empty board URL");
  const value = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`Invalid board URL: ${trimmed}`); }
  const parts = url.pathname.split("/").filter(Boolean);
  const slug = parts[0];
  if (!slug || !/^[a-z0-9_-]+$/i.test(slug)) throw new Error(`Could not read a board name from ${trimmed}`);
  if (url.hostname === "boards.greenhouse.io" || url.hostname === "job-boards.greenhouse.io") return { provider: "Greenhouse", token: slug, name: slug.replace(/[-_]/g, " ") };
  if (url.hostname === "jobs.ashbyhq.com") return { provider: "Ashby", token: slug, name: slug.replace(/[-_]/g, " ") };
  if (url.hostname === "jobs.lever.co" || url.hostname === "jobs.eu.lever.co") return { provider: "Lever", token: slug, name: slug.replace(/[-_]/g, " "), eu: url.hostname === "jobs.eu.lever.co" };
  if (/myworkdayjobs\.com$/i.test(url.hostname)) throw new Error("Workday is on your source list, but these boards do not use the public Greenhouse/Ashby/Lever listings endpoint. Keep the posting link and apply through that employer page.");
  throw new Error(`Unsupported public board: ${url.hostname}. Use a Greenhouse, Ashby, or Lever board URL.`);
}

function cleanHtml(value = "") { return value.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ").trim(); }

async function fetchJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { Accept: "application/json", "User-Agent": "Applywise/0.1 (public job-board search)" }, cache: "no-store" });
  if (response.status === 429) throw new Error("rate limited by source; retry later");
  if (!response.ok) throw new Error(`source returned HTTP ${response.status}`);
  return response.json();
}

function titleCase(value: string) { return value.replace(/[-_]/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()); }

async function fetchBoard(board: Board): Promise<PublicJob[]> {
  if (board.provider === "Greenhouse") {
    const data = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.token)}/jobs?content=true`);
    if (!Array.isArray(data.jobs)) throw new Error("Greenhouse returned an unexpected jobs response");
    return data.jobs.map((job: any) => {
      const description = cleanHtml(job.content || "");
      const title = String(job.title || "").trim();
      const company = String(job.company_name || titleCase(board.name)).trim();
      return { id: `gh:${job.id}`, title, company, location: String(job.location?.name || "").trim(), url: String(job.absolute_url || ""), description, postedAt: job.first_published || job.updated_at, salary: description.match(RX_PAY)?.[0], board: "Greenhouse", fit: 0, matched: [], sponsorship: RX_SPONSOR.test(description) ? "Mentioned \u2014 verify details" : "Not stated" };
    });
  }
  if (board.provider === "Ashby") {
    const data = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.token)}?includeCompensation=true`);
    if (!Array.isArray(data.jobs)) throw new Error("Ashby returned an unexpected jobs response");
    return data.jobs.filter((job: any) => job.isListed !== false).map((job: any) => {
      const description = cleanHtml(job.descriptionHtml || job.descriptionPlain || "");
      const title = String(job.title || "").trim();
      const locations = [job.location, ...(job.secondaryLocations || []).map((entry: any) => entry.location)].filter(Boolean).join(", ");
      const payText = [job.compensation?.summary, job.compensationTierSummary, description].filter(Boolean).join(" ");
      return { id: `ashby:${job.id}`, title, company: titleCase(board.name), location: String(locations), url: String(job.jobUrl || job.applyUrl || ""), description, postedAt: job.publishedAt, salary: payText.match(RX_PAY)?.[0], board: "Ashby", fit: 0, matched: [], sponsorship: RX_SPONSOR.test(description) ? "Mentioned \u2014 verify details" : "Not stated" };
    });
  }
  const apiHost = board.eu ? "https://api.eu.lever.co" : "https://api.lever.co";
  const data = await fetchJson(`${apiHost}/v0/postings/${encodeURIComponent(board.token)}?mode=json`);
  if (!Array.isArray(data)) throw new Error("Lever returned an unexpected jobs response");
  return data.map((job: any) => {
    const description = String(job.descriptionPlain || job.descriptionBodyPlain || cleanHtml(job.description || "")).trim();
    const title = String(job.text || "").trim();
    const categories = job.categories || {};
    const locationParts = [categories.location, ...(Array.isArray(categories.allLocations) ? categories.allLocations : [])].filter(Boolean);
    const location = [...new Set(locationParts.map(String))].join(", ");
    const range = job.salaryRange;
    const salary = range?.min != null && range?.max != null ? `${range.currency || ""} ${range.min}-${range.max} ${range.interval || ""}`.trim() : description.match(RX_PAY)?.[0];
    const postedDate = job.createdAt ? new Date(job.createdAt) : null;
    const postedAt = postedDate && !Number.isNaN(postedDate.getTime()) ? postedDate.toISOString() : undefined;
    return { id: `lever:${job.id}`, title, company: titleCase(board.name), location, url: String(job.hostedUrl || job.applyUrl || ""), description, postedAt, salary, board: "Lever", fit: 0, matched: [], locationMatch: false, sponsorship: RX_SPONSOR.test(description) ? "Mentioned \u2014 verify details" : "Not stated" };
  });
}
function list(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : []; }

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const boardInputs = Array.isArray(body.boards) ? body.boards.slice(0, 12) : [];
    if (!boardInputs.length) return NextResponse.json({ error: "Add employer Greenhouse, Ashby, or Lever board URLs under Preferences first." }, { status: 400 });
    const boards = boardInputs.map((item: unknown) => parseBoard(String(item)));
    const settled: PromiseSettledResult<PublicJob[]>[] = [];
    for (let i = 0; i < boards.length; i += 3) settled.push(...await Promise.allSettled(boards.slice(i, i + 3).map(fetchBoard)));
    const jobs: PublicJob[] = []; const errors: { board: string; message: string }[] = [];
    settled.forEach((result, index) => {
      const board = boards[index];
      if (result.status === "fulfilled") jobs.push(...result.value);
      else errors.push({ board: `${board.provider}: ${board.name}`, message: result.reason instanceof Error ? result.reason.message : "Could not reach this board" });
    });
    const roles = list(body.roles);
    const skills = list(body.skills);
    const locations = list(body.locations);
    const idf = buildIdf(jobs);
    const seen = new Set<string>();
    const ranked = jobs.map(job => {
      const result = scoreJob(job, roles, skills, idf);
      return { ...job, fit: result.fit, matched: [...result.components.titleHits.map(term => `title: ${term}`), ...result.components.keywordHits.map(term => `skill: ${term}`)], locationMatch: locationMatches(job.location, locations) };
    }).filter(job => {
      const components = { titleScore: 0, keywordScore: 0, locationMatch: job.locationMatch, titleHits: job.matched.filter(term => term.startsWith("title: ")).map(term => term.slice(7)), keywordHits: job.matched.filter(term => term.startsWith("skill: ")).map(term => term.slice(7)) };
      return (roles.length === 0 && skills.length === 0) || passesRelevanceFloor(components);
    }).filter(job => {
      const key = job.url || job.id; if (seen.has(key)) return false; seen.add(key); return true;
    }).sort((a, b) => b.fit - a.fit || Date.parse(b.postedAt || "") - Date.parse(a.postedAt || "")).slice(0, 120);
    return NextResponse.json({ jobs: ranked, fetched: jobs.length, matched: ranked.length, errors, scannedAt: new Date().toISOString(), note: "Sponsorship is shown only when the posting mentions it. Confirm eligibility and pay on the employer’s page." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not scan these boards." }, { status: 400 });
  }
}