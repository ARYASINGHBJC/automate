import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json({ error: "Gmail access is read-only; draft creation is unavailable." }, { status: 403 });
}
