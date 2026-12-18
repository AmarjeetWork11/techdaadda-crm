import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";

export interface UpdateSessionResult {
  /** Response carrying any refreshed auth cookies; return or copy cookies from it. */
  response: NextResponse;
  /** Verified user id from the JWT claims, or null when signed out. */
  userId: string | null;
}

/**
 * Refresh the Supabase session for the incoming request and expose the verified user.
 * Always return `response` (or copy its cookies onto a redirect) so refreshed tokens persist.
 */
export async function updateSession(request: NextRequest): Promise<UpdateSessionResult> {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = getSupabaseEnv();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers ?? {}).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // getClaims() validates the JWT signature (does not trust the cookie blindly)
  // and refreshes expired tokens.
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;

  return { response, userId };
}
