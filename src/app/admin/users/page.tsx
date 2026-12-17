import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { fmtCount, fmtDate, fmtDateTime, ONBOARDING_STEP_LABELS } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote } from "@/components/admin/stat";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminDb } from "@/lib/admin/dal";
import { loadUsers } from "@/services/admin";

export const metadata: Metadata = { title: "Users" };

const PAGE_SIZE = 25;

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <>
      <AdminPageHeader
        title="Users"
        description="Accounts, how far they got with setup, and when they were last active. Record counts only: amounts, names of accounts and transaction details are never shown."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <UsersList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function UsersList({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const { db } = await requireAdminDb();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);
  const { rows, total: pageTotal } = await loadUsers(db, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, search: q });
  // The total rides on each returned row, so a page past the end has none:
  // ask again for the first row to get the real count.
  const pastEnd = rows.length === 0 && page > 1;
  const total = pastEnd ? (await loadUsers(db, { limit: 1, offset: 0, search: q })).total : pageTotal;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => `/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-4">
      <form role="search" className="flex max-w-md gap-2" action="/admin/users">
        <label htmlFor="user-search" className="sr-only">
          Search by email
        </label>
        <input
          id="user-search"
          name="q"
          defaultValue={q}
          placeholder="Search by email"
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">
          Search
        </button>
      </form>

      <p className="text-sm text-muted-foreground">
        {fmtCount(total)} {total === 1 ? "account" : "accounts"}
        {q && <> matching “{q}”</>}
      </p>

      {pastEnd && total > 0 ? (
        <EmptyNote>
          Page {page} is past the end of the list.{" "}
          <Link href={href(pages)} className="font-medium text-foreground underline underline-offset-2">
            Go to the last page (page {pages})
          </Link>
        </EmptyNote>
      ) : rows.length === 0 ? (
        <EmptyNote>{q ? "No account matches that email." : "No accounts yet."}</EmptyNote>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last sign-in</TableHead>
                <TableHead>Last active</TableHead>
                <TableHead>Setup</TableHead>
                <TableHead numeric>Transactions</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => (
                <TableRow key={u.userId}>
                  <TableCell className="max-w-64 truncate">
                    <Link href={`/admin/users/${u.userId}`} className="font-medium underline-offset-2 hover:underline">
                      {u.email ?? "(no email)"}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(u.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDateTime(u.lastSignInAt)}</TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDateTime(u.lastActiveAt)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {u.onboarded ? "Finished" : u.onboardingStep ? ONBOARDING_STEP_LABELS[u.onboardingStep] : "—"}
                  </TableCell>
                  <TableCell numeric>{fmtCount(u.transactions)}</TableCell>
                  <TableCell>
                    {u.banned ? (
                      <Badge variant="destructive">Disabled</Badge>
                    ) : !u.emailConfirmed ? (
                      <Badge variant="outline">Email not confirmed</Badge>
                    ) : (
                      <Badge variant="secondary">Active</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pages > 1 && !pastEnd && (
        <nav aria-label="Pages" className="flex items-center gap-3 text-sm">
          {page > 1 ? (
            <Link href={href(page - 1)} className="rounded-md border px-3 py-1.5 hover:bg-muted">
              Previous
            </Link>
          ) : null}
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href(page + 1)} className="rounded-md border px-3 py-1.5 hover:bg-muted">
              Next
            </Link>
          ) : null}
        </nav>
      )}
    </div>
  );
}
