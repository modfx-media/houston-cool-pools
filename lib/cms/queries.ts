import { unstable_cache } from "next/cache";

import { getCMS, isCMSConfigured } from "./payload";
import { withCMS } from "./safe";
import type { CmsRoutedDoc, CmsSeoDoc, RoutedContent } from "./types";
import { normalizeCmsPath } from "./url";

export const CMS_CACHE_REVALIDATE_SECONDS = 3600;
export const CMS_CACHE_TAGS = ["cms", "cms-pages", "cms-posts"] as const;

const cachedRoutedContentByPath = unstable_cache(
  async (normalized: string): Promise<RoutedContent | null> => {
    const payload = await getCMS();
    const common = {
      draft: false,
      overrideAccess: false,
      limit: 1,
      depth: 2,
    } as const;

    const pages = await payload.find({
      collection: "pages",
      ...common,
      where: {
        and: [{ path: { equals: normalized } }, { _status: { equals: "published" } }],
      },
    });
    const page = pages.docs[0] as CmsRoutedDoc | undefined;
    if (page) return { collection: "pages" as const, doc: page };

    const posts = await payload.find({
      collection: "posts",
      ...common,
      where: {
        and: [{ path: { equals: normalized } }, { _status: { equals: "published" } }],
      },
    });
    const post = posts.docs[0] as CmsRoutedDoc | undefined;
    if (post) return { collection: "posts" as const, doc: post };

    return null;
  },
  ["cms-routed-content-by-path"],
  { tags: [...CMS_CACHE_TAGS], revalidate: CMS_CACHE_REVALIDATE_SECONDS },
);

/**
 * Public, published-only routed content. Errors are thrown inside the cache so a
 * transient database failure is not stored; withCMS turns it into a null fallback.
 */
export async function queryRoutedContentByPath(path: string): Promise<RoutedContent | null> {
  if (!isCMSConfigured()) return null;
  return withCMS(() => cachedRoutedContentByPath(normalizeCmsPath(path)), null);
}

const cachedPublishedSeoDocs = unstable_cache(
  async (): Promise<CmsSeoDoc[]> => {
    const payload = await getCMS();
    const [pages, posts] = await Promise.all([
      payload.find({
        collection: "pages",
        draft: false,
        overrideAccess: false,
        where: { _status: { equals: "published" } },
        limit: 5000,
        depth: 0,
        pagination: false,
        select: {
          path: true,
          noIndex: true,
          excludeFromSitemap: true,
          updatedAt: true,
          sourceUpdatedAt: true,
        },
      }),
      payload.find({
        collection: "posts",
        draft: false,
        overrideAccess: false,
        where: { _status: { equals: "published" } },
        limit: 5000,
        depth: 0,
        pagination: false,
        select: {
          path: true,
          noIndex: true,
          excludeFromSitemap: true,
          updatedAt: true,
          sourceUpdatedAt: true,
          publishedAt: true,
        },
      }),
    ]);

    const docs: CmsSeoDoc[] = [];
    for (const doc of pages.docs) {
      const path = typeof doc.path === "string" ? doc.path : null;
      if (!path) continue;
      docs.push({
        path: normalizeCmsPath(path),
        noIndex: Boolean(doc.noIndex),
        excludeFromSitemap: Boolean(doc.excludeFromSitemap),
        updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : null,
        sourceUpdatedAt: typeof doc.sourceUpdatedAt === "string" ? doc.sourceUpdatedAt : null,
      });
    }
    for (const doc of posts.docs) {
      const path = typeof doc.path === "string" ? doc.path : null;
      if (!path) continue;
      docs.push({
        path: normalizeCmsPath(path),
        noIndex: Boolean(doc.noIndex),
        excludeFromSitemap: Boolean(doc.excludeFromSitemap),
        updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : null,
        sourceUpdatedAt: typeof doc.sourceUpdatedAt === "string" ? doc.sourceUpdatedAt : null,
        publishedAt: typeof doc.publishedAt === "string" ? doc.publishedAt : null,
      });
    }
    return docs;
  },
  ["cms-published-seo-docs"],
  { tags: [...CMS_CACHE_TAGS], revalidate: CMS_CACHE_REVALIDATE_SECONDS },
);

export async function queryPublishedSeoDocs(): Promise<CmsSeoDoc[]> {
  if (!isCMSConfigured()) return [];
  return withCMS(() => cachedPublishedSeoDocs(), []);
}
