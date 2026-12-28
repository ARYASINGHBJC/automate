import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { adminSupabase } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!bearer || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return NextResponse.json({ connected: false });
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: { user } } = await client.auth.getUser(bearer);
  if (!user) return NextResponse.json({ connected: false }, { status: 401 });
  const { data, error } = await adminSupabase().from("gmail_connections").select("updated_at").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Gmail connection table is missing or unavailable" }, { status: 503 });
  return NextResponse.json({ connected: Boolean(data), updatedAt: data?.updated_at || null });
}
