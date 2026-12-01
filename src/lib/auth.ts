import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Helpers for "who is logged in?" on the server.
 *
 * `cache()` means that if several components ask during the same request,
 * we only hit Supabase once.
 */

/** The logged-in user's id, or null if nobody is logged in. */
export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  // getClaims() verifies the login token instead of trusting the cookie blindly.
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
});

/** The logged-in user's profile row, or null if logged out. */
export const getMyProfile = cache(async () => {
  const userId = await getUserId();
  if (!userId) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw new Error(`Could not load your profile: ${error.message}`);
  if (!data) {
    // Signed in, but the account is gone (usually because the prototype
    // was reset with reset-prototype.sql). Clear the old sign-in and start
    // again from the login page.
    redirect("/auth/expired");
  }
  return data;
});

/** For pages that require login: returns your profile or sends you to /login. */
export async function requireProfile() {
  const profile = await getMyProfile();
  if (!profile) redirect("/login");
  return profile;
}

/** For Server Actions: returns your user id or sends you to /login. */
export async function requireUserId() {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  return userId;
}
