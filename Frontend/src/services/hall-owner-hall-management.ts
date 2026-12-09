import { assertHallImages } from "@/lib/hall-image-validation";
import { readAuthenticatedAccount } from "@/lib/authenticated-account";
import api from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { getAccessToken } from "@/lib/auth-token";
import { isDemoModeEnabled } from "@/lib/demo-mode";
import {
  mapOwnerHallDetailsDto,
  OWNER_HALL_DETAILS_PATH,
  UPDATE_OWNER_HALL_PATH,
} from "@/lib/hall-owner-hall-management-mapper";
import {
  mapHallFormToUpdateHallRequest,
  type UpdateOwnerHallRequest,
} from "@/lib/hall-owner-hall-update-mapper";
import type {
  HallEditFormValues,
  HallOwnerHallDetails,
} from "@/types/hall-owner-hall-management";

function toUpdateHallFormData(
  values: HallEditFormValues,
  body: UpdateOwnerHallRequest,
): FormData {
  const formData = new FormData();
  formData.append("payload", JSON.stringify(body));
  if (values.mainPhoto) {
    formData.append("mainPhoto", values.mainPhoto, values.mainPhoto.name);
  }
  for (const photo of values.photos) {
    formData.append("photos", photo, photo.name);
  }
  return formData;
}

function dropJsonContentType() {
  return [
    (body: unknown, headers: { delete?: (name: string) => void } | Record<string, unknown>) => {
      if (typeof FormData !== "undefined" && body instanceof FormData && headers) {
        if (typeof headers.delete === "function") {
          headers.delete("Content-Type");
        } else {
          delete (headers as Record<string, unknown>)["Content-Type"];
        }
      }
      return body;
    },
  ];
}

function ownerHallManagementUsesMock(): boolean {
  if (!isDemoModeEnabled()) return false;
  const token = getAccessToken();
  return !token || token.startsWith("stub-");
}

const demoHallObjectUrls = new Map<string, Set<string>>();

function revokeDemoHallObjectUrls(hallId: string) {
  const urls = demoHallObjectUrls.get(hallId);
  if (!urls) return;
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}

function trackDemoHallObjectUrl(hallId: string, url: string) {
  let urls = demoHallObjectUrls.get(hallId);
  if (!urls) {
    urls = new Set();
    demoHallObjectUrls.set(hallId, urls);
  }
  urls.add(url);
}

type DemoHallSeed = Pick<
  HallOwnerHallDetails,
  | "name"
  | "status"
  | "editability"
  | "region"
  | "address"
  | "capacity"
  | "price"
  | "paymentStatus"
  | "mainImageUrl"
  | "rating"
  | "reviewCount"
> & {
  photos?: string[];
};

const DEMO_HALL_META: Record<string, DemoHallSeed> = {
  "demo-hall-approved": {
    name: "قاعة النور",
    status: "Approved",
    editability: "editable",
    region: "Gaza",
    address: "تل الهوا",
    capacity: 450,
    price: 1500,
    paymentStatus: "Paid",
    mainImageUrl: "/halls/featured-lotus.webp",
    photos: ["/halls/featured-02.webp", "/halls/featured-03.webp"],
    rating: 4.8,
    reviewCount: 36,
  },
  "demo-hall-pending": {
    name: "قاعة الأمل",
    status: "Pending",
    editability: "editable",
    region: "North Gaza",
    address: "جباليا",
    capacity: 320,
    price: 980,
    paymentStatus: "Unpaid",
    mainImageUrl: "/halls/featured-02.webp",
    photos: ["/halls/featured-04.webp"],
    rating: 4.2,
    reviewCount: 11,
  },
  "demo-hall-rejected": {
    name: "قاعة الياسمين",
    status: "Rejected",
    editability: "editable",
    region: "South Gaza",
    address: "خانيونس",
    capacity: 280,
    price: 850,
    paymentStatus: "Unpaid",
    mainImageUrl: "/halls/featured-05.webp",
    photos: [],
    rating: 3.9,
    reviewCount: 7,
  },
};

function buildDemoHallDetails(hallId: string): HallOwnerHallDetails {
  const meta = DEMO_HALL_META[hallId] ?? {
    name: "",
    status: "Pending" as const,
    editability: "editable" as const,
    region: "Gaza" as const,
    address: "",
    capacity: 0,
    price: 0,
    paymentStatus: "Unpaid" as const,
    mainImageUrl: null,
    photos: [],
  };

  const photos = (meta.photos ?? []).map((url, index) => ({
    id: `${hallId}-photo-${index}`,
    url,
    apiUrl: url,
  }));

  return {
    id: hallId,
    name: meta.name,
    status: meta.status,
    editability: meta.editability,
    contactPhone: "+970599000010",
    region: meta.region,
    address: meta.address,
    detailedAddress: meta.address,
    description: "",
    capacity: meta.capacity,
    price: meta.price,
    showPrice: true,
    youtubeVideoUrl: "",
    features: [],
    otherFeatures: "",
    paymentStatus: meta.paymentStatus,
    paymentReceiptUploadedAt: null,
    hasPaymentReceipt: meta.paymentStatus !== "Unpaid",
    mainImageUrl: meta.mainImageUrl,
    mainImageApiUrl: meta.mainImageUrl,
    hourlySlotStart: null,
    hourlySlotEnd: null,
    photos,
    adminLocked: false,
    systemLocked: false,
    rating: meta.rating ?? null,
    reviewCount: meta.reviewCount ?? null,
  };
}

/**
 * Fetches current management details for one owned hall (server source of truth).
 * GET /api/v1/owner/halls/{hallId}
 */
export async function fetchOwnerHallDetails(
  hallId: string,
): Promise<HallOwnerHallDetails> {
  if (ownerHallManagementUsesMock()) {
    return buildDemoHallDetails(hallId);
  }

  try {
    const { data } = await api.get<unknown>(OWNER_HALL_DETAILS_PATH(hallId), {
      timeout: 10000,
    });
    const mapped = mapOwnerHallDetailsDto(data, hallId);
    if (!mapped) {
      throw new ApiError("owner.management.hallEdit.errors.notFound", 404);
    }
    return mapped;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err instanceof Error
        ? err.message
        : "owner.management.hallEdit.errors.loadFailed",
      0,
    );
  }
}

/**
 * Updates an owned hall (wesal-api US-OWNER-07).
 * PUT /api/v1/owner/halls/{hallId}
 * JSON when only existing photo URLs change; multipart when new cover/gallery files are picked.
 */
export async function updateOwnerHall(
  hallId: string,
  values: HallEditFormValues,
): Promise<HallOwnerHallDetails | null> {
  const imageOwner = readAuthenticatedAccount();
  await assertHallImages(values.mainPhoto, values.photos);
  if (readAuthenticatedAccount() !== imageOwner) throw new ApiError("owner.management.hallEdit.errors.submitFailed", 0);
  const body = mapHallFormToUpdateHallRequest(values);
  const hasNewFiles = Boolean(values.mainPhoto) || values.photos.length > 0;

  if (ownerHallManagementUsesMock()) {
    revokeDemoHallObjectUrls(hallId);
    const current = buildDemoHallDetails(hallId);
    const keptPhotos = values.existingPhotos.map((photo) => ({
      id: photo.id,
      url: photo.url,
      apiUrl: photo.apiUrl,
    }));
    const addedPhotos = values.photos.map((file, index) => {
      const url = URL.createObjectURL(file);
      trackDemoHallObjectUrl(hallId, url);
      return {
        id: `new-${file.name}-${file.lastModified}-${index}`,
        url,
      };
    });
    const coverUrl = values.mainPhoto
      ? (() => {
          const url = URL.createObjectURL(values.mainPhoto!);
          trackDemoHallObjectUrl(hallId, url);
          return url;
        })()
      : values.coverPhotoUrl ?? addedPhotos[0]?.url ?? keptPhotos[0]?.url ?? null;
    return {
      ...current,
      name: body.name?.trim() || current.name,
      contactPhone: body.contactPhone?.trim() || current.contactPhone,
      address: body.address?.trim() || current.address,
      detailedAddress: body.detailedAddress?.trim() || current.detailedAddress,
      description: body.description?.trim() || current.description,
      capacity:
        typeof body.capacity === "number" ? body.capacity : current.capacity,
      price: typeof body.price === "number" ? body.price : current.price,
      youtubeVideoUrl:
        body.youtubeVideoUrl?.trim() || current.youtubeVideoUrl,
      photos: [...keptPhotos, ...addedPhotos],
      mainImageUrl: coverUrl,
      editability: current.editability === "locked" ? "locked" : "editable",
    };
  }

  try {
    const { data, status } = hasNewFiles
      ? await api.put<unknown>(
          UPDATE_OWNER_HALL_PATH(hallId),
          toUpdateHallFormData(values, body),
          {
            timeout: 30000,
            transformRequest: dropJsonContentType(),
          },
        )
      : await api.put<unknown>(UPDATE_OWNER_HALL_PATH(hallId), body, {
          timeout: 30000,
          headers: { "Content-Type": "application/json" },
        });

    if (status === 204 || data === "" || data == null) {
      return null;
    }

    return mapOwnerHallDetailsDto(data, hallId);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err instanceof Error
        ? err.message
        : "owner.management.hallEdit.errors.submitFailed",
      0,
    );
  }
}
