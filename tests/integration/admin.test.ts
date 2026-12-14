/**
 * Admin panel database objects (migrations 11–16): only the server key may
 * use them, ordinary users and visitors get nothing, the read functions
 * return counts and dates (never money or descriptions), the admin log is
 * append-only, and feedback is private to its sender.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createDatabase, createUser } from "../support/pg";

const DEMO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const NEWBIE = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const OWNER = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
let db: PGlite;

async function asService<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role service_role`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}

const ADMIN_TABLES = ["admin_audit_logs", "cron_runs", "app_errors", "feedback_notes", "admin_broadcasts", "product_settings"];
const ADMIN_FUNCTIONS = [
  "admin_kpis()",
  "admin_user_list(25, 0, null)",
  `admin_user_summary('${DEMO}')`,
  "admin_daily_series(7)",
  "admin_feature_adoption()",
  "admin_onboarding_funnel()",
  "admin_notification_stats(30)",
  "admin_record_error('/x', 'Error', null)",
  "admin_migration_version()",
  `admin_send_broadcast('${DEMO}')`,
];

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, DEMO, "demo@finsight.local");
  await db.exec(readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8"));
  await createUser(db, NEWBIE, "new@finsight.local");
  await createUser(db, OWNER, "owner@finsight.local");
  await db.query(`update auth.users set last_sign_in_at = now(), email_confirmed_at = now() where id = $1`, [DEMO]);
}, 60_000);

describe("access", () => {
  it("gives visitors and signed-in users no access to admin tables", async () => {
    for (const t of ADMIN_TABLES) {
      await expect(
        asAnon(db, () => db.query(`select * from public.${t}`)),
        `anon ${t}`,
      ).rejects.toThrow(/permission denied/);
      await expect(
        asUser(db, DEMO, () => db.query(`select * from public.${t}`)),
        `user ${t}`,
      ).rejects.toThrow(/permission denied/);
    }
    await expect(
      asUser(db, DEMO, () => db.query(`insert into public.admin_audit_logs (actor_id, action) values ($1, 'user.view')`, [DEMO])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, DEMO, () => db.query(`update public.product_settings set value = 'false' where key = 'signups_open'`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("lets nobody but the server key run the admin functions", async () => {
    for (const f of ADMIN_FUNCTIONS) {
      await expect(
        asAnon(db, () => db.query(`select public.${f}`)),
        `anon ${f}`,
      ).rejects.toThrow(/permission denied/);
      await expect(
        asUser(db, DEMO, () => db.query(`select public.${f}`)),
        `user ${f}`,
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe("read functions", () => {
  it("counts real rows for the headline figures", async () => {
    const k = (await asService(() => db.query<{ k: Record<string, number> }>(`select public.admin_kpis() as k`))).rows[0]!.k;
    expect(k.users_total).toBe(3);
    expect(k.onboarded).toBe(1); // only the seeded demo user finished setup
    expect(k.active_7d).toBe(1); // the demo user's seeded records left audit rows
    expect(k.push_users).toBe(0);
    expect(k.signups_7d).toBe(3);
  });

  it("lists users with counts and status, newest first, with search and paging", async () => {
    const all = await asService(() => db.query<Record<string, unknown>>(`select * from public.admin_user_list(25, 0, null)`));
    expect(all.rows).toHaveLength(3);
    expect(Number(all.rows[0]!.total_count)).toBe(3);
    const demo = all.rows.find((r) => r.user_id === DEMO)!;
    expect(demo).toMatchObject({ email: "demo@finsight.local", onboarded: true, email_confirmed: true, banned: false });
    expect(Number(demo.transactions)).toBeGreaterThan(0);

    const found = await asService(() => db.query<Record<string, unknown>>(`select * from public.admin_user_list(25, 0, 'NEW@')`));
    expect(found.rows.map((r) => r.user_id)).toEqual([NEWBIE]);
    const page = await asService(() => db.query(`select * from public.admin_user_list(1, 1, null)`));
    expect(page.rows).toHaveLength(1);
    const capped = await asService(() => db.query(`select * from public.admin_user_list(100000, -5, null)`));
    expect(capped.rows).toHaveLength(3);
  });

  it("never returns amounts, names of records or descriptions", async () => {
    const summary = (await asService(() => db.query<{ s: Record<string, unknown> }>(`select public.admin_user_summary($1) as s`, [DEMO])))
      .rows[0]!.s;
    const list = (await asService(() => db.query(`select * from public.admin_user_list(25, 0, null)`))).rows;
    const text = JSON.stringify({ summary, list });
    // Seeded values: a salary of ₹28,000 (2800000 paise), rent, account names.
    for (const secret of ["2800000", "670000", "Salary", "Rent"]) expect(text, secret).not.toContain(secret);
    expect(Object.keys(summary).sort()).toEqual(
      [
        "ai_enabled",
        "banned_until",
        "created_at",
        "devices",
        "email",
        "email_confirmed",
        "full_name",
        "last_active_at",
        "last_sign_in_at",
        "onboarded_at",
        "onboarding_step",
        "records",
        "user_id",
      ].sort(),
    );
    expect((summary.records as Record<string, number>).transactions).toBeGreaterThan(0);
  });

  it("returns null for an unknown user", async () => {
    const r = await asService(() =>
      db.query<{ s: unknown }>(`select public.admin_user_summary('00000000-0000-4000-8000-000000000000') as s`),
    );
    expect(r.rows[0]!.s).toBeNull();
  });

  it("gives one row per day, clamped to 1–365 days", async () => {
    const week = await asService(() => db.query<Record<string, unknown>>(`select * from public.admin_daily_series(7)`));
    expect(week.rows).toHaveLength(7);
    expect(week.rows.reduce((s, r) => s + Number(r.signups), 0)).toBe(3);
    expect((await asService(() => db.query(`select * from public.admin_daily_series(0)`))).rows).toHaveLength(1);
    expect((await asService(() => db.query(`select * from public.admin_daily_series(9999)`))).rows).toHaveLength(365);
  });

  it("reports feature use and setup progress from real rows", async () => {
    const adoption = Object.fromEntries(
      (await asService(() => db.query<{ feature: string; users: string }>(`select * from public.admin_feature_adoption()`))).rows.map(
        (r) => [r.feature, Number(r.users)],
      ),
    );
    expect(adoption.accounts).toBe(1);
    expect(adoption.transactions).toBe(1);
    expect(adoption.push).toBe(0);
    const funnel = (await asService(() => db.query<{ step: number; users: string }>(`select * from public.admin_onboarding_funnel()`)))
      .rows;
    expect(funnel.map((r) => [r.step, Number(r.users)])).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });
});

describe("admin log", () => {
  it("can be added to but never changed or removed, even by the server", async () => {
    await asService(() =>
      db.query(`insert into public.admin_audit_logs (actor_id, action, target_type, target_id) values ($1, 'user.view', 'user', $2)`, [
        OWNER,
        DEMO,
      ]),
    );
    await expect(asService(() => db.query(`update public.admin_audit_logs set action = 'user.enable'`))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asService(() => db.query(`delete from public.admin_audit_logs`))).rejects.toThrow(/permission denied/);
    // The trigger stops the table owner too.
    await expect(db.query(`delete from public.admin_audit_logs`)).rejects.toThrow(/cannot be changed or removed/);
    expect((await db.query(`select 1 from public.admin_audit_logs`)).rows).toHaveLength(1);
  });

  it("refuses badly formed actions", async () => {
    await expect(
      asService(() => db.query(`insert into public.admin_audit_logs (actor_id, action) values ($1, 'DROP TABLE')`, [OWNER])),
    ).rejects.toThrow(/check/);
  });
});

describe("feedback", () => {
  it("lets a user send feedback that only they (and the server) can see", async () => {
    await asUser(db, DEMO, () =>
      db.query(`insert into public.feedback (kind, message, page) values ('bug', 'The forecast chart is empty', '/forecast')`),
    );
    const own = await asUser(db, DEMO, () => db.query<{ user_id: string; status: string }>(`select user_id, status from public.feedback`));
    expect(own.rows).toEqual([{ user_id: DEMO, status: "new" }]);
    expect((await asUser(db, NEWBIE, () => db.query(`select * from public.feedback`))).rows).toHaveLength(0);
    expect((await asService(() => db.query(`select * from public.feedback`))).rows).toHaveLength(1);
  });

  it("doesn't let a user post as someone else, set a status, or edit", async () => {
    await expect(
      asUser(db, NEWBIE, () =>
        db.query(`insert into public.feedback (user_id, kind, message) values ($1, 'bug', 'Pretending to be demo')`, [DEMO]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, NEWBIE, () =>
        db.query(`insert into public.feedback (kind, message, status) values ('bug', 'Marking my own as done', 'resolved')`),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, DEMO, () => db.query(`update public.feedback set status = 'resolved'`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, DEMO, () => db.query(`delete from public.feedback`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, DEMO, () => db.query(`insert into public.feedback (kind, message) values ('bug', 'hi')`))).rejects.toThrow(
      /check/,
    );
  });

  it("keeps the owner's notes away from users", async () => {
    const id = (await db.query<{ id: string }>(`select id from public.feedback limit 1`)).rows[0]!.id;
    await asService(() =>
      db.query(`insert into public.feedback_notes (feedback_id, author_id, note) values ($1, $2, 'Reproduced on Android')`, [id, OWNER]),
    );
    await asService(() => db.query(`update public.feedback set status = 'triaged' where id = $1`, [id]));
    await expect(asUser(db, DEMO, () => db.query(`select * from public.feedback_notes`))).rejects.toThrow(/permission denied/);
    const own = await asUser(db, DEMO, () => db.query<{ status: string }>(`select status from public.feedback`));
    expect(own.rows[0]!.status).toBe("triaged");
  });
});

describe("announcements", () => {
  it("delivers a draft once to its audience's inboxes", async () => {
    const id = (
      await asService(() =>
        db.query<{ id: string }>(
          `insert into public.admin_broadcasts (title, body, link, audience, created_by) values ('New: monthly review', 'See what changed', '/whats-new', 'all', $1) returning id`,
          [OWNER],
        ),
      )
    ).rows[0]!.id;
    const sent = await asService(() => db.query<{ admin_send_broadcast: string }>(`select * from public.admin_send_broadcast($1)`, [id]));
    expect(sent.rows.map((r) => r.admin_send_broadcast).sort()).toEqual([DEMO, NEWBIE, OWNER].sort());

    const inbox = await asUser(db, NEWBIE, () =>
      db.query<{ kind: string; title: string; link: string }>(`select kind, title, link from public.notifications`),
    );
    expect(inbox.rows).toEqual([{ kind: "system", title: "New: monthly review", link: "/whats-new" }]);
    const row = (
      await asService(() =>
        db.query<{ status: string; recipients: number }>(`select status, recipients from public.admin_broadcasts where id = $1`, [id]),
      )
    ).rows[0]!;
    expect(row).toEqual({ status: "sent", recipients: 3 });

    await expect(asService(() => db.query(`select * from public.admin_send_broadcast($1)`, [id]))).rejects.toThrow(/already sent/);
  });

  it("sends 'finished setup' announcements only to onboarded people", async () => {
    const id = (
      await asService(() =>
        db.query<{ id: string }>(
          `insert into public.admin_broadcasts (title, audience, created_by) values ('Tip', 'onboarded', $1) returning id`,
          [OWNER],
        ),
      )
    ).rows[0]!.id;
    const sent = await asService(() => db.query<{ admin_send_broadcast: string }>(`select * from public.admin_send_broadcast($1)`, [id]));
    expect(sent.rows.map((r) => r.admin_send_broadcast)).toEqual([DEMO]);
  });

  it("refuses links that leave FinSight", async () => {
    await expect(
      asService(() =>
        db.query(`insert into public.admin_broadcasts (title, link, created_by) values ('x', 'https://evil.example', $1)`, [OWNER]),
      ),
    ).rejects.toThrow(/check/);
  });
});

describe("system health and settings", () => {
  it("counts errors per day, route and name", async () => {
    await asService(() => db.query(`select public.admin_record_error('/overview', 'TypeError', 'abc')`));
    await asService(() => db.query(`select public.admin_record_error('/overview', 'TypeError', null)`));
    const rows = (
      await asService(() =>
        db.query<{ occurrences: number; last_digest: string }>(`select occurrences, last_digest from public.app_errors`),
      )
    ).rows;
    expect(rows).toEqual([{ occurrences: 2, last_digest: "abc" }]);
  });

  it("records scheduled runs with totals only", async () => {
    const id = (
      await asService(() => db.query<{ id: string }>(`insert into public.cron_runs (job) values ('notify-morning') returning id`))
    ).rows[0]!.id;
    await asService(() => db.query(`update public.cron_runs set ok = true, users = 3, finished_at = now() where id = $1`, [id]));
    expect((await asService(() => db.query(`select * from public.cron_runs where ok`))).rows).toHaveLength(1);
  });

  it("starts with FinSight's original behaviour and rejects malformed values", async () => {
    const rows = (
      await asService(() => db.query<{ key: string; value: unknown }>(`select key, value from public.product_settings order by key`))
    ).rows;
    expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
      ai_paused: false,
      announcement_banner: { enabled: false, message: "", tone: "info" },
      push_paused: false,
      signups_open: true,
    });
    await expect(
      asService(() => db.query(`update public.product_settings set value = '"yes"' where key = 'signups_open'`)),
    ).rejects.toThrow(/check/);
    await expect(asService(() => db.query(`insert into public.product_settings (key, value) values ('is_admin', 'true')`))).rejects.toThrow(
      /check/,
    );
    await expect(
      asService(() =>
        db.query(
          `update public.product_settings set value = '{"enabled": true, "message": "x", "tone": "loud"}' where key = 'announcement_banner'`,
        ),
      ),
    ).rejects.toThrow(/check/);
  });

  it("has no applied-migration table in tests, so the version is null", async () => {
    expect((await asService(() => db.query<{ v: string | null }>(`select public.admin_migration_version() as v`))).rows[0]!.v).toBeNull();
  });
});
