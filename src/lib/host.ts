/**
 * The HOST account runs the session: name exactly "HOST" (capital
 * letters) and no "School or city". It can start and end every event.
 * Same rule as is_host_account() in 0011_host_account.sql.
 */
export function isHostAccount(profile: { display_name: string; location: string | null }) {
  return profile.display_name === "HOST" && !(profile.location ?? "").trim();
}
