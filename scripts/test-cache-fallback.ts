/**
 * Demonstrates the last-good-page cache contract:
 * 1. Cached/live readers throw on failure instead of returning a fallback.
 * 2. The runtime fallback path calls connection() before returning designed content.
 *
 * Run: npx tsx scripts/test-cache-fallback.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { fetchLiveGoogleReviews } from "../lib/google-reviews";
import { isNextProductionBuild, readCMSOrThrow, serveUncachedFallback, withCMS } from "../lib/cms/safe";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

async function expectThrow(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    assert.ok(error instanceof Error, `${label} threw a non-Error`);
    return;
  }
  assert.fail(`${label} resolved instead of throwing`);
}

async function main() {
  const previousKey = process.env.GOOGLE_PLACES_API_KEY;
  const previousAlt = process.env.GOOGLE_API_KEY;
  const previousPhase = process.env.NEXT_PHASE;
  delete process.env.GOOGLE_PLACES_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  await expectThrow("fetchLiveGoogleReviews without credentials", () => fetchLiveGoogleReviews());

  process.env.NEXT_PHASE = "phase-production-build";
  assert.equal(isNextProductionBuild(), true);
  const built = await withCMS(async () => {
    throw new Error("db down");
  }, "fallback");
  assert.equal(built, "fallback");
  const builtRead = await readCMSOrThrow(async () => {
    throw new Error("db down");
  }, null);
  assert.equal(builtRead, null);
  const builtFallback = await serveUncachedFallback("build-fallback");
  assert.equal(builtFallback, "build-fallback");

  delete process.env.NEXT_PHASE;
  await expectThrow("readCMSOrThrow at runtime", () =>
    readCMSOrThrow(async () => {
      throw new Error("db down");
    }, null),
  );
  // Outside a Next request, connection() throws. Reaching that call proves the
  // runtime fallback path does not return designed content into a static render.
  await expectThrow("withCMS runtime fallback calls connection()", () =>
    withCMS(async () => {
      throw new Error("db down");
    }, "fallback"),
  );

  const safeSource = read("lib/cms/safe.ts");
  assert.match(safeSource, /await connection\(\)/);
  assert.match(safeSource, /serveUncachedFallback/);
  assert.match(read("lib/google-reviews.ts"), /AbortSignal\.timeout\(PLACES_TIMEOUT_MS\)/);
  assert.match(read("lib/google-reviews.ts"), /serveUncachedFallback\(fallbackPayload\(\)\)/);
  assert.match(read("lib/cms/queries.ts"), /readCMSOrThrow\(\(\) => cachedPublishedSeoDocs\(\)/);
  assert.match(read("app/sitemap.ts"), /queryPublishedSeoDocs\(\)/);
  assert.doesNotMatch(read("lib/cms/queries.ts"), /withCMS\(\(\) => cachedPublishedSeoDocs/);
  assert.match(read("lib/cms/posts.ts"), /readCMSOrThrow\(\(\) => cachedBlogPost\(slug\), null\)/);

  if (previousKey === undefined) delete process.env.GOOGLE_PLACES_API_KEY;
  else process.env.GOOGLE_PLACES_API_KEY = previousKey;
  if (previousAlt === undefined) delete process.env.GOOGLE_API_KEY;
  else process.env.GOOGLE_API_KEY = previousAlt;
  if (previousPhase === undefined) delete process.env.NEXT_PHASE;
  else process.env.NEXT_PHASE = previousPhase;

  console.log("cache fallback contract: ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
