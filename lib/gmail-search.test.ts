import assert from "node:assert/strict";
import test from "node:test";
import { GMAIL_READONLY_SCOPE, searchGmailMessages } from "./gmail-search.ts";

test("requests Gmail search with the read-only OAuth scope and supplied bearer token", async () => {
  let requestedUrl = "";
  let authorization = "";
  const result = await searchGmailMessages("mock-access-token", async (input, init) => {
    requestedUrl = String(input);
    authorization = new Headers(init?.headers).get("authorization") || "";
    return Response.json({ messages: [{ id: "message-1" }] });
  });

  assert.equal(GMAIL_READONLY_SCOPE, "https://www.googleapis.com/auth/gmail.readonly");
  assert.equal(authorization, "Bearer mock-access-token");
  const requestedQuery = new URL(requestedUrl).searchParams;
  assert.equal(requestedQuery.get("maxResults"), "100");
  assert.equal(requestedQuery.get("q"), "newer_than:365d {application applied interview rejected rejection offer shortlisted recruiter hiring job opportunity}");
  assert.deepEqual(result, { ok: true, status: 200, messages: [{ id: "message-1" }] });
});

test("reports missing Gmail read permission with an in-app reconnect direction", async () => {
  const result = await searchGmailMessages("mock-access-token", async () =>
    Response.json({ error: { message: "insufficient authentication scopes" } }, { status: 403 }),
  );

  assert.equal(result.status, 403);
  assert.match(result.error, /read-only access/i);
  assert.match(result.error, /Integrations/);
  assert.match(result.error, /approve.*read-only permission/i);
});

test("reports expired or revoked Gmail authorization separately", async () => {
  const result = await searchGmailMessages("mock-access-token", async () =>
    Response.json({ error: { message: "invalid credentials" } }, { status: 401 }),
  );

  assert.equal(result.status, 401);
  assert.match(result.error, /expired or was revoked/i);
  assert.match(result.error, /Integrations/);
});
