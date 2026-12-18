/** Required when outcome maps to Lost / not interested. */
export const LOST_REASONS = [
  "Price too high",
  "Already has vendor / software",
  "No need right now",
  "Wrong decision maker",
  "Went with competitor",
  "Business closed / invalid",
  "Other",
] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export function outcomeRequiresLostReason(outcome: string): boolean {
  return (
    outcome === "Connected — Not interested" ||
    outcome === "Already has software or website" ||
    outcome === "Do not contact"
  );
}
