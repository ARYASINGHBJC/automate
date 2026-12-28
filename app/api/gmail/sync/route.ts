import { NextResponse } from "next/server";
import { gmailAccessToken } from "@/lib/gmail";

export const runtime = "nodejs";

type GmailItem = { id: string; threadId?: string };
type GmailHeader = { name: string; value: string };
type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[] };
type Signal = { id: string; threadId: string; kind: string; company: string; role: string; date: string; confidence: string };

function header(headers: GmailHeader[], name: string) {
  return headers.find(item => item.name.toLowerCase() === name.toLowerCase())?.value || "";
}

function decodeBody(part?: GmailPart): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    try { return Buffer.from(part.body.data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); }
    catch { return ""; }
  }
  return (part.parts || []).map(decodeBody).filter(Boolean).join("\n");
}

function classify(text: string) {
  const value = text.toLowerCase();
  if (/application fee|pay (?:a|the) fee|upfront (?:fee|payment)|buy (?:your own )?equipment|deposit (?:to|for) (?:the )?job|gift cards?|crypto(?:currency)?|wire (?:the )?money|whatsapp only/i.test(value)) return "Potential scam";
  if (/we (?:will not|won't|are unable to) be moving forward|not moving forward|not selected|decided not to proceed|pursue other candidates|regret to inform|unfortunately.{0,80}(?:application|candidacy)|application.{0,100}(?:unsuccessful|declined)/i.test(value)) return "Rejected";
  if (/offer letter|pleased to offer|extend(?:ing)? an offer|employment offer/i.test(value)) return "Offer";
  if (/you(?:'|’)ve been selected|we(?:'|’)ve selected you|selected for the (?:role|position)|congratulations.{0,80}(?:selected|selection)|we(?:'|’)d like to move forward with you/i.test(value)) return "Selected";
  if (/interview|shortlisted|move forward to the next|next step in the interview|schedule (?:a|an) (?:call|conversation|screen)/i.test(value)) return "Interview";
  if (/thank you for applying|application (?:has been )?received|successfully submitted|received your application|applied for the/i.test(value)) return "Applied";
  if (/following up on your application|checking in (?:about|on) your application|follow[- ]up (?:about|on) (?:the )?(?:application|role)|update on your application/i.test(value)) return "Follow-up";
  if (/recruiter|reaching out about (?:a|an) (?:role|opportunity)|opportunity at|job opening|position at/i.test(value)) return "Recruiter outreach";
  return "Other";
}

function companyFrom(from: string, subject: string) {
  const display = from.match(/^\s*([^<]+?)\s*</)?.[1]?.replace(/^"|"$/g, "").trim();
  const subjectCompany = subject.match(/\b(?:at|with|from)\s+([A-Z][A-Za-z0-9&.' -]{1,60})(?:\s*[|:,.\-]|$)/)?.[1]?.trim();
  if (subjectCompany && !/our team|the team|hiring team/i.test(subjectCompany)) return subjectCompany;
  if (display && !/^(?:noreply|no-reply|do not reply|notifications?)\b/i.test(display)) return display.replace(/\s+(?:recruiting|careers?|talent|hiring)\s*$/i, "").trim();
  const domain = from.match(/@([A-Za-z0-9.-]+)/)?.[1]?.split(".").slice(-2, -1)[0];
  return domain ? domain.replace(/[-_]/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()) : "Unknown company";
}

function roleFrom(subject: string) {
  const match = subject.match(/(?:application (?:received|for)|applied for|thank you for applying (?:to|for)|interview (?:for|about)|offer for|re:?)\s*[:\-]?\s*(.+?)(?:\s+(?:at|with)\s+.+)?$/i);
  const role = (match?.[1] || "").replace(/[|:–—-]+$/, "").trim();
  return role && !/^(your application|application update|application status)$/i.test(role) ? role.slice(0, 100) : "Role to confirm";
}

export async function GET(request: Request) {
  try {
    const { accessToken } = await gmailAccessToken(request);
    const base = "https://gmail.googleapis.com/gmail/v1/users/me";
    const query = new URLSearchParams({ q: "newer_than:365d {application applied interview rejected rejection offer shortlisted recruiter hiring job opportunity}", maxResults: "100" });
    const listingResponse = await fetch(`${base}/messages?${query}`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const listing = await listingResponse.json();
    if (!listingResponse.ok) return NextResponse.json({ error: "Gmail search failed. Reconnect Gmail and grant read access if needed." }, { status: listingResponse.status });

    const items = (listing.messages || []) as GmailItem[];
    const events: Signal[] = [];
    for (let offset = 0; offset < items.length; offset += 8) {
      const batch = await Promise.all(items.slice(offset, offset + 8).map(async item => {
        const response = await fetch(`${base}/messages/${encodeURIComponent(item.id)}?format=full`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000), cache: "no-store" });
        if (!response.ok) return null;
        const message = await response.json();
        const headers = (message.payload?.headers || []) as GmailHeader[];
        const subject = header(headers, "Subject").slice(0, 240);
        const from = header(headers, "From").slice(0, 240);
        const body = decodeBody(message.payload as GmailPart).slice(0, 12000);
        const kind = classify(`${subject}\n${message.snippet || ""}\n${body}`);
        if (kind === "Other") return null;
        const timestamp = Number(message.internalDate);
        return { id: String(message.id || item.id), threadId: String(message.threadId || item.threadId || ""), kind, company: companyFrom(from, subject), role: roleFrom(subject), date: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : header(headers, "Date"), confidence: kind === "Potential scam" ? "Review" : "Heuristic" };
      }));
      events.push(...batch.filter((event): event is Signal => event !== null));
    }
    return NextResponse.json({ events, syncedAt: new Date().toISOString(), scanned: items.length, note: "Only extracted application status signals are returned. Message bodies are not stored." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not sync Gmail" }, { status: 400 });
  }
}
