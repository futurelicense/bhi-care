import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const helper = source.slice(source.indexOf("async function requestJson("), source.indexOf("async function call("));

async function request(response: Response) {
  return runInNewContext(`${helper} requestJson("/api/access")`, { fetch: async () => response });
}

test("API client accepts JSON and preserves API errors", async () => {
  const result = await request(Response.json({ roles: ["Administrator"] }));
  assert.equal(result.roles[0], "Administrator");
  await assert.rejects(request(Response.json({ message: "Invalid access code." }, { status: 401 })), /Invalid access code/);
  const problem = new Response('{"message":"Unavailable"}', { status: 503, headers: { "content-type": "application/problem+json" } });
  await assert.rejects(request(problem), /Unavailable/);
});

test("API client diagnoses HTML fallbacks and plain text failures", async () => {
  for (const status of [200, 404, 502]) {
    await assert.rejects(request(new Response("<html>Not found</html>", { status, headers: { "content-type": "text/html" } })), new RegExp(`non-JSON response .*HTTP ${status}`));
  }
  await assert.rejects(request(new Response("Server error", { status: 500 })), /non-JSON response/);
});

test("API client rejects malformed, empty, and unexpected JSON", async () => {
  for (const body of ["{bad", ""]) {
    await assert.rejects(request(new Response(body, { headers: { "content-type": "application/json" } })), /invalid JSON/);
  }
  for (const body of ["null", "[]", '"hello"']) {
    await assert.rejects(request(new Response(body, { headers: { "content-type": "application/json" } })), /unexpected response/);
  }
});
