/**
 * The categories a new user gets in the database carry the same colours as
 * src/lib/data/default-categories.ts (the preview and the colour picker).
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_EXPENSE_GROUPS, INCOME_CATEGORY_COLOUR } from "@/lib/data/default-categories";
import { createDatabase, createUser } from "../support/pg";

const USER = "c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0";
let db: PGlite;

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, USER, "colours@finsight.local");
}, 60_000);

describe("default category colours", () => {
  it("seeds each expense group, and its children, in the banknote colour", async () => {
    const { rows } = await db.query<{ name: string; colour: string; parent: string | null }>(
      `select c.name, c.colour, p.name as parent
         from public.categories c left join public.categories p on p.id = c.parent_category_id
        where c.user_id = $1 and c.category_type = 'expense'`,
      [USER],
    );
    for (const group of DEFAULT_EXPENSE_GROUPS) {
      const own = rows.filter((r) => r.name === group.name || r.parent === group.name);
      expect(own.length).toBe(1 + group.children.length);
      for (const r of own) expect(r.colour.toUpperCase()).toBe(group.colour.toUpperCase());
    }
  });

  it("seeds income categories in the income colour", async () => {
    const { rows } = await db.query<{ colour: string }>(
      `select distinct upper(colour) as colour from public.categories where user_id = $1 and category_type = 'income'`,
      [USER],
    );
    expect(rows).toEqual([{ colour: INCOME_CATEGORY_COLOUR.toUpperCase() }]);
  });
});
