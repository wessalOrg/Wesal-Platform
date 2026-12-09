/**
 * Photographer setup form models aligned with backend
 * PhotographerSetupRequest / PhotographerSetupSubmission multipart contract.
 */

export const PHOTOGRAPHER_IDENTITY_ACCEPT =
  "image/jpeg,image/png,image/webp,application/pdf";

export const PHOTOGRAPHER_LIMITS = {
  maxStudioNameLength: 200,
  maxStudioLocationLength: 500,
  maxDetailedStudioLocationLength: 500,
  maxFullNameLength: 150,
  maxPhoneNumberLength: 30,
} as const;

type PhotographerSetupSharedValues = {
  phoneNumber: string;
  identityDocument: File | null;
};

type PhotographerStudioValues = PhotographerSetupSharedValues & {
  hasStudio: true;
  studioName: string;
  studioLocation: string;
  detailedStudioLocation: string;
};

type PhotographerIndependentValues = PhotographerSetupSharedValues & {
  hasStudio: false;
  fullName: string;
};

export type PhotographerSetupValues =
  | PhotographerStudioValues
  | PhotographerIndependentValues;

type PhotographerSetupFieldKey =
  | "hasStudio"
  | "studioName"
  | "studioLocation"
  | "detailedStudioLocation"
  | "fullName"
  | "phoneNumber"
  | "identityDocument"
  | "form";

export type PhotographerSetupFieldErrors = Partial<
  Record<PhotographerSetupFieldKey, string>
>;

export type PhotographerSetupResult = {
  isSetupComplete: boolean;
  approvalStatus: string | number;
  hasStudio: boolean;
  submittedAt: string;
};
