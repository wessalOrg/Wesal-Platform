import api from "@/lib/api";
import {
  mapAccountLockStatus,
  mapAdminActionResult,
  mapAdminModeratedContentPage,
} from "@/lib/admin-moderation-mapper";
import type {
  AccountLockStatus,
  AdminActionResult,
  AdminModeratedContentPage,
  AdminModerationListQuery,
  CreateAccountLockPayload,
} from "@/types/admin-moderation";

export const ADMIN_MODERATION_PATH = "/admin/moderation";

function listParams(query: AdminModerationListQuery = {}) {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 10,
  };
  if (query.ownerId?.trim()) params.ownerId = query.ownerId.trim();
  if (query.ownerRole?.trim()) params.ownerRole = query.ownerRole.trim();
  if (query.search?.trim()) params.search = query.search.trim();
  return params;
}

/** DELETE /admin/moderation/posts/{postId} — body `{ reason }`. */
export async function deleteModeratedPost(
  postId: string,
  reason: string,
): Promise<AdminActionResult> {
  const { data } = await api.delete<unknown>(
    `${ADMIN_MODERATION_PATH}/posts/${encodeURIComponent(postId)}`,
    { data: { reason: reason.trim() }, timeout: 15000 },
  );
  return mapAdminActionResult(data);
}

/** DELETE /admin/moderation/offers/{offerId} — body `{ reason }`. */
export async function deleteModeratedOffer(
  offerId: string,
  reason: string,
): Promise<AdminActionResult> {
  const { data } = await api.delete<unknown>(
    `${ADMIN_MODERATION_PATH}/offers/${encodeURIComponent(offerId)}`,
    { data: { reason: reason.trim() }, timeout: 15000 },
  );
  return mapAdminActionResult(data);
}

/** POST /admin/moderation/users/{userId}/lock */
export async function lockProfessionalAccount(
  userId: string,
  payload: CreateAccountLockPayload,
): Promise<AccountLockStatus> {
  const { data } = await api.post<unknown>(
    `${ADMIN_MODERATION_PATH}/users/${encodeURIComponent(userId)}/lock`,
    {
      durationHours: payload.durationHours,
      reason: payload.reason?.trim() || null,
    },
    { timeout: 15000 },
  );
  return mapAccountLockStatus(data);
}

/** DELETE /admin/moderation/users/{userId}/lock */
export async function unlockProfessionalAccount(
  userId: string,
): Promise<AccountLockStatus> {
  const { data } = await api.delete<unknown>(
    `${ADMIN_MODERATION_PATH}/users/${encodeURIComponent(userId)}/lock`,
    { timeout: 15000 },
  );
  return mapAccountLockStatus(data);
}

/** GET /admin/moderation/posts */
export async function fetchAdminModeratedPosts(
  query: AdminModerationListQuery = {},
): Promise<AdminModeratedContentPage> {
  const { data } = await api.get<unknown>(`${ADMIN_MODERATION_PATH}/posts`, {
    params: listParams(query),
    timeout: 15000,
  });
  return mapAdminModeratedContentPage(data, "post");
}

/** GET /admin/moderation/offers */
export async function fetchAdminModeratedOffers(
  query: AdminModerationListQuery = {},
): Promise<AdminModeratedContentPage> {
  const { data } = await api.get<unknown>(`${ADMIN_MODERATION_PATH}/offers`, {
    params: listParams(query),
    timeout: 15000,
  });
  return mapAdminModeratedContentPage(data, "offer");
}

/**
 * Authenticated blob for admin moderation image routes (Bearer required).
 * Path may be absolute `/api/v1/admin/moderation/...` or relative to the API base.
 */
export { fetchAuthenticatedMediaBlob as fetchAdminModerationImageBlob } from "@/services/authenticated-media";
