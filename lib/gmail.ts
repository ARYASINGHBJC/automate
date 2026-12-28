import { createDecipheriv, createCipheriv, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { adminSupabase } from "@/lib/supabase-admin";

function key() {
  const raw = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("GMAIL_TOKEN_ENCRYPTION_KEY is not configured");
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) throw new Error("GMAIL_TOKEN_ENCRYPTION_KEY must be a base64 encoded 32-byte key");
  return decoded;
}

export function encryptToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString("base64url")).join(".");
}

export function decryptToken(value: string) {
  const [iv, tag, ciphertext] = value.split(".").map(part => Buffer.from(part, "base64url"));
  if (!iv || !tag || !ciphertext) throw new Error("Stored Gmail token is malformed");
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export async function gmailAccessToken(request: Request) {
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!bearer || !url || !anon) throw new Error("Sign in and configure Supabase first");
  const auth = createClient(url, anon, { auth: { persistSession: false } });
  const { data: { user } } = await auth.auth.getUser(bearer);
  if (!user) throw new Error("Sign-in session is invalid");
  const { data, error } = await adminSupabase().from("gmail_connections").select("encrypted_refresh_token").eq("user_id", user.id).single();
  if (error || !data) throw new Error("Connect Gmail from Integrations first");
  const form = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "", refresh_token: decryptToken(data.encrypted_refresh_token), grant_type: "refresh_token" });
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10000) });
  const token = await response.json();
  if (!response.ok || typeof token.access_token !== "string") throw new Error("Google token refresh failed; reconnect Gmail from Integrations");
  return { accessToken: token.access_token, userId: user.id };
}
