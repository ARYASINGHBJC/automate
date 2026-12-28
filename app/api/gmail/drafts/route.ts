import { NextResponse } from "next/server";
import { gmailAccessToken } from "@/lib/gmail";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { accessToken } = await gmailAccessToken(request);
    const body = await request.json();
    for (const field of ["to", "subject", "text"]) if (typeof body[field] !== "string" || !body[field].trim()) return NextResponse.json({ error: `Missing ${field}` }, { status: 400 });
    const mime = [`To: ${body.to.replace(/[\r\n]/g, "")}`, `Subject: ${body.subject.replace(/[\r\n]/g, "")}`, "Content-Type: text/plain; charset=utf-8", "MIME-Version: 1.0", "", body.text].join("\r\n");
    const raw = Buffer.from(mime).toString("base64url");
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { raw } }), signal: AbortSignal.timeout(12000) });
    const result = await response.json();
    if (!response.ok) return NextResponse.json({ error: "Gmail draft creation failed" }, { status: response.status });
    return NextResponse.json({ draftId: result.id, messageId: result.message?.id, sent: false });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create Gmail draft" }, { status: 400 }); }
}
