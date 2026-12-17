import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Admin data loaders. Each one calls a database function or table that only
 * the server key may use, and each returns counts, dates and status only.
 * Callers must have passed requireAdminDb() first.
 */

export interface AdminKpis {
  usersTotal: number;
  signups7d: number;
  signups30d: number;
  onboarded: number;
  active7d: number;
  active30d: number;
  pushUsers: number;
  pinUsers: number;
  aiEnabledUsers: number;
  generatedAt: string;
}

function n(v: unknown): number {
  const x = typeof v === "string" ? Number(v) : typeof v === "number" ? v : 0;
  return Number.isFinite(x) ? x : 0;
}

function fail(what: string, error: { message?: string } | null): never {
  // Database messages stay on the server log; the page shows a plain sentence.
  if (error?.message) console.error(JSON.stringify({ level: "error", kind: "admin_read", what, message: error.message.slice(0, 200) }));
  throw new Error(`${what} couldn't be loaded. Check that the admin migrations are applied.`);
}

export async function loadKpis(db: SupabaseClient): Promise<AdminKpis> {
  const { data, error } = await db.rpc("admin_kpis");
  if (error || !data) fail("Headline figures", error);
  const d = data as Record<string, unknown>;
  return {
    usersTotal: n(d.users_total),
    signups7d: n(d.signups_7d),
    signups30d: n(d.signups_30d),
    onboarded: n(d.onboarded),
    active7d: n(d.active_7d),
    active30d: n(d.active_30d),
    pushUsers: n(d.push_users),
    pinUsers: n(d.pin_users),
    aiEnabledUsers: n(d.ai_enabled_users),
    generatedAt: String(d.generated_at ?? new Date().toISOString()),
  };
}

export interface DailyRow {
  day: string;
  signups: number;
  activeUsers: number;
  transactionsAdded: number;
  aiQuestions: number;
}

export async function loadDailySeries(db: SupabaseClient, days: number): Promise<DailyRow[]> {
  const { data, error } = await db.rpc("admin_daily_series", { p_days: days });
  if (error) fail("Daily activity", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    day: String(r.day),
    signups: n(r.signups),
    activeUsers: n(r.active_users),
    transactionsAdded: n(r.transactions_added),
    aiQuestions: n(r.ai_questions),
  }));
}

export interface AdminUserRow {
  userId: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  banned: boolean;
  onboardingStep: number | null;
  onboarded: boolean;
  transactions: number;
  lastActiveAt: string | null;
}

export async function loadUsers(
  db: SupabaseClient,
  opts: { limit: number; offset: number; search?: string | null },
): Promise<{ rows: AdminUserRow[]; total: number }> {
  const { data, error } = await db.rpc("admin_user_list", { p_limit: opts.limit, p_offset: opts.offset, p_search: opts.search || null });
  if (error) fail("Users", error);
  const raw = (data ?? []) as Array<Record<string, unknown>>;
  return {
    total: raw.length ? n(raw[0]!.total_count) : 0,
    rows: raw.map((r) => ({
      userId: String(r.user_id),
      email: (r.email as string | null) ?? null,
      createdAt: String(r.created_at),
      lastSignInAt: (r.last_sign_in_at as string | null) ?? null,
      emailConfirmed: Boolean(r.email_confirmed),
      banned: Boolean(r.banned),
      onboardingStep: r.onboarding_step == null ? null : n(r.onboarding_step),
      onboarded: Boolean(r.onboarded),
      transactions: n(r.transactions),
      lastActiveAt: (r.last_active_at as string | null) ?? null,
    })),
  };
}

export interface AdminUserSummary {
  userId: string;
  email: string | null;
  fullName: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  bannedUntil: string | null;
  onboardingStep: number | null;
  onboardedAt: string | null;
  aiEnabled: boolean;
  lastActiveAt: string | null;
  devices: { push: number; pin: number };
  records: Record<string, number>;
}

export async function loadUserSummary(db: SupabaseClient, userId: string): Promise<AdminUserSummary | null> {
  const { data, error } = await db.rpc("admin_user_summary", { p_user: userId });
  if (error) fail("This user's summary", error);
  if (!data) return null;
  const d = data as Record<string, unknown>;
  const devices = (d.devices ?? {}) as Record<string, unknown>;
  const records = (d.records ?? {}) as Record<string, unknown>;
  return {
    userId: String(d.user_id),
    email: (d.email as string | null) ?? null,
    fullName: (d.full_name as string | null) ?? null,
    createdAt: String(d.created_at),
    lastSignInAt: (d.last_sign_in_at as string | null) ?? null,
    emailConfirmed: Boolean(d.email_confirmed),
    bannedUntil: (d.banned_until as string | null) ?? null,
    onboardingStep: d.onboarding_step == null ? null : n(d.onboarding_step),
    onboardedAt: (d.onboarded_at as string | null) ?? null,
    aiEnabled: Boolean(d.ai_enabled),
    lastActiveAt: (d.last_active_at as string | null) ?? null,
    devices: { push: n(devices.push), pin: n(devices.pin) },
    records: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, n(v)])),
  };
}

export async function loadFeatureAdoption(db: SupabaseClient): Promise<Array<{ feature: string; users: number }>> {
  const { data, error } = await db.rpc("admin_feature_adoption");
  if (error) fail("Feature use", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({ feature: String(r.feature), users: n(r.users) }));
}

export async function loadOnboardingFunnel(db: SupabaseClient): Promise<Array<{ step: number; users: number }>> {
  const { data, error } = await db.rpc("admin_onboarding_funnel");
  if (error) fail("Onboarding progress", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({ step: n(r.step), users: n(r.users) }));
}

export async function loadNotificationStats(
  db: SupabaseClient,
  days: number,
): Promise<Array<{ kind: string; created: number; read: number }>> {
  const { data, error } = await db.rpc("admin_notification_stats", { p_days: days });
  if (error) fail("Notification figures", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({ kind: String(r.kind), created: n(r.created), read: n(r.read) }));
}

// --- Feedback ---------------------------------------------------------------

export interface FeedbackRow {
  id: string;
  userId: string;
  kind: string;
  message: string;
  page: string | null;
  appVersion: string | null;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
}

export async function loadFeedback(db: SupabaseClient, status: string | null): Promise<FeedbackRow[]> {
  let q = db
    .from("feedback")
    .select("id, user_id, kind, message, page, app_version, status, created_at, resolved_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) fail("Feedback", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    kind: String(r.kind),
    message: String(r.message),
    page: (r.page as string | null) ?? null,
    appVersion: (r.app_version as string | null) ?? null,
    status: String(r.status),
    createdAt: String(r.created_at),
    resolvedAt: (r.resolved_at as string | null) ?? null,
  }));
}

export async function loadFeedbackCounts(db: SupabaseClient): Promise<Record<string, number>> {
  const statuses = ["new", "triaged", "resolved", "closed"] as const;
  const counts = await Promise.all(
    statuses.map(async (s) => {
      const { count, error } = await db.from("feedback").select("id", { count: "exact", head: true }).eq("status", s);
      if (error) fail("Feedback counts", error);
      return [s, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts);
}

export async function loadFeedbackNotes(
  db: SupabaseClient,
  ids: readonly string[],
): Promise<Record<string, Array<{ note: string; createdAt: string }>>> {
  if (ids.length === 0) return {};
  const { data, error } = await db
    .from("feedback_notes")
    .select("feedback_id, note, created_at")
    .in("feedback_id", ids)
    .order("created_at");
  if (error) fail("Feedback notes", error);
  const out: Record<string, Array<{ note: string; createdAt: string }>> = {};
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const id = String(r.feedback_id);
    (out[id] ??= []).push({ note: String(r.note), createdAt: String(r.created_at) });
  }
  return out;
}

export async function loadEmails(db: SupabaseClient, userIds: readonly string[]): Promise<Record<string, string | null>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return {};
  const { data, error } = await db.from("profiles").select("user_id, email").in("user_id", unique);
  if (error) fail("Sender emails", error);
  return Object.fromEntries(((data ?? []) as Array<{ user_id: string; email: string | null }>).map((r) => [r.user_id, r.email]));
}

// --- Announcements ------------------------------------------------------------

export interface BroadcastRow {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  audience: "all" | "onboarded";
  sendPush: boolean;
  status: "draft" | "sent";
  recipients: number;
  pushed: number;
  createdAt: string;
  sentAt: string | null;
}

export async function loadBroadcasts(db: SupabaseClient): Promise<BroadcastRow[]> {
  const { data, error } = await db
    .from("admin_broadcasts")
    .select("id, title, body, link, audience, send_push, status, recipients, pushed, created_at, sent_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) fail("Announcements", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    body: (r.body as string | null) ?? null,
    link: (r.link as string | null) ?? null,
    audience: r.audience === "all" ? "all" : "onboarded",
    sendPush: Boolean(r.send_push),
    status: r.status === "sent" ? "sent" : "draft",
    recipients: n(r.recipients),
    pushed: n(r.pushed),
    createdAt: String(r.created_at),
    sentAt: (r.sent_at as string | null) ?? null,
  }));
}

/** How many people an announcement would reach right now. */
export async function loadAudienceSizes(db: SupabaseClient): Promise<{ all: number; onboarded: number }> {
  const [all, onboarded] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("profiles").select("id", { count: "exact", head: true }).not("onboarding_completed_at", "is", null),
  ]);
  if (all.error) fail("Audience size", all.error);
  if (onboarded.error) fail("Audience size", onboarded.error);
  return { all: all.count ?? 0, onboarded: onboarded.count ?? 0 };
}

// --- System health ------------------------------------------------------------

export interface CronRunRow {
  id: string;
  job: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  users: number;
  alerts: number;
  pushes: number;
  devicesRemoved: number;
  failures: number;
  errorCode: string | null;
}

export async function loadCronRuns(db: SupabaseClient): Promise<CronRunRow[]> {
  const { data, error } = await db.from("cron_runs").select("*").order("started_at", { ascending: false }).limit(20);
  if (error) fail("Scheduled job runs", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    job: String(r.job),
    startedAt: String(r.started_at),
    finishedAt: (r.finished_at as string | null) ?? null,
    ok: (r.ok as boolean | null) ?? null,
    users: n(r.users),
    alerts: n(r.alerts),
    pushes: n(r.pushes),
    devicesRemoved: n(r.devices_removed),
    failures: n(r.failures),
    errorCode: (r.error_code as string | null) ?? null,
  }));
}

export interface ErrorRow {
  day: string;
  route: string;
  name: string;
  occurrences: number;
  lastSeenAt: string;
}

export async function loadAppErrors(db: SupabaseClient, days: number): Promise<ErrorRow[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db
    .from("app_errors")
    .select("day, route, name, occurrences, last_seen_at")
    .gte("day", since)
    .order("day", { ascending: false })
    .order("occurrences", { ascending: false })
    .limit(100);
  if (error) fail("Server errors", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    day: String(r.day),
    route: String(r.route),
    name: String(r.name),
    occurrences: n(r.occurrences),
    lastSeenAt: String(r.last_seen_at),
  }));
}

export async function loadMigrationVersion(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.rpc("admin_migration_version");
  if (error) return null;
  return (data as string | null) ?? null;
}

// --- Admin audit ----------------------------------------------------------------

export interface AdminAuditRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export async function loadAdminAudit(db: SupabaseClient, action: string | null): Promise<AdminAuditRow[]> {
  let q = db.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
  // A filter shows the action and any failure that followed it.
  if (action) q = q.in("action", [action, `${action}.failed`]);
  const { data, error } = await q;
  if (error) fail("Admin activity", error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    actorId: String(r.actor_id),
    action: String(r.action),
    targetType: (r.target_type as string | null) ?? null,
    targetId: (r.target_id as string | null) ?? null,
    details: (r.details as Record<string, unknown>) ?? {},
    createdAt: String(r.created_at),
  }));
}
