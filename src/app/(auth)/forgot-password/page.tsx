import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/lib/leads/constants";

/** Self-serve reset is disabled — only admins set passwords in Settings. */
export default function ForgotPasswordPage() {
  redirect(LOGIN_PATH);
}
