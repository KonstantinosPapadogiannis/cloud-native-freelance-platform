/** 4.5 becomes «4,5», the Greek decimal comma. */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}
