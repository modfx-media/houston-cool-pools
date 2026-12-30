import { connection } from "next/server";

/** True only while `next build` is prerendering. */
export function isNextProductionBuild(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

/**
 * Designed fallback for a failed CMS or API read.
 * During `next build`, return it so an unreachable database still produces a
 * deployable site. Those prerendered pages keep the route's normal revalidate
 * (hourly ISR) and the existing on-demand CMS revalidation hooks.
 * At runtime, wait for the incoming request first so this render is dynamic
 * and is not stored in the ISR cache. During ISR background regeneration that
 * dynamic bailout fails the regeneration, and Next keeps serving the last
 * successfully generated page.
 */
export async function serveUncachedFallback<T>(fallback: T): Promise<T> {
  if (!isNextProductionBuild()) {
    await connection();
  }
  return fallback;
}

export async function withCMS<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error("[cms]", error);
    return serveUncachedFallback(fallback);
  }
}

/**
 * CMS lookup that must not turn a database error into a missing document.
 * Runtime failures rethrow so ISR keeps the last good page and a blip cannot
 * cache a 404. Build-time failures use the fallback so `next build` can finish.
 */
export async function readCMSOrThrow<T>(fn: () => Promise<T>, buildFallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error("[cms]", error);
    if (isNextProductionBuild()) return buildFallback;
    throw error;
  }
}
