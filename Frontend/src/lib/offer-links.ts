/** Public offer deep link; the ID is fetched directly, independently of feed pagination. */
export function professionalOfferPath(offerId: string): string {
  return `/posts-and-offers?offer=${encodeURIComponent(offerId.trim())}`;
}
