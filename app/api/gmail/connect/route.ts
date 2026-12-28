import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { encryptToken } from "@/lib/gmail";
import { adminSupabase } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = request.headers.get("authorization") || "";
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!bearer) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    if (!url || !anon) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
    const client = createClient(url, anon, { auth: { persistSession: false } });
    const { data: { user }, error } = await client.auth.getUser(bearer);
    if (error || !user) return NextResponse.json({ error: "Sign-in session is invalid" }, { status: 401 });
    const body = await request.json();
    if (typeof body.refreshToken !== "string" || body.refreshToken.length < 20) return NextResponse.json({ error: "Google did not provide a refresh token. Disconnect and reconnect with consent prompt." }, { status: 400 });
    const db = adminSupabase();
    const { error: saveError } = await db.from("gmail_connections").upsert({ user_id: user.id, encrypted_refresh_token: encryptToken(body.refreshToken), updated_at: new Date().toISOString() });
    if (saveError) throw saveError;
    return NextResponse.json({ connected: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save Gmail connection" }, { status: 500 });
  }
}
