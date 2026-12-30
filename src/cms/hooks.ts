import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  GlobalAfterChangeHook,
} from "payload";

import { normalizeCmsPath } from "../../lib/cms/url";

const CMS_TAG = "cms";

function cmsPathOf(doc: unknown): string | null {
  const path = (doc as { path?: unknown } | null | undefined)?.path;
  return typeof path === "string" && path ? normalizeCmsPath(path) : null;
}

async function revalidateCollection(collection: string, paths: (string | null)[]) {
  if (process.env.CMS_IMPORT_APPLY) return;
  try {
    const { revalidatePath, revalidateTag } = await import("next/cache");
    revalidateTag(CMS_TAG, "max");
    revalidateTag(`cms-${collection}`, "max");
    for (const path of new Set(paths.filter((value): value is string => Boolean(value)))) {
      revalidatePath(path);
      if (path === "/blogs" || path.startsWith("/blogs/")) revalidatePath("/blogs");
    }
  } catch (error) {
    console.error("[cms] revalidate", error);
  }
}

export function cmsCollectionHooks(collection: string) {
  const afterChange: CollectionAfterChangeHook = async ({ doc, previousDoc }) => {
    await revalidateCollection(collection, [cmsPathOf(doc), cmsPathOf(previousDoc)]);
    return doc;
  };
  const afterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
    await revalidateCollection(collection, [cmsPathOf(doc)]);
  };
  return { afterChange: [afterChange], afterDelete: [afterDelete] };
}

const afterGlobalChange: GlobalAfterChangeHook = async ({ doc }) => {
  if (process.env.CMS_IMPORT_APPLY) return doc;
  try {
    const { revalidatePath, revalidateTag } = await import("next/cache");
    revalidateTag(CMS_TAG, "max");
    revalidatePath("/", "layout");
  } catch (error) {
    console.error("[cms] revalidate global", error);
  }
  return doc;
};

export const cmsGlobalHooks = { afterChange: [afterGlobalChange] };
