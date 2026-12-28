export const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

type GmailSearchResult = { messages?: unknown };
type GmailSearchResponse =
  | { ok: true; status: 200; messages: unknown }
  | { ok: false; status: number; error: string };

export async function searchGmailMessages(accessToken: string, fetcher: typeof fetch = fetch): Promise<GmailSearchResponse> {
  const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
  const query = new URLSearchParams({
    q: "newer_than:365d {application applied interview rejected rejection offer shortlisted recruiter hiring job opportunity}",
    maxResults: "100",
  });
  const response = await fetcher(`${base}?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const result = await response.json() as GmailSearchResult;
  if (!response.ok) {
    if (response.status === 401) {
      return { ok: false, status: 401, error: "Gmail authorization expired or was revoked. Reconnect Gmail from Integrations." };
    }
    if (response.status === 403) {
      return {
        ok: false,
        status: 403,
        error: "Google did not allow read-only access to Gmail. Reconnect Gmail from Integrations and approve the Gmail read-only permission.",
      };
    }
    return {
      ok: false,
      status: response.status,
      error: `Gmail search failed (HTTP ${response.status}). Try again, or reconnect Gmail from Integrations if access has changed.`,
    };
  }
  return { ok: true, status: 200, messages: Array.isArray(result.messages) ? result.messages : [] };
}
