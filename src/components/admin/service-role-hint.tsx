/** Plain-text hint for missing server secret — no secrets embedded. */
export function hasServiceRoleConfiguredClientHint(): string {
  return "Add SUPABASE_SERVICE_ROLE_KEY to .env.local (and Netlify env) to create users and reset passwords from the CRM. Find it in Supabase → Project Settings → API → service_role (secret). Never put it in NEXT_PUBLIC_* variables.";
}
