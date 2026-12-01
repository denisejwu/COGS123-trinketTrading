import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Your browser is still signed in, but the account behind it no longer
 * exists (e.g. the HOST reset the prototype with reset-prototype.sql).
 * Clear the old sign-in and go back to the login page with a short note.
 *
 * It only signs you out if your profile really is gone, so a random page
 * linking here can't log out someone with a working account.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (userId) {
    const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
    if (profile) return NextResponse.redirect(new URL("/", request.url));
    // Ignore errors: the account is already gone on the server side.
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  }

  const response = NextResponse.redirect(new URL("/login?message=account-gone", request.url));
  // Make sure every Supabase login cookie is cleared from this browser.
  // path "/" matters: without it the browser only clears the cookie for
  // /auth, and the old sign-in stays everywhere else.
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) response.cookies.set(cookie.name, "", { path: "/", maxAge: 0 });
  }
  return response;
}
