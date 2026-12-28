import { NextResponse } from "next/server";
import { gmailAccessToken } from "@/lib/gmail";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { accessToken } = await gmailAccessToken(request);
    const url = new URL(request.url);
    const q = url.searchParams.get("q") || "newer_than:90d (job OR application OR interview OR recruiter OR offer OR rejection)";
    const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=50`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
    const data = await response.json();
    if (!response.ok) return NextResponse.json({ error: "Gmail search failed" }, { status: response.status });
    const messages = await Promise.all((data.messages || []).map(async (item: { id: string }) => {
      const detail = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, { headers: { Authorization: `Bearer ${accessToken}` } }).then(r => r.json());
      const headers = detail.payload?.headers || [];
      return { id: item.id, snippet: detail.snippet || "", from: headers.find((h: any) => h.name === "From")?.value || "", subject: headers.find((h: any) => h.name === "Subject")?.value || "", date: headers.find((h: any) => h.name === "Date")?.value || "" };
    }));
    return NextResponse.json({ messages });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Gmail search failed" }, { status: 400 }); }
}
