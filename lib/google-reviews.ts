import { cache } from "react";
import {
  fiveStarReviews,
  googleReviewsMeta,
  isFiveStarReview,
  type GoogleReview,
  type GoogleReviewsMeta,
} from "./reviews";
import { serveUncachedFallback } from "./cms/safe";

const REVIEWS_REVALIDATE_SECONDS = 60 * 60 * 24 * 3; // every 3 days
const PLACES_FIELD_MASK = "id,rating,userRatingCount,googleMapsUri,reviews";
const PLACES_TIMEOUT_MS = 5000;

export type GoogleReviewsPayload = {
  reviews: GoogleReview[];
  meta: GoogleReviewsMeta;
};

type PlacesReview = {
  rating?: number;
  relativePublishTimeDescription?: string;
  text?: { text?: string };
  originalText?: { text?: string };
  authorAttribution?: { displayName?: string };
};

type PlacesDetailsResponse = {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: PlacesReview[];
  error?: { message?: string; status?: string };
};

function fallbackPayload(): GoogleReviewsPayload {
  return {
    reviews: fiveStarReviews,
    meta: { ...googleReviewsMeta },
  };
}

function dedupeKey(review: GoogleReview) {
  return `${review.name.trim().toLowerCase()}|${review.quote.trim().toLowerCase().slice(0, 60)}`;
}

/**
 * Places Details only ever returns Google's 5 "most relevant" reviews - it
 * cannot list the whole profile. To show more than 5 real cards, supplement
 * the live set with the other verified 5-star quotes already on file
 * (lib/reviews.ts / lib/testimonials.ts), skipping any that would duplicate
 * a live review. Every quote here has already passed isFiveStarReview.
 */
function mergeWithVerifiedReviews(liveReviews: GoogleReview[]): GoogleReview[] {
  const seen = new Set(liveReviews.map(dedupeKey));
  const extra = fiveStarReviews.filter((review) => !seen.has(dedupeKey(review)));
  return [...liveReviews, ...extra];
}

function mapPlaceReview(review: PlacesReview): GoogleReview | null {
  const quote = (review.text?.text ?? review.originalText?.text ?? "").trim();
  const name = review.authorAttribution?.displayName?.trim() ?? "";
  const rating = review.rating ?? 0;

  // Exact 5 only. Drop 4, 4.5, empty text, and nameless authors here.
  if (rating !== 5 || !quote || !name) return null;

  return {
    quote,
    name,
    rating: 5,
    relativeTime: review.relativePublishTimeDescription,
  };
}

type LivePlacesResult = {
  liveReviews: GoogleReview[];
  rating: number;
  reviewCount: number;
  reviewsUrl: string;
  placeId: string;
};

/**
 * Live Places payload only. Throws on missing credentials, timeout, non-OK
 * HTTP, or a missing review count so a failed read is never written into the
 * fetch cache or the ISR page. Successful responses keep the existing 3-day TTL.
 */
export async function fetchLiveGoogleReviews(): Promise<LivePlacesResult> {
  const apiKey =
    process.env.GOOGLE_PLACES_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();
  const placeId =
    process.env.GOOGLE_PLACE_ID?.trim() || googleReviewsMeta.placeId;

  if (!apiKey || !placeId || placeId.startsWith("REPLACE_")) {
    throw new Error("Google Places credentials are not configured");
  }

  const response = await fetch(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
    {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": PLACES_FIELD_MASK,
      },
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS),
      next: {
        revalidate: REVIEWS_REVALIDATE_SECONDS,
        tags: ["google-reviews"],
      },
    },
  );

  const data = (await response.json()) as PlacesDetailsResponse;

  if (!response.ok || data.error) {
    throw new Error(
      data.error?.message ?? response.statusText ?? "Google Places request failed",
    );
  }

  if (typeof data.userRatingCount !== "number") {
    throw new Error("Google Places response did not include a review count");
  }

  const liveReviews = (data.reviews ?? [])
    .map(mapPlaceReview)
    .filter((review): review is GoogleReview => review !== null)
    .filter(isFiveStarReview);

  return {
    liveReviews,
    rating: data.rating ?? googleReviewsMeta.rating,
    reviewCount: data.userRatingCount,
    reviewsUrl: data.googleMapsUri ?? googleReviewsMeta.reviewsUrl,
    placeId,
  };
}

/**
 * Google Places API (New), then keep 5-star reviews with text only.
 * Google returns at most 5 "most relevant" reviews per place - not every
 * 5-star review, and not newest-first. This filters that set.
 *
 * Server-only. Successful Places responses stay cached for 3 days (tag
 * "google-reviews"). A failed read is not cached: the designed fallback is
 * served only for this request, or during `next build`.
 */
export const getDisplayedGoogleReviews = cache(
  async (): Promise<GoogleReviewsPayload> => {
    try {
      const live = await fetchLiveGoogleReviews();
      if (live.liveReviews.length === 0) return fallbackPayload();

      const reviews = mergeWithVerifiedReviews(live.liveReviews);
      return {
        reviews,
        meta: {
          rating: live.rating,
          reviewCount: live.reviewCount,
          fiveStarCount: reviews.length,
          placeId: live.placeId,
          reviewsUrl: live.reviewsUrl,
        },
      };
    } catch (error) {
      console.error("Google Places reviews fetch error:", error);
      return serveUncachedFallback(fallbackPayload());
    }
  },
);
