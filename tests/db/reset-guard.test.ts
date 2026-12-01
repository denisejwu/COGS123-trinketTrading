/**
 * reset-prototype.sql safety: it refuses to run before update.sql (0013),
 * and it keeps only one practice trader (Mochi).
 */
import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createTestDb } from "./harness";
it("reset stops with a clear message if update.sql (0013) wasn't run, and changes nothing", async () => {
  const db = await createTestDb({ seed: true });
  // Pretend 0013 is missing: put back the old "needs 6 practice traders" check.
  await db.exec(`create or replace function public.add_demo_activity(p_community_id uuid) returns int language plpgsql as $f$
    begin if coalesce(0, 0) < 6 then return 0; end if; return 0; end; $f$;`);
  await db.query("insert into public.profiles (id, username, display_name, is_demo) values ('d0000000-0000-4000-8000-000000000002', 'kai_pins', 'Kai', true)");
  await expect(db.exec(readFileSync("supabase/reset-prototype.sql", "utf8"))).rejects.toThrow(/Run supabase\/update.sql first/);
  await db.exec("rollback").catch(() => {});
  const n = (await db.query<{ n: number }>("select count(*)::int as n from public.profiles where is_demo")).rows[0].n;
  expect(n).toBe(2); // nothing was changed
});
it("reset keeps only Mochi when extra practice traders are still there", async () => {
  const db = await createTestDb({ seed: true });
  const bb = (await db.query<{ id: string }>("select id from public.communities where slug = 'blind-boxes'")).rows[0].id;
  await db.query("insert into public.profiles (id, username, display_name, is_demo) values ('d0000000-0000-4000-8000-000000000002', 'kai_pins', 'Kai', true)");
  await db.query("select public._demo_listing('d0000000-0000-4000-8000-000000000002', $1, 'common', true)", [bb]);
  await db.exec(readFileSync("supabase/reset-prototype.sql", "utf8"));
  const rows = (await db.query<{ username: string }>("select username from public.profiles where is_demo")).rows;
  expect(rows.map((r) => r.username)).toEqual(["mochi_trades"]);
});
