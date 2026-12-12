/**
 * Ledger operations (migration 4) against real Postgres (PGlite):
 * transfers, scheduled payments, recorded pay, debt repayments, CSV import,
 * goal contributions, and Row Level Security on the new tables.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createDatabase, createUser } from "../support/pg";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;
let bank: string;
let card: string;
let cash: string;
let bankB: string;

async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
const as = <T>(user: string, sql: string, params: unknown[] = []) => asUser(db, user, () => one<T>(sql, params));
const asAll = <T>(user: string, sql: string, params: unknown[] = []) => asUser(db, user, () => rows<T>(sql, params));

async function account(user: string, name: string, type: string, nature: string, opening: number): Promise<string> {
  return (
    await as<{ id: string }>(
      user,
      `insert into public.financial_accounts (account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
       values ($1, $2, $3, $4, '2026-11-30') returning id`,
      [name, type, nature, opening],
    )
  ).id;
}

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, A, "asha@example.com");
  await createUser(db, B, "bala@example.com");
  bank = await account(A, "Primary Bank", "savings", "asset", 2_500_000);
  card = await account(A, "Credit Card", "credit_card", "liability", 500_000);
  cash = await account(A, "Cash", "cash", "asset", 300_000);
  bankB = await account(B, "Bala Savings", "savings", "asset", 100_000);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("transfers", () => {
  it("writes two grouped legs with the right signs, card payment included", async () => {
    const { group } = await as<{ group: string }>(
      A,
      `select public.create_transfer($1, $2, 500000, '2026-12-09', 'Card payment') as group`,
      [bank, card],
    );
    const legs = await asAll<{ account_id: string; account_delta_minor: string; transaction_type: string }>(
      A,
      `select account_id, account_delta_minor::text, transaction_type from public.transactions where transfer_group_id = $1 order by account_delta_minor`,
      [group],
    );
    expect(legs).toEqual([
      { account_id: bank, account_delta_minor: "-500000", transaction_type: "transfer" },
      { account_id: card, account_delta_minor: "-500000", transaction_type: "transfer" },
    ]);
  });

  it("moving cash between asset accounts debits one and credits the other", async () => {
    const { group } = await as<{ group: string }>(A, `select public.create_transfer($1, $2, 100000, '2026-12-02', 'ATM') as group`, [
      bank,
      cash,
    ]);
    const deltas = await asAll<{ d: string }>(
      A,
      `select account_delta_minor::text as d from public.transactions where transfer_group_id = $1 order by account_delta_minor`,
      [group],
    );
    expect(deltas.map((r) => r.d)).toEqual(["-100000", "100000"]);
  });

  it("refuses the same account twice, zero amounts and another user's account", async () => {
    await expect(as(A, `select public.create_transfer($1, $1, 100, '2026-12-02', 'x')`, [bank])).rejects.toThrow(/two different accounts/);
    await expect(as(A, `select public.create_transfer($1, $2, 0, '2026-12-02', 'x')`, [bank, cash])).rejects.toThrow(/more than zero/);
    await expect(as(A, `select public.create_transfer($1, $2, 100, '2026-12-02', 'x')`, [bank, bankB])).rejects.toThrow(
      /Account not found/,
    );
    const stray = await as<{ n: number }>(A, `select count(*)::int as n from public.transactions where title = 'x'`);
    expect(stray.n).toBe(0);
  });

  it("editing retires both legs and writes two new ones atomically; delete retires both", async () => {
    const { group } = await as<{ group: string }>(A, `select public.create_transfer($1, $2, 2000, '2026-12-03', 'Top up') as group`, [
      bank,
      cash,
    ]);
    const { next } = await as<{ next: string }>(A, `select public.replace_transfer($1, $2, $3, 3000, '2026-12-04', 'Top up') as next`, [
      group,
      bank,
      cash,
    ]);
    const live = await as<{ old: number; fresh: number }>(
      A,
      `select count(*) filter (where transfer_group_id = $1 and deleted_at is null)::int as old,
              count(*) filter (where transfer_group_id = $2 and deleted_at is null)::int as fresh
         from public.transactions`,
      [group, next],
    );
    expect(live).toEqual({ old: 0, fresh: 2 });
    await as(A, `select public.delete_transfer($1)`, [next]);
    const after = await as<{ n: number }>(
      A,
      `select count(*)::int as n from public.transactions where transfer_group_id = $1 and deleted_at is null`,
      [next],
    );
    expect(after.n).toBe(0);
  });

  it("another user cannot edit or delete the transfer", async () => {
    const { group } = await as<{ group: string }>(A, `select public.create_transfer($1, $2, 700, '2026-12-05', 'Mine') as group`, [
      bank,
      cash,
    ]);
    await expect(as(B, `select public.delete_transfer($1)`, [group])).rejects.toThrow(/Transfer not found/);
  });

  it("anonymous callers cannot run any operation", async () => {
    await expect(asAnon(db, () => db.query(`select public.create_transfer($1, $2, 1, '2026-12-01', 'x')`, [bank, cash]))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asAnon(db, () => db.query(`select public.undo_import($1)`, [bank]))).rejects.toThrow(/permission denied/);
  });
});

describe("scheduled payments", () => {
  let rule: string;
  beforeAll(async () => {
    rule = (
      await as<{ id: string }>(
        A,
        `insert into public.recurring_rules (title, commitment_kind, amount_minor, frequency, next_due_date)
         values ('Rent', 'rent', 670000, 'monthly', '2026-12-05') returning id`,
      )
    ).id;
  });

  it("confirming posts one expense, links the occurrence and moves the rule on", async () => {
    const { tx } = await as<{ tx: string }>(
      A,
      `select public.confirm_recurring_payment($1, '2026-12-05', 670000, '2026-12-05', $2, '2027-01-05') as tx`,
      [rule, bank],
    );
    const posted = await as<Record<string, unknown>>(
      A,
      `select transaction_type, amount_minor::int, account_delta_minor::int, source, status from public.transactions where id = $1`,
      [tx],
    );
    expect(posted).toEqual({
      transaction_type: "expense",
      amount_minor: 670000,
      account_delta_minor: -670000,
      source: "recurring",
      status: "posted",
    });
    const occ = await as<Record<string, unknown>>(
      A,
      `select status, linked_transaction_id from public.recurring_occurrences where recurring_rule_id = $1`,
      [rule],
    );
    expect(occ).toEqual({ status: "confirmed", linked_transaction_id: tx });
    const next = await as<{ d: string }>(A, `select next_due_date::text as d from public.recurring_rules where id = $1`, [rule]);
    expect(next.d).toBe("2027-01-05");
  });

  it("paying by card raises what is owed", async () => {
    const sub = (
      await as<{ id: string }>(
        A,
        `insert into public.recurring_rules (title, amount_minor, frequency, next_due_date) values ('OTT', 19900, 'monthly', '2026-12-14') returning id`,
      )
    ).id;
    const { tx } = await as<{ tx: string }>(
      A,
      `select public.confirm_recurring_payment($1, '2026-12-14', 19900, '2026-12-14', $2, '2027-01-14') as tx`,
      [sub, card],
    );
    const d = await as<{ d: number }>(A, `select account_delta_minor::int as d from public.transactions where id = $1`, [tx]);
    expect(d.d).toBe(19900);
  });

  it("skipping records no transaction; a next date before this one is refused", async () => {
    const before = await as<{ n: number }>(A, `select count(*)::int as n from public.transactions`);
    await as(A, `select public.skip_recurring_payment($1, '2027-01-05', '2027-02-05')`, [rule]);
    const after = await as<{ n: number }>(A, `select count(*)::int as n from public.transactions`);
    expect(after.n).toBe(before.n);
    await expect(as(A, `select public.skip_recurring_payment($1, '2027-02-05', '2027-01-01')`, [rule])).rejects.toThrow(/next due date/);
  });

  it("another user's rule is invisible", async () => {
    await expect(
      as(B, `select public.confirm_recurring_payment($1, '2027-02-05', 1, '2027-02-05', $2, '2027-03-05')`, [rule, bankB]),
    ).rejects.toThrow(/Commitment not found/);
  });
});

describe("income records", () => {
  let salary: string;
  beforeAll(async () => {
    salary = (
      await as<{ id: string }>(
        A,
        `insert into public.income_sources (source_name, income_type, net_amount_minor, payroll_frequency, next_expected_date)
         values ('Acme Pvt Ltd', 'salary', 2800000, 'monthly', '2026-12-01') returning id`,
      )
    ).id;
  });

  it("a partial payment is recorded as partly received and keeps the schedule", async () => {
    await as(A, `select public.record_income_payment($1, '2026-12-01', 2000000, '2026-12-01', $2, null, null)`, [salary, bank]);
    const rec = await as<Record<string, unknown>>(
      A,
      `select status, received_amount_minor::int as got from public.income_records where income_source_id = $1`,
      [salary],
    );
    expect(rec).toEqual({ status: "partially_received", got: 2000000 });
    const src = await as<{ d: string }>(A, `select next_expected_date::text as d from public.income_sources where id = $1`, [salary]);
    expect(src.d).toBe("2026-12-01");
  });

  it("the rest settles it and moves the source to its next date", async () => {
    await as(A, `select public.record_income_payment($1, '2026-12-01', 800000, '2026-12-03', $2, null, '2027-01-01')`, [salary, bank]);
    const rec = await as<Record<string, unknown>>(
      A,
      `select status, received_amount_minor::int as got from public.income_records where income_source_id = $1`,
      [salary],
    );
    expect(rec).toEqual({ status: "received", got: 2800000 });
    const income = await as<{ n: number; total: number }>(
      A,
      `select count(*)::int as n, sum(amount_minor)::int as total from public.transactions where income_source_id = $1 and transaction_type = 'income'`,
      [salary],
    );
    expect(income).toEqual({ n: 2, total: 2800000 });
  });

  it("delayed and cancelled are statuses only: no money is posted", async () => {
    await as(A, `select public.set_income_status($1, '2027-01-01', 'delayed', 'Payroll said Monday', null)`, [salary]);
    const delayed = await as<{ status: string; got: number }>(
      A,
      `select status, received_amount_minor::int as got from public.income_records where income_source_id = $1 and expected_date = '2027-01-01'`,
      [salary],
    );
    expect(delayed).toEqual({ status: "delayed", got: 0 });
    await expect(as(A, `select public.set_income_status($1, '2027-01-01', 'received', null, null)`, [salary])).rejects.toThrow(
      /record_income_payment/,
    );
  });

  it("other users cannot see income records", async () => {
    const seen = await asAll(B, `select * from public.income_records`);
    expect(seen).toHaveLength(0);
  });
});

describe("debt repayments", () => {
  let loan: string;
  let interestCategory: string;
  beforeAll(async () => {
    loan = (
      await as<{ id: string }>(
        A,
        `insert into public.liabilities (name, liability_type, outstanding_balance_minor, interest_rate_bp)
         values ('Education loan', 'education_loan', 30000000, 950) returning id`,
      )
    ).id;
    interestCategory = (await as<{ id: string }>(A, `select id from public.categories where name = 'Loan interest'`)).id;
  });

  it("splits principal (transfer, reduces the debt) from interest (expense)", async () => {
    const { payment } = await as<{ payment: string }>(
      A,
      `select public.record_debt_payment($1, '2026-12-10', 1500000, 237500, 0, $2, $3, null) as payment`,
      [loan, bank, interestCategory],
    );
    const p = await as<Record<string, number>>(
      A,
      `select amount_minor::int as amount, principal_minor::int as principal, interest_minor::int as interest from public.liability_payments where id = $1`,
      [payment],
    );
    expect(p).toEqual({ amount: 1737500, principal: 1500000, interest: 237500 });
    const txs = await asAll<{ transaction_type: string; amount_minor: number; d: number }>(
      A,
      `select transaction_type, amount_minor::int, account_delta_minor::int as d from public.transactions where liability_id = $1 order by transaction_type`,
      [loan],
    );
    expect(txs).toEqual([
      { transaction_type: "expense", amount_minor: 237500, d: -237500 },
      { transaction_type: "transfer", amount_minor: 1500000, d: -1500000 },
    ]);
    const left = await as<{ o: number }>(A, `select outstanding_balance_minor::int as o from public.liabilities where id = $1`, [loan]);
    expect(left.o).toBe(28500000);
  });

  it("refuses principal above the balance and leaves nothing behind", async () => {
    const before = await as<{ n: number }>(A, `select count(*)::int as n from public.transactions`);
    await expect(
      as(A, `select public.record_debt_payment($1, '2026-12-11', 99999999, 0, 0, $2, null, null)`, [loan, bank]),
    ).rejects.toThrow(/more than the outstanding/);
    const after = await as<{ n: number }>(A, `select count(*)::int as n from public.transactions`);
    expect(after.n).toBe(before.n);
  });

  it("other users cannot see repayments", async () => {
    expect(await asAll(B, `select * from public.liability_payments`)).toHaveLength(0);
  });
});

describe("CSV import", () => {
  const sha = "a".repeat(64);
  const good = [
    { title: "Swiggy", transaction_type: "expense", amount_minor: 45000, transaction_date: "2026-12-02", external_reference: "UPI-1" },
    {
      title: "Refund Amazon",
      transaction_type: "refund",
      amount_minor: 120000,
      transaction_date: "2026-12-03",
      external_reference: "UPI-2",
    },
  ];

  it("imports every row and the batch in one step, with signs from the account", async () => {
    const { batch } = await as<{ batch: string }>(A, `select public.import_transactions($1, 'dec.csv', $2, $3::jsonb, 3, 1, 0) as batch`, [
      bank,
      sha,
      JSON.stringify(good),
    ]);
    const b = await as<Record<string, unknown>>(
      A,
      `select status, total_rows, successful_rows, rejected_rows from public.import_batches where id = $1`,
      [batch],
    );
    expect(b).toEqual({ status: "completed", total_rows: 3, successful_rows: 2, rejected_rows: 1 });
    const deltas = await asAll<{ d: number }>(
      A,
      `select account_delta_minor::int as d from public.transactions where import_batch_id = $1 order by transaction_date`,
      [batch],
    );
    expect(deltas.map((r) => r.d)).toEqual([-45000, 120000]);
  });

  it("the same file cannot be imported twice", async () => {
    await expect(
      as(A, `select public.import_transactions($1, 'dec.csv', $2, $3::jsonb, 2, 0, 0)`, [bank, sha, JSON.stringify(good)]),
    ).rejects.toThrow(/import_batches_no_reimport|duplicate key/);
  });

  it("one bad row rolls back the whole import", async () => {
    const before = await as<{ n: number; b: number }>(
      A,
      `select (select count(*)::int from public.transactions) as n, (select count(*)::int from public.import_batches) as b`,
    );
    const bad = [good[0], { ...good[1], amount_minor: -5 }];
    await expect(
      as(A, `select public.import_transactions($1, 'bad.csv', null, $2::jsonb, 2, 0, 0)`, [bank, JSON.stringify(bad)]),
    ).rejects.toThrow();
    await expect(
      as(A, `select public.import_transactions($1, 'bad.csv', null, $2::jsonb, 1, 0, 0)`, [
        bank,
        JSON.stringify([{ ...good[0], transaction_type: "transfer" }]),
      ]),
    ).rejects.toThrow(/income, expenses or refunds/);
    const after = await as<{ n: number; b: number }>(
      A,
      `select (select count(*)::int from public.transactions) as n, (select count(*)::int from public.import_batches) as b`,
    );
    expect(after).toEqual(before);
  });

  it("undo removes the imported rows and frees the file for another try", async () => {
    const { id } = await as<{ id: string }>(A, `select id from public.import_batches where file_sha256 = $1`, [sha]);
    const { removed } = await as<{ removed: number }>(A, `select public.undo_import($1) as removed`, [id]);
    expect(removed).toBe(2);
    await as(A, `select public.import_transactions($1, 'dec.csv', $2, $3::jsonb, 2, 0, 0)`, [bank, sha, JSON.stringify(good)]);
  });

  it("cannot import into another user's account", async () => {
    await expect(
      as(B, `select public.import_transactions($1, 'x.csv', null, $2::jsonb, 1, 0, 0)`, [bank, JSON.stringify([good[0]])]),
    ).rejects.toThrow(/Account not found/);
  });
});

describe("goal contributions", () => {
  let goal: string;
  beforeAll(async () => {
    goal = (
      await as<{ id: string }>(
        A,
        `insert into public.savings_goals (name, target_amount_minor, current_amount_minor) values ('Laptop', 8000000, 1000000) returning id`,
      )
    ).id;
  });

  it("keeps the goal total and status in step with contributions", async () => {
    await as(A, `insert into public.goal_contributions (goal_id, amount_minor, contribution_date) values ($1, 7000000, '2026-12-01')`, [
      goal,
    ]);
    let g = await as<{ c: number; s: string }>(
      A,
      `select current_amount_minor::int as c, status as s from public.savings_goals where id = $1`,
      [goal],
    );
    expect(g).toEqual({ c: 8000000, s: "achieved" });
    await as(A, `insert into public.goal_contributions (goal_id, amount_minor, contribution_date) values ($1, -500000, '2026-12-02')`, [
      goal,
    ]);
    g = await as(A, `select current_amount_minor::int as c, status as s from public.savings_goals where id = $1`, [goal]);
    expect(g).toEqual({ c: 7500000, s: "active" });
  });

  it("a withdrawal cannot take a goal below zero", async () => {
    await expect(
      as(A, `insert into public.goal_contributions (goal_id, amount_minor, contribution_date) values ($1, -99999999, '2026-12-03')`, [
        goal,
      ]),
    ).rejects.toThrow(/below zero/);
  });

  it("another user cannot contribute to it", async () => {
    await expect(
      as(B, `insert into public.goal_contributions (goal_id, amount_minor, contribution_date) values ($1, 100, '2026-12-03')`, [goal]),
    ).rejects.toThrow(/foreign key|violates/);
  });
});
