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
  board: "Greenhouse" | "Ashby" | "Lever" | "Workday" | "a16z" | "YC";
  fit: number;
  matched: string[];
  locationMatch: boolean;
  sponsorship: "Mentioned \u2014 verify details" | "Not stated";
};

type Board = { provider: "Greenhouse" | "Ashby" | "Lever" | "Workday" | "a16z" | "YC"; token: string; name: string; eu?: boolean; host?: string };

const RX_SPONSOR = /visa sponsorship|sponsor(?:ship)? (?:is )?(?:available|provided|offered)|immigration sponsorship|work permit sponsorship|visa support/i;
const RX_PAY = /(?:\u20b9|INR\s?)(?:\d[\d,.]*\s?[-\u2013\u2014]\s?)?(?:\d[\d,.]*)\s?(?:LPA|lakh|lakhs|per annum)|(?:USD|EUR|GBP|CAD|SGD)\s?\$?\s?\d[\d,.]*(?:\s?[-\u2013\u2014]\s?(?:USD|EUR|GBP|CAD|SGD)?\s?\$?\s?\d[\d,.]*)?(?:\s?per year|\s?\/\s?year|\s?annual)?|\$\s?\d[\d,.]*(?:\s?[-\u2013\u2014]\s?\$?\s?\d[\d,.]*)?(?:\s?per year|\s?\/\s?year)?/i;

function parseBoard(input: string): Board {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Empty board URL");
  const value = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`Invalid board URL: ${trimmed}`); }
  const parts = url.pathname.split("/").filter(Boolean);
  if (url.hostname === "jobs.a16z.com") return {provider:"a16z", token:"jobs", name:"a16z"};
  if (["www.workatastartup.com","www.ycombinator.com"].includes(url.hostname)) return {provider:"YC", token:"jobs", name:"YC public jobs"};
  if (url.hostname === "jobs.sequoiacap.com") throw new Error("Open Sequoia manually from Discover. Its search requires a browser session.");
  const tenant = url.hostname.match(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/i);
  if (tenant) {
    const site = parts[/^[a-z]{2}-[a-z]{2}$/i.test(parts[0]) ? 1 : 0];
    if (!site || !/^[a-z0-9_-]+$/i.test(site)) throw new Error("Include the Workday career site name.");
    return {provider:"Workday", name:tenant[1], host:url.hostname, token:site};
  }
  const slug = parts[0];
  if (!slug || !/^[a-z0-9_-]+$/i.test(slug)) throw new Error(`Could not read a board name from ${trimmed}`);
  if (url.hostname === "boards.greenhouse.io" || url.hostname === "job-boards.greenhouse.io") return { provider: "Greenhouse", token: slug, name: slug.replace(/[-_]/g, " ") };
  if (url.hostname === "jobs.ashbyhq.com") return { provider: "Ashby", token: slug, name: slug.replace(/[-_]/g, " ") };
  if (url.hostname === "jobs.lever.co" || url.hostname === "jobs.eu.lever.co") return { provider: "Lever", token: slug, name: slug.replace(/[-_]/g, " "), eu: url.hostname === "jobs.eu.lever.co" };
  if (url.hostname.endsWith(".myworkdayjobs.com")) throw new Error("Use the employer Workday URL including tenant, wd number and site name.");
  throw new Error(`Unsupported public board: ${url.hostname}. See Preferences for supported sources.`);
}

function cleanHtml(value = "") { return value.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ").trim(); }

async function fetchJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { Accept: "application/json", "User-Agent": "Applywise/0.1 (public job-board search)" }, cache: "no-store" });
  if (response.status === 429) throw new Error("rate limited by source; retry later");
  if (!response.ok) throw new Error(`source returned HTTP ${response.status}`);
  return response.json();
}

function titleCase(value: string) { return value.replace(/[-_]/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()); }


async function listings(url: string, body?: object) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: body ? {"Content-Type":"application/json", Accept:"application/json"} : {Accept:"text/html"},
    cache:"no-store", signal: AbortSignal.timeout(12000), redirect:"error"
  });
  if (!response.ok) throw new Error("Source returned HTTP " + response.status);
  return response;
}

function portfolioJob(board: Board, entry: any, url: string): PublicJob {
  const description = cleanHtml(entry.description_html || (entry.skills || []).join(", "));
  const date = entry.posted_at || entry.createdAt;
  const pay = entry.salary_min ? [entry.salary_currency,entry.salary_min,"-",entry.salary_max,entry.salary_period].join(" ") : entry.salaryRange;
  return {
    board:board.provider, id:board.provider + ":" + (entry.id || entry.externalPath),
    title:String(entry.title || "").trim(), company:entry.company_name || entry.companyName || titleCase(board.name),
    location:entry.location || entry.locationsText || "", url, description,
    salary:typeof pay === "string" ? pay : undefined,
    postedAt: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : undefined,
    fit:0, matched:[], locationMatch:false, sponsorship:RX_SPONSOR.test(description) ? "Mentioned \u2014 verify details" : "Not stated"
  };
}

async function fetchBoard(board: Board, term: string): Promise<PublicJob[]> {
  if (board.provider === "Workday") {
    const origin = "https://" + board.host;
    const response = await listings(origin + "/wday/cxs/" + board.name + "/" + board.token + "/jobs",
      {appliedFacets:{}, limit:20, offset:0, searchText:term});
    const data = await response.json();
    if (!Array.isArray(data.jobPostings)) throw new Error("Unexpected Workday response");
    return data.jobPostings.map((job:any) => portfolioJob(board,job,origin + "/" + board.token + job.externalPath));
  }
  if (board.provider === "YC") {
    const html = await (await listings("https://www.ycombinator.com/jobs")).text();
    const page = html.match(/data-page="([^"]+)"/)?.[1];
    const jobs = page && JSON.parse(page.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&")).props?.jobPostings;
    if (!Array.isArray(jobs)) throw new Error("YC public listings unavailable");
    return jobs.map(job => portfolioJob(board,job,"https://www.ycombinator.com" + job.url));
  }
  if (board.provider === "a16z") {
    const html = await (await listings("https://jobs.a16z.com/jobs?q=" + encodeURIComponent(term))).text();
    // Read serialized public page data without evaluating scripts.
    const chunks = Array.from(html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g), m => JSON.parse(m[1])).join("");
    const start = chunks.indexOf('"initialData":{"jobs":');
    if (start < 0) throw new Error("a16z listing format changed");
    const payload = chunks.slice(start + '"initialData":{"jobs":'.length);
    let depth = 0, quoted = false, end = -1;
    for (let i=0; i<payload.length; i++) {
      const c = payload[i];
      if (quoted && c === "\\") { i++; continue; }
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === "[") depth++;
      if (c === "]" && --depth === 0) { end = i; break; }
    }
    if (end < 0) throw new Error("Incomplete a16z response");
    return JSON.parse(payload.slice(0,end+1)).filter((j:any) => j.active !== false && j.apply_url).map((j:any) => portfolioJob(board,j,j.apply_url));
  }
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
    const roles = list(body.roles);
    const inputs = [...new Set(list(body.boards).map(x => x.trim()))];
    if (!inputs.length) inputs.push("jobs.a16z.com/jobs","www.ycombinator.com/jobs","boards.greenhouse.io/stripe","jobs.ashbyhq.com/openai","jobs.lever.co/palantir");
    if (inputs.length > 12) return NextResponse.json({error:"Use up to 12 boards per pull."},{status:400});
    const jobs: PublicJob[] = [];
    const errors: {board:string; message:string}[] = [];
    const sources: {board:string; count:number}[] = [];
    const terms = roles.length ? roles.slice(0,2).map(r => r.trim().replace(/engineering$/i,"engineer").slice(0,80)) : [""];
    for (let i=0; i<inputs.length; i+=4) {
      await Promise.all(inputs.slice(i,i+4).map(async input => {
        const label = input.split(/[?#]/)[0].slice(0,120);
        try {
          const board = parseBoard(input);
          const queries = board.provider === "Workday" ? terms.slice(0,1) : board.provider === "a16z" ? terms : [""];
          const results = await Promise.allSettled(queries.map(term => fetchBoard(board,term)));
          let count = 0;
          for (const result of results) {
            if (result.status === "rejected") {
              errors.push({board:label,message:result.reason.message});
              continue;
            }
            const rows = result.value.filter(job => job.title && /^https:\/\//i.test(job.url));
            jobs.push(...rows);
            count += rows.length;
          }
          if (results.some(r => r.status === "fulfilled")) sources.push({board:label,count});
        } catch (e) {
          errors.push({board:label,message:e instanceof Error ? e.message : "Unavailable"});
        }
      }));
    }
    const skills = list(body.skills);
    const locations = list(body.locations);
    const idf = buildIdf(jobs);
    const seen = new Set<string>();
    const titles = roles.map(role => role.toLowerCase().trim().replace(/engineering$/, "engineer"));
    const titleMatch = (job: PublicJob) => titles.some(title => job.title.toLowerCase().includes(title));
    const ranked = jobs.map(job => {
      const result = scoreJob(job, roles, skills, idf);
      return { ...job, fit: result.fit, matched: [...result.components.titleHits.map(term => `title: ${term}`), ...result.components.keywordHits.map(term => `skill: ${term}`)], locationMatch: locationMatches(job.location, locations) };
    }).filter(job => {
      const components = { titleScore: 0, keywordScore: 0, locationMatch: job.locationMatch, titleHits: job.matched.filter(term => term.startsWith("title: ")).map(term => term.slice(7)), keywordHits: job.matched.filter(term => term.startsWith("skill: ")).map(term => term.slice(7)) };
      return (roles.length === 0 && skills.length === 0) || passesRelevanceFloor(components);
    }).filter(job => {
      const key = job.url.split("#")[0].replace(/\/application\/?$/, "").replace(/\/$/, ""); if (seen.has(key)) return false; seen.add(key); return true;
    }).sort((a, b) => Number(titleMatch(b)) - Number(titleMatch(a)) || Number(b.locationMatch) - Number(a.locationMatch) || b.fit - a.fit || (Date.parse(b.postedAt || "") || 0) - (Date.parse(a.postedAt || "") || 0)).slice(0, 120);
    return NextResponse.json({ jobs: ranked, sources, fetched: jobs.length, matched: ranked.length, errors, scannedAt: new Date().toISOString(), note: "Sponsorship is shown only when the posting mentions it. Confirm eligibility and pay on the employer’s page." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not scan these boards." }, { status: 400 });
  }
}