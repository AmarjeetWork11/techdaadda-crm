import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import {
  DEFAULT_AUTHED_PATH,
  LOGIN_PATH,
  PUBLIC_PATHS,
} from "@/lib/leads/constants";

const ROBOTS_TAG = "noindex, nofollow, noarchive, nosnippet";

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function redirectTo(request: NextRequest, source: NextResponse, pathname: string, search = "") {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search;
  const redirect = NextResponse.redirect(url);
  // Preserve refreshed auth cookies / cache headers set during session refresh.
  source.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  source.headers.forEach((value, key) => {
    if (key.toLowerCase() === "cache-control") redirect.headers.set(key, value);
  });
  redirect.headers.set("X-Robots-Tag", ROBOTS_TAG);
  return redirect;
}

export async function middleware(request: NextRequest) {
  const { response, userId } = await updateSession(request);
  const { pathname } = request.nextUrl;
  const isAuthenticated = userId !== null;

  if (!isAuthenticated && !isPublicPath(pathname)) {
    const next =
      pathname !== "/" ? `?next=${encodeURIComponent(pathname + request.nextUrl.search)}` : "";
    return redirectTo(request, response, LOGIN_PATH, next);
  }

  // `?error=no_workspace` is how the app tells a signed-in user with no membership to
  // sign out; do not bounce them back into the app or we would loop.
  const showLoginError = request.nextUrl.searchParams.get("error") === "no_workspace";

  if (isAuthenticated && ((pathname === LOGIN_PATH && !showLoginError) || pathname === "/")) {
    return redirectTo(request, response, DEFAULT_AUTHED_PATH);
  }

  response.headers.set("X-Robots-Tag", ROBOTS_TAG);
  return response;
}

export const config = {
  matcher: [
    // Skip static assets, image optimisation and metadata files.
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
