import assert from "node:assert/strict";

const endpoint = new URL("/api/discover", process.argv[2] || "http://127.0.0.1:3000");
async function pull(boards) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ boards, roles:["Data engineering","Applied AI"], skills:["Python","SQL"], locations:["India"] })
  });
  assert.equal(response.status, 200);
  return response.json();
}
const starter = await pull([]);
console.table(starter.sources);
assert.deepEqual(starter.errors, []);
assert.equal(starter.sources.length, 5);
assert.ok(starter.jobs.length > 0 && starter.jobs.length <= 120);
assert.equal(new Set(starter.jobs.map(j => j.url)).size, starter.jobs.length);
assert.ok(starter.jobs.every(j => j.title && new URL(j.url).protocol === "https:"));
console.log(starter.fetched, "raw listings,", starter.jobs.length, "results");
const mixed = await pull(["jobs.sequoiacap.com/jobs","invalid.example/jobs","www.ycombinator.com/jobs"]);
assert.equal(mixed.errors.length, 2);
assert.equal(mixed.sources.length, 1);
assert.ok(mixed.fetched > 0);
console.log("Partial failure handling passed");
