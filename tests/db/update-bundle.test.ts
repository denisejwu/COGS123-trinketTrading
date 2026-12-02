/**
 * supabase/update.sql (migrations 0013 and later + seed) must catch up a
 * database that missed some updates, and be safe to run more than once.
 * Then the clean-slate reset must run.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { createTestDb } from "./harness";

function bundle(from: string) {
  const dir = join("supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && f >= from).sort();
  return ["begin;", ...files.map((f) => readFileSync(join(dir, f), "utf8")), readFileSync("supabase/seed.sql", "utf8"), "commit;"].join("\n");
}

describe("update.sql", () => {
  it("runs twice in a row without errors, and the reset works afterwards", async () => {
    const db = await createTestDb({ seed: true });
    const sql = bundle("0013");
    await db.exec(sql);
    await db.exec(sql);
    await db.exec(readFileSync("supabase/reset-prototype.sql", "utf8"));

    const { rows } = await db.query<{ real: number; practice: number; items: number }>(
      `select count(*) filter (where not is_demo)::int as real, count(*) filter (where is_demo)::int as practice,
              (select count(*) from public.listings l join public.profiles p on p.id = l.owner_id where p.is_demo)::int as items
       from public.profiles`,
    );
    expect(rows[0]).toEqual({ real: 0, practice: 1, items: 1 });
  });
});
