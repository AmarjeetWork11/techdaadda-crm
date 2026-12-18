import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/lib/leads/constants";

/** Password changes are admin-only via Settings. */
export default function ResetPasswordPage() {
  redirect(LOGIN_PATH);
}
