import api from "@/lib/api";

/**
 * Fetches an API-mediated media path with the axios Bearer client and returns
 * a blob object URL. Use for admin/private media that rejects bare `<img>`
 * requests. Public offer/post image GETs are anonymous — prefer a normal `<img>`.
 */
export async function fetchAuthenticatedMediaBlob(
  imagePath: string,
): Promise<string | null> {
  const trimmed = imagePath.trim();
  if (!trimmed) return null;

  let path = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      path = url.pathname + url.search;
    } catch {
      return null;
    }
  }

  if (path.startsWith("/api/v1/")) {
    path = path.slice("/api/v1".length);
  }

  const { data, headers } = await api.get<Blob>(path, {
    responseType: "blob",
    timeout: 20000,
  });
  if (!(data instanceof Blob) || data.size === 0) return null;

  const typeHeader =
    typeof headers["content-type"] === "string"
      ? headers["content-type"].split(";")[0]?.trim()
      : "";
  const blob =
    typeHeader && !data.type ? new Blob([data], { type: typeHeader }) : data;
  return URL.createObjectURL(blob);
}

/**
 * True when the URL must be loaded via the authenticated API client.
 * Offer/post cover routes are AllowAnonymous — card UIs use direct `<img>`
 * so the browser can parallelize and cache. Admin thumbs still call
 * {@link fetchAuthenticatedMediaBlob} explicitly.
 */
export function isAuthenticatedMediaPath(_url: string | null | undefined): boolean {
  // Kept for AuthenticatedApiImage; public publishing images no longer need blob auth.
  return false;
}
