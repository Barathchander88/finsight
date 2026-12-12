/**
 * Migrations + Row Level Security, exercised against real Postgres (PGlite).
 * PRD §22 and §28: "User A cannot access User B's transactions", "User A cannot
 * update User B's account", "Invalid IDs return safe errors", ownership on
 * every mutation.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createDatabase, createUser } from "../support/pg";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;
let accountA: string;
let accountB: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await db.query<T>(sql, params);
  return result.rows[0] as T;
}

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, A, "asha@example.com", "Asha Rao");
  await createUser(db, B, "bala@example.com");

  accountA = await asUser(
    db,
    A,
    async () =>
      (
        await one<{ id: string }>(
          `insert into public.financial_accounts (account_name, account_type, account_nature, opening_balance_minor)
       values ('Primary Bank', 'savings', 'asset', 2500000) returning id`,
        )
      ).id,
  );
  accountB = await asUser(
    db,
    B,
    async () =>
      (
        await one<{ id: string }>(
          `insert into public.financial_accounts (account_name, account_type, account_nature, opening_balance_minor)
       values ('Bala Savings', 'savings', 'asset', 100000) returning id`,
        )
      ).id,
  );
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("signup trigger", () => {
  it("creates a profile with Indian defaults", async () => {
    const profile = await one<Record<string, unknown>>(`select * from public.profiles where user_id = $1`, [A]);
    expect(profile).toMatchObject({
      email: "asha@example.com",
      full_name: "Asha Rao",
      default_currency: "INR",
      timezone: "Asia/Kolkata",
      fiscal_year_start_month: 4,
      ai_enabled: false,
      onboarding_step: 1,
      onboarding_completed_at: null,
    });
  });

  it("copies the default category tree to each user", async () => {
    const counts = await one<{ parents: number; children: number; income: number }>(
      `select count(*) filter (where category_type = 'expense' and parent_category_id is null)::int as parents,
              count(*) filter (where parent_category_id is not null)::int as children,
              count(*) filter (where category_type = 'income')::int as income
         from public.categories where user_id = $1`,
      [B],
    );
    expect(counts).toEqual({ parents: 7, children: 22, income: 9 });
  });
});

describe("row level security", () => {
  it("each user sees only their own accounts", async () => {
    const seenByA = await asUser(db, A, () => db.query<{ id: string }>(`select id from public.financial_accounts`));
    expect(seenByA.rows.map((r) => r.id)).toEqual([accountA]);
    const seenByB = await asUser(db, B, () => db.query(`select * from public.profiles`));
    expect(seenByB.rows).toHaveLength(1);
  });

  it("User B cannot read, update or delete User A's account by guessing its id", async () => {
    await asUser(db, B, async () => {
      expect((await db.query(`select * from public.financial_accounts where id = $1`, [accountA])).rows).toEqual([]);
      const updated = await db.query(`update public.financial_accounts set account_name = 'pwned' where id = $1`, [accountA]);
      expect(updated.affectedRows).toBe(0);
      const deleted = await db.query(`delete from public.financial_accounts where id = $1`, [accountA]);
      expect(deleted.affectedRows).toBe(0);
    });
    const name = await one<{ account_name: string }>(`select account_name from public.financial_accounts where id = $1`, [accountA]);
    expect(name.account_name).toBe("Primary Bank");
  });

  it("User B cannot create rows owned by User A", async () => {
    await expect(
      asUser(db, B, () =>
        db.query(
          `insert into public.financial_accounts (user_id, account_name, account_type, account_nature) values ($1, 'x', 'cash', 'asset')`,
          [A],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("User B cannot hand their own row over to User A", async () => {
    await expect(
      asUser(db, B, () => db.query(`update public.financial_accounts set user_id = $1 where id = $2`, [A, accountB])),
    ).rejects.toThrow(/row-level security/);
  });

  it("User B cannot record a transaction against User A's account (composite foreign key)", async () => {
    await expect(
      asUser(db, B, () =>
        db.query(
          `insert into public.transactions (account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date)
           values ($1, 'sneaky', 'expense', 100, -100, '2026-12-10')`,
          [accountA],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("anonymous callers get nothing", async () => {
    await expect(asAnon(db, () => db.query(`select * from public.financial_accounts`))).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, () => db.query(`select * from public.profiles`))).rejects.toThrow(/permission denied/);
  });

  it("users can edit preferences but not their identity columns", async () => {
    await asUser(db, A, async () => {
      const result = await db.query(`update public.profiles set full_name = 'Asha R', timezone = 'Asia/Kolkata' where user_id = $1`, [A]);
      expect(result.affectedRows).toBe(1);
    });
    await expect(asUser(db, A, () => db.query(`update public.profiles set email = 'x@evil.test' where user_id = $1`, [A]))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asUser(db, A, () => db.query(`update public.profiles set user_id = $1 where user_id = $2`, [B, A]))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("AI analysis cannot be switched on without recorded consent", async () => {
    await expect(asUser(db, A, () => db.query(`update public.profiles set ai_enabled = true where user_id = $1`, [A]))).rejects.toThrow(
      /ai_needs_consent/,
    );
  });

  it("users write notifications only into their own inbox, and never snapshots or arbitrary audit rows", async () => {
    await asUser(db, A, () => db.query(`insert into public.notifications (user_id, kind, title) values ($1, 'system', 'x')`, [A]));
    await expect(
      asUser(db, A, () => db.query(`insert into public.notifications (user_id, kind, title) values ($1, 'system', 'x')`, [B])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(db, A, () =>
        db.query(`insert into public.notifications (user_id, kind, title, created_at) values ($1, 'system', 'x', now())`, [A]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, A, () =>
        db.query(
          `insert into public.monthly_snapshots (user_id, period_start, period_end, income_minor, expense_minor, savings_minor, assets_minor, liabilities_minor, net_worth_minor)
           values ($1, '2026-11-01', '2026-11-30', 0, 0, 0, 0, 0, 0)`,
          [A],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, A, () => db.query(`insert into public.audit_logs (user_id, entity_type, action) values ($1, 'x', 'delete')`, [A])),
    ).rejects.toThrow(/row-level security/);
    await asUser(db, A, () =>
      db.query(`insert into public.audit_logs (user_id, entity_type, action) values ($1, 'profile', 'export')`, [A]),
    );
  });
});

describe("ledger integrity", () => {
  const insertTx = (values: string) =>
    db.query(
      `insert into public.transactions (account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date, transfer_group_id)
       values ${values}`,
      [],
    );

  it("rejects a delta that does not match the amount", async () => {
    await expect(asUser(db, A, () => insertTx(`('${accountA}', 'x', 'expense', 100, -90, '2026-12-10', null)`))).rejects.toThrow(
      /delta_is_the_amount/,
    );
  });

  it("rejects a transfer without a transfer group, and a grouped non-transfer", async () => {
    await expect(asUser(db, A, () => insertTx(`('${accountA}', 'x', 'transfer', 100, -100, '2026-12-10', null)`))).rejects.toThrow(
      /transfers_are_grouped/,
    );
    await expect(
      asUser(db, A, () => insertTx(`('${accountA}', 'x', 'expense', 100, -100, '2026-12-10', gen_random_uuid())`)),
    ).rejects.toThrow(/transfers_are_grouped/);
  });

  it("rejects credit cards recorded as assets", async () => {
    await expect(
      asUser(db, A, () =>
        db.query(
          `insert into public.financial_accounts (account_name, account_type, account_nature) values ('Card', 'credit_card', 'asset')`,
        ),
      ),
    ).rejects.toThrow(/credit_cards_are_liabilities/);
  });

  it("transactions are soft-deleted, never hard-deleted, and every change is audited", async () => {
    const tx = await asUser(
      db,
      A,
      async () =>
        (
          await one<{ id: string }>(
            `insert into public.transactions (account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date)
         values ($1, 'Groceries', 'expense', 120000, -120000, '2026-12-09') returning id`,
            [accountA],
          )
        ).id,
    );
    await expect(asUser(db, A, () => db.query(`delete from public.transactions where id = $1`, [tx]))).rejects.toThrow(/permission denied/);
    await asUser(db, A, async () => {
      await db.query(`update public.transactions set title = 'Groceries (BigBasket)' where id = $1`, [tx]);
      await db.query(`update public.transactions set deleted_at = now() where id = $1`, [tx]);
    });
    const trail = await asUser(db, A, () =>
      db.query<{ action: string; changed_fields: string[] }>(
        `select action, changed_fields from public.audit_logs where entity_id = $1 order by created_at, action`,
        [tx],
      ),
    );
    expect(trail.rows.map((r) => r.action).sort()).toEqual(["create", "delete", "update"]);
    expect(trail.rows.find((r) => r.action === "update")?.changed_fields).toEqual(["title"]);
  });

  it("an opening-balance change is audited as an adjustment, without the amounts", async () => {
    await asUser(db, A, () => db.query(`update public.financial_accounts set opening_balance_minor = 2600000 where id = $1`, [accountA]));
    const row = await one<Record<string, unknown>>(
      `select action, changed_fields from public.audit_logs where entity_id = $1 and action = 'adjust'`,
      [accountA],
    );
    expect(row).toEqual({ action: "adjust", changed_fields: ["opening_balance_minor"] });
  });

  it("deleting a category keeps its transactions (uncategorised)", async () => {
    const categoryId = await asUser(
      db,
      A,
      async () =>
        (await one<{ id: string }>(`insert into public.categories (name, category_type) values ('Pets', 'expense') returning id`)).id,
    );
    const txId = await asUser(
      db,
      A,
      async () =>
        (
          await one<{ id: string }>(
            `insert into public.transactions (account_id, category_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date)
         values ($1, $2, 'Vet', 'expense', 50000, -50000, '2026-12-08') returning id`,
            [accountA, categoryId],
          )
        ).id,
    );
    await asUser(db, A, () => db.query(`delete from public.categories where id = $1`, [categoryId]));
    const tx = await one<{ category_id: string | null; user_id: string }>(
      `select category_id, user_id from public.transactions where id = $1`,
      [txId],
    );
    expect(tx).toEqual({ category_id: null, user_id: A });
  });

  it("a scheduled income needs a next date; an irregular one does not", async () => {
    await expect(
      asUser(db, A, () =>
        db.query(
          `insert into public.income_sources (source_name, income_type, net_amount_minor, payroll_frequency) values ('Pay', 'salary', 100, 'monthly')`,
        ),
      ),
    ).rejects.toThrow(/scheduled_income_has_next_date/);
    await asUser(db, A, () =>
      db.query(
        `insert into public.income_sources (source_name, income_type, net_amount_minor, payroll_frequency) values ('Freelance', 'freelance', 500000, 'irregular')`,
      ),
    );
  });
});

describe("account deletion", () => {
  it("removes every row belonging to the user and leaves others untouched", async () => {
    await db.query(`delete from auth.users where id = $1`, [A]);
    const leftovers = await one<{ n: number }>(
      `select (select count(*) from public.profiles where user_id = $1)
            + (select count(*) from public.financial_accounts where user_id = $1)
            + (select count(*) from public.transactions where user_id = $1)
            + (select count(*) from public.categories where user_id = $1)
            + (select count(*) from public.audit_logs where user_id = $1) as n`,
      [A],
    );
    expect(Number(leftovers.n)).toBe(0);
    const bAccounts = await one<{ n: number }>(`select count(*)::int as n from public.financial_accounts where user_id = $1`, [B]);
    expect(bAccounts.n).toBe(1);
  });
});
