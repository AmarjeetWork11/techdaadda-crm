import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { DEFAULT_AUTHED_PATH, LOGIN_PATH } from "@/lib/leads/constants";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <RedirectBySession />
    </Suspense>
  );
}

async function RedirectBySession() {
  const user = await getSessionUser();
  redirect(user ? DEFAULT_AUTHED_PATH : LOGIN_PATH);
  return null;
}
