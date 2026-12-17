/**
 * Admin actions and the admin log: every change is recorded before it runs,
 * a change that then doesn't happen gets a "<action>.failed" row, and nothing
 * reports success when no row changed. The database is a small fake.
 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "11111111-1111-4111-8111-111111111111";

type Result = { data?: unknown; error?: { code?: string; message?: string } | null };
const db = {
  audit: [] as Array<Record<string, unknown>>,
  auditError: null as Result["error"],
  writes: [] as Array<{ table: string; op: string; row?: unknown }>,
  next: {} as Partial<Record<"update" | "delete" | "insert" | "select" | "upsert" | "rpc" | "ban", Result>>,
};

function chain(result: Result) {
  const settled = { data: result.data ?? null, error: result.error ?? null };
  const c: Record<string, unknown> = {
    eq: () => c,
    in: () => c,
    select: () => c,
    maybeSingle: () => Promise.resolve(settled),
    then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(settled).then(ok, bad),
  };
  return c;
}

const fakeClient = {
  from(table: string) {
    return {
      insert(row: Record<string, unknown>) {
        if (table === "admin_audit_logs") {
          if (!db.auditError) db.audit.push(row);
          return Promise.resolve({ error: db.auditError });
        }
        db.writes.push({ table, op: "insert", row });
        return Promise.resolve({ error: db.next.insert?.error ?? null });
      },
      update(row: unknown) {
        db.writes.push({ table, op: "update", row });
        return chain(db.next.update ?? { data: [{ id: "x" }] });
      },
      delete() {
        db.writes.push({ table, op: "delete" });
        return chain(db.next.delete ?? { data: [{ id: "x" }] });
      },
      select() {
        return chain(db.next.select ?? { data: null });
      },
      upsert(row: unknown) {
        db.writes.push({ table, op: "upsert", row });
        return Promise.resolve({ error: db.next.upsert?.error ?? null });
      },
    };
  },
  rpc() {
    db.writes.push({ table: "rpc", op: "rpc" });
    return Promise.resolve({ data: db.next.rpc?.data ?? [], error: db.next.rpc?.error ?? null });
  },
  auth: {
    admin: {
      updateUserById() {
        db.writes.push({ table: "auth.users", op: "ban" });
        return Promise.resolve({ error: db.next.ban?.error ?? null });
      },
    },
  },
};

vi.mock("@/lib/auth/dal", () => ({ getSessionUser: async () => ({ id: OWNER, email: "owner@example.test" }) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeClient }));
vi.mock("@/lib/pin/server", () => ({ appUnlocked: async () => true }));
vi.mock("@/lib/push/send", () => ({ pushConfigured: () => false, sendToUser: async () => ({ sent: 0 }) }));
vi.mock("@/lib/settings/product", () => ({
  PRODUCT_SETTINGS_TAG: "product-settings",
  readProductSettings: async () => ({ pushPaused: false }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, updateTag: () => {} }));

const actions = await import("@/actions/admin");

const actionsLogged = () => db.audit.map((r) => r.action);

beforeEach(() => {
  vi.stubEnv("FINSIGHT_ADMIN_USER_IDS", OWNER);
  db.audit = [];
  db.auditError = null;
  db.writes = [];
  db.next = {};
});

describe("admin log records outcomes", () => {
  it("a change that happens leaves one entry", async () => {
    const res = await actions.setFeedbackStatusAction({ id: randomUUID(), status: "resolved" });
    expect(res.ok).toBe(true);
    expect(actionsLogged()).toEqual(["feedback.status"]);
  });

  it("feedback that no longer exists: not reported as done, and a failed entry follows", async () => {
    db.next.update = { data: [] };
    const id = randomUUID();
    const res = await actions.setFeedbackStatusAction({ id, status: "closed" });
    expect(res).toEqual({ ok: false, error: "That feedback no longer exists." });
    expect(actionsLogged()).toEqual(["feedback.status", "feedback.status.failed"]);
    expect(db.audit[1]).toMatchObject({ target_type: "feedback", target_id: id, details: { reason: "not_found" } });
  });

  it("deleting a draft that was sent meanwhile says so", async () => {
    db.next.delete = { data: [] };
    const res = await actions.deleteBroadcastDraftAction(randomUUID());
    expect(res).toEqual({ ok: false, error: "That draft was already sent or deleted." });
    expect(actionsLogged()).toEqual(["broadcast.delete", "broadcast.delete.failed"]);
  });

  it("a block Supabase refuses is logged as failed", async () => {
    db.next.ban = { error: { message: "User not found" } };
    const res = await actions.setUserDisabledAction({ userId: randomUUID(), disabled: true });
    expect(res.ok).toBe(false);
    expect(actionsLogged()).toEqual(["user.disable", "user.disable.failed"]);
    expect(db.audit[1]!.details).toEqual({ reason: "refused" });
  });

  it("an announcement sent from another tab first is logged as already sent", async () => {
    db.next.select = { data: { id: "b", title: "Hi", body: null, link: null, send_push: false, status: "draft" } };
    db.next.rpc = { error: { code: "23514", message: "This announcement was already sent" } };
    const res = await actions.sendBroadcastAction(randomUUID());
    expect(res).toEqual({ ok: false, error: "This announcement was already sent." });
    expect(actionsLogged()).toEqual(["broadcast.send", "broadcast.send.failed"]);
    expect(db.audit[1]!.details).toEqual({ reason: "already_sent" });
  });

  it("a sent announcement is not marked failed by later phone delivery", async () => {
    db.next.select = { data: { id: "b", title: "Hi", body: null, link: null, send_push: false, status: "draft" } };
    db.next.rpc = { data: [OWNER] };
    const res = await actions.sendBroadcastAction(randomUUID());
    expect(res.ok).toBe(true);
    expect(actionsLogged()).toEqual(["broadcast.send"]);
  });

  it("a draft's entry names the same id the draft is saved with, before it is saved", async () => {
    const res = await actions.createBroadcastAction({ title: "Hello", body: "", link: "", audience: "all", sendPush: false });
    expect(res.ok).toBe(true);
    const saved = db.writes.find((w) => w.table === "admin_broadcasts")!.row as { id: string };
    expect(db.audit[0]).toMatchObject({ action: "broadcast.draft", target_id: saved.id });
    if (res.ok) expect(res.data?.id).toBe(saved.id);
  });

  it("a draft the database refuses is logged as failed", async () => {
    db.next.insert = { error: { code: "23514", message: "check violation" } };
    const res = await actions.createBroadcastAction({ title: "Hello", body: "", link: "", audience: "all", sendPush: false });
    expect(res.ok).toBe(false);
    expect(actionsLogged()).toEqual(["broadcast.draft", "broadcast.draft.failed"]);
  });

  it("if the entry can't be written, nothing changes", async () => {
    db.auditError = { code: "42501", message: "denied" };
    const res = await actions.updateProductSettingAction({ key: "ai_paused", value: true });
    expect(res).toEqual({ ok: false, error: "The admin action couldn't be recorded, so it was not completed." });
    expect(db.writes).toEqual([]);
  });

  it("refuses everyone but the owner before touching anything", async () => {
    vi.stubEnv("FINSIGHT_ADMIN_USER_IDS", "22222222-2222-4222-8222-222222222222");
    const res = await actions.setUserDisabledAction({ userId: randomUUID(), disabled: true });
    expect(res.ok).toBe(false);
    expect(db.audit).toEqual([]);
    expect(db.writes).toEqual([]);
  });
});
