import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { CmsArticle } from "@/components/cms/CmsArticle";
import { LivePreviewListener } from "@/components/cms/LivePreviewListener";
import { ArticlePost } from "@/app/(site)/components/articles/ArticlePost";
import { getDraftBlogArticle } from "@/lib/cms/posts";
import { getRelatedArticles } from "@/lib/articles";
import { SITE_URL } from "@/lib/business";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type Params = { slug: string };

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const draft = await draftMode();
  if (!draft.isEnabled) redirect(`/blogs/${slug}`);

  const resolved = await getDraftBlogArticle(slug);
  if (!resolved) notFound();
  const { article } = resolved;

  if (resolved.fromCMS) {
    return (
      <>
        <LivePreviewListener />
        <CmsArticle article={article} path={resolved.path} />
      </>
    );
  }

  const canonical = `${SITE_URL}/blogs/${article.slug}`;
  return (
    <>
      <LivePreviewListener />
      <ArticlePost article={article} related={getRelatedArticles(slug, 2)} canonical={canonical} />
    </>
  );
}
