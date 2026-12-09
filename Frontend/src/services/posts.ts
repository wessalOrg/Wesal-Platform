import api from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { resolveOfferMediaUrl } from "@/lib/offer-format";
import type { Post, PostImage } from "@/types/posts";

export const POSTS_PATH = "/posts";

type ApiImage = {
  id?: string;
  Id?: string;
  url?: string;
  Url?: string;
  order?: number;
  Order?: number;
};

type ApiPost = {
  id?: string;
  Id?: string;
  ownerUserId?: string | null;
  OwnerUserId?: string | null;
  ownerName?: string | null;
  OwnerName?: string | null;
  ownerDisplayName?: string | null;
  OwnerDisplayName?: string | null;
  ownerAvatarUrl?: string | null;
  OwnerAvatarUrl?: string | null;
  ownerRole?: string | null;
  OwnerRole?: string | null;
  content?: string | null;
  Content?: string | null;
  price?: number | null;
  Price?: number | null;
  saveCount?: number;
  SaveCount?: number;
  shareCount?: number;
  ShareCount?: number;
  commentCount?: number;
  CommentCount?: number;
  isSavedByCurrentUser?: boolean;
  IsSavedByCurrentUser?: boolean;
  isFavorited?: boolean;
  IsFavorited?: boolean;
  createdAt?: string | null;
  CreatedAt?: string | null;
  updatedAt?: string | null;
  UpdatedAt?: string | null;
  images?: ApiImage[] | null;
  Images?: ApiImage[] | null;
};

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function mapImage(raw: ApiImage, postId: string): PostImage | null {
  const id = asText(raw.id ?? raw.Id);
  if (!id) return null;
  const urlRaw = asText(raw.url ?? raw.Url);
  const url =
    resolveOfferMediaUrl(urlRaw) ||
    resolveOfferMediaUrl(`/api/v1/posts/${postId}/images/${id}`);
  return { id, url, order: asNumber(raw.order ?? raw.Order) ?? 0 };
}

function readSavedFlag(raw: ApiPost): boolean | null {
  const flag = raw.isSavedByCurrentUser ?? raw.IsSavedByCurrentUser ?? raw.isFavorited ?? raw.IsFavorited;
  return typeof flag === "boolean" ? flag : null;
}

export function mapPost(raw: ApiPost | null | undefined): Post | null {
  if (!raw || typeof raw !== "object") return null;
  const id = asText(raw.id ?? raw.Id);
  if (!id) return null;
  const imagesRaw = raw.images ?? raw.Images ?? [];
  const images = Array.isArray(imagesRaw)
    ? imagesRaw
        .map((img) => mapImage(img, id))
        .filter((img): img is PostImage => Boolean(img))
        .sort((a, b) => a.order - b.order)
    : [];
  return {
    id,
    ownerUserId: asText(raw.ownerUserId ?? raw.OwnerUserId) || null,
    ownerName:
      asText(raw.ownerName ?? raw.OwnerName ?? raw.ownerDisplayName ?? raw.OwnerDisplayName) ||
      null,
    ownerAvatarUrl:
      resolveOfferMediaUrl(asText(raw.ownerAvatarUrl ?? raw.OwnerAvatarUrl)) || null,
    ownerRole: asText(raw.ownerRole ?? raw.OwnerRole) || null,
    content: asText(raw.content ?? raw.Content) || null,
    price: asNumber(raw.price ?? raw.Price),
    saveCount: asNumber(raw.saveCount ?? raw.SaveCount) ?? 0,
    shareCount: asNumber(raw.shareCount ?? raw.ShareCount) ?? 0,
    commentCount: asNumber(raw.commentCount ?? raw.CommentCount) ?? 0,
    isSavedByCurrentUser: readSavedFlag(raw),
    createdAt: asText(raw.createdAt ?? raw.CreatedAt) || null,
    updatedAt: asText(raw.updatedAt ?? raw.UpdatedAt) || null,
    images,
  };
}

/** GET /posts/{postId} — records a view on success. */
export async function fetchPost(postId: string): Promise<Post> {
  try {
    const { data } = await api.get<ApiPost>(
      `${POSTS_PATH}/${encodeURIComponent(postId)}`,
      { timeout: 15000 },
    );
    const mapped = mapPost(data);
    if (!mapped) throw new ApiError("posts.errors.notFound", 404);
    return mapped;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err instanceof Error ? err.message : "posts.errors.loadFailed",
      0,
    );
  }
}

/** GET /posts/{postId}/share-link */
export async function fetchPostShareLink(postId: string): Promise<string> {
  const absolutePostUrl = (candidate?: string | null) => {
    const path = `/posts/${encodeURIComponent(postId)}`;
    if (typeof window === "undefined") return candidate || path;
    try {
      const resolved = new URL(candidate || path, window.location.origin);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        return resolved.href;
      }
    } catch {
      // Fall back to the current public app origin below.
    }
    return new URL(path, window.location.origin).href;
  };
  try {
    const { data } = await api.get<{ shareLink?: string; ShareLink?: string }>(
      `${POSTS_PATH}/${encodeURIComponent(postId)}/share-link`,
      { timeout: 10000 },
    );
    const link = asText(data?.shareLink ?? data?.ShareLink);
    return absolutePostUrl(link);
  } catch (err) {
    if (typeof window !== "undefined") return absolutePostUrl();
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err instanceof Error ? err.message : "posts.errors.shareFailed",
      0,
    );
  }
}

/** POST /posts/{postId}/shares — platform share counter (authenticated). */
export async function recordPostShare(postId: string): Promise<void> {
  try {
    await api.post(`${POSTS_PATH}/${encodeURIComponent(postId)}/shares`);
  } catch {
    /* non-blocking for clipboard share UX */
  }
}
