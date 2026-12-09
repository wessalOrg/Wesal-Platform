import { redirect } from "next/navigation";
import { REGULAR_PROFILE_PATH } from "@/lib/account-profile-path";

/** Statistics live on the professional home quick-stats section now. */
export default function ProfileStatisticsRoutePage() {
  redirect(REGULAR_PROFILE_PATH);
}
