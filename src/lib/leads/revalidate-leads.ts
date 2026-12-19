import { revalidatePath } from "next/cache";

/** Refresh both lead books after a lead, quote, payment or import change. */
export function revalidateLeadBooks() {
  revalidatePath("/leads");
  revalidatePath("/maintenance-leads");
  revalidatePath("/research");
  revalidatePath("/today");
  revalidatePath("/maintenance-today");
  revalidatePath("/follow-ups");
  revalidatePath("/maintenance-follow-ups");
}
