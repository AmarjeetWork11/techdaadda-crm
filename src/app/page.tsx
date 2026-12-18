import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getMembership, getSessionUser } from "@/lib/auth/session";
import { DEFAULT_AUTHED_PATH, LOGIN_PATH, homePathForRole } from "@/lib/leads/constants";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <RedirectBySession />
    </Suspense>
  );
}

async function RedirectBySession() {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  const membership = await getMembership(user.id);
  redirect(membership ? homePathForRole(membership.role) : DEFAULT_AUTHED_PATH);
  return null;
}
