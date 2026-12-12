import { Banknote, CalendarClock, Check, Landmark, PiggyBank, ShieldCheck, Calculator, NotebookPen } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { AccountForm } from "@/components/forms/account-form";
import { CommitmentForm } from "@/components/forms/commitment-form";
import { GoalForm } from "@/components/forms/goal-form";
import { IncomeForm } from "@/components/forms/income-form";
import { type AppPrefs, AppPrefsProvider } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import type { Account, Goal, IncomeSource, RecurringRule } from "@/lib/data/rows";
import { formatDate } from "@/lib/finance/dates";
import { PAYROLL_FREQUENCY_LABELS, RECURRENCE_FREQUENCY_LABELS } from "@/lib/finance/schedules";
import type { OverviewData } from "@/lib/overview/build-overview";
import { cn } from "@/lib/utils";
import { ACCOUNT_TYPE_LABELS, COMMITMENT_KIND_LABELS } from "@/lib/validation/setup";
import type { ProfileBasicsInput } from "@/lib/validation/profile";
import { FinishButton, ProfileStepForm, RemoveButton, StepButton } from "./step-controls";

export const ONBOARDING_STEPS = [
  { title: "Welcome", short: "Welcome" },
  { title: "About you", short: "You" },
  { title: "Your accounts", short: "Accounts" },
  { title: "Your income", short: "Income" },
  { title: "Regular commitments", short: "Commitments" },
  { title: "A savings goal", short: "Goals" },
  { title: "Your starting point", short: "Summary" },
] as const;

export interface OnboardingData {
  step: number;
  preview: boolean;
  prefs: AppPrefs;
  profile: ProfileBasicsInput;
  accounts: Account[];
  incomeSources: IncomeSource[];
  rules: RecurringRule[];
  goals: Goal[];
  overview: OverviewData | null;
}

export function OnboardingView({ data, signOut }: { data: OnboardingData; signOut?: ReactNode }) {
  const { step } = data;
  const current = ONBOARDING_STEPS[step - 1]!;

  return (
    <AppPrefsProvider value={data.prefs}>
      <div className="min-h-dvh">
        <header className="border-b bg-card/70 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-5">
            <Logo />
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="hidden sm:inline">Setting up FinSight</span>
              {signOut}
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-5xl gap-8 px-5 py-8 md:grid-cols-[13rem_minmax(0,1fr)] md:py-12">
          <nav aria-label="Setup steps">
            <p className="mb-3 text-sm font-medium md:hidden">
              Step {step} of {ONBOARDING_STEPS.length}: {current.title}
            </p>
            <div className="flex gap-1 md:hidden" aria-hidden>
              {ONBOARDING_STEPS.map((s, i) => (
                <span key={s.title} className={cn("h-1.5 flex-1 rounded-full", i < step ? "bg-primary dark:bg-income" : "bg-muted")} />
              ))}
            </div>
            <ol className="hidden space-y-1 md:block">
              {ONBOARDING_STEPS.map((s, i) => {
                const n = i + 1;
                const state = n < step ? "done" : n === step ? "current" : "todo";
                return (
                  <li
                    key={s.title}
                    aria-current={state === "current" ? "step" : undefined}
                    className="flex items-center gap-3 py-1.5 text-sm"
                  >
                    <span
                      className={cn(
                        "tabular grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
                        state === "done" &&
                          "border-primary bg-primary text-primary-foreground dark:border-income dark:bg-income dark:text-background",
                        state === "current" && "border-primary text-primary dark:border-foreground dark:text-foreground",
                        state === "todo" && "text-muted-foreground",
                      )}
                    >
                      {state === "done" ? <Check className="size-3.5" aria-hidden /> : n}
                    </span>
                    <span className={cn(state === "todo" ? "text-muted-foreground" : "font-medium")}>{s.title}</span>
                    <span className="sr-only">{state === "done" ? "(done)" : state === "current" ? "(current step)" : ""}</span>
                  </li>
                );
              })}
            </ol>
          </nav>

          <main className="min-w-0">
            <StepBody data={data} />
          </main>
        </div>
      </div>
    </AppPrefsProvider>
  );
}

function StepHeader({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-heading text-[1.9rem] leading-tight font-semibold tracking-[-0.015em]">{title}</h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}

function Footer({ step, preview, canSkip, hasItems }: { step: number; preview: boolean; canSkip: boolean; hasItems: boolean }) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
      <StepButton step={step - 1} preview={preview} direction="back">
        Back
      </StepButton>
      <StepButton step={step + 1} preview={preview} variant={hasItems ? "default" : canSkip ? "outline" : "default"}>
        {hasItems ? "Continue" : "Skip for now"}
      </StepButton>
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border bg-card p-5 shadow-card md:p-6", className)}>{children}</div>;
}

function ItemList<T extends { id: string }>({
  items,
  kind,
  preview,
  render,
  title,
}: {
  items: T[];
  kind: "account" | "income" | "commitment" | "goal";
  preview: boolean;
  title: string;
  render: (item: T) => { name: string; detail: ReactNode; amount: ReactNode };
}) {
  if (items.length === 0) return null;
  return (
    <Card className="mb-5">
      <h2 className="mb-2 text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">({items.length})</span>
      </h2>
      <ul className="divide-y divide-rule">
        {items.map((item) => {
          const r = render(item);
          return (
            <li key={item.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="text-xs text-muted-foreground">{r.detail}</p>
              </div>
              <div className="text-sm font-semibold">{r.amount}</div>
              <RemoveButton kind={kind} id={item.id} name={r.name} preview={preview} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function StepBody({ data }: { data: OnboardingData }) {
  const { step, preview, prefs } = data;
  const money = (minor: number) => <Money minor={minor} currency={prefs.currency} locale={prefs.locale} trim />;

  switch (step) {
    case 1:
      return (
        <>
          <StepHeader
            title="Let's set up your money picture"
            description="Five short steps. You'll add what you have, what comes in, what regularly goes out, and what you're saving for. You can change any of it later."
          />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: NotebookPen, title: "Your records only", body: "Figures come from what you enter. Nothing is guessed or made up." },
              { icon: Calculator, title: "Shows its working", body: "Every figure opens to show the exact sum behind it." },
              { icon: ShieldCheck, title: "Private", body: "Your data is visible only to your account. No bank logins, ever." },
            ].map(({ icon: Icon, title, body }) => (
              <Card key={title} className="p-4 md:p-5">
                <Icon className="size-5 text-savings" aria-hidden />
                <p className="mt-3 text-sm font-semibold">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
              </Card>
            ))}
          </div>
          <div className="mt-8 flex justify-end border-t pt-6">
            <StepButton step={2} preview={preview}>
              Get started
            </StepButton>
          </div>
        </>
      );
    case 2:
      return (
        <>
          <StepHeader title="About you" description="These settings decide how figures are shown and what counts as “this month”." />
          <Card>
            <ProfileStepForm defaults={data.profile} preview={preview} />
          </Card>
          <div className="mt-6">
            <StepButton step={1} preview={preview} direction="back">
              Back
            </StepButton>
          </div>
        </>
      );
    case 3:
      return (
        <>
          <StepHeader
            title="Your accounts"
            description="Add each bank account, cash wallet, digital wallet and credit card with its balance today. This is the starting point for every balance and your net worth."
          />
          <ItemList
            title="Added"
            kind="account"
            preview={preview}
            items={data.accounts}
            render={(a) => ({
              name: a.name,
              detail: `${ACCOUNT_TYPE_LABELS[a.type]} · balance on ${formatDate(a.openingBalanceDate)}`,
              amount:
                a.nature === "liability" ? (
                  <span className="text-expense">{money(-a.openingBalanceMinor)} owed</span>
                ) : (
                  money(a.openingBalanceMinor)
                ),
            })}
          />
          <Card>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <Landmark className="size-4 text-muted-foreground" aria-hidden />{" "}
              {data.accounts.length ? "Add another account" : "Add an account"}
            </h2>
            <AccountForm />
          </Card>
          <Footer step={3} preview={preview} canSkip={false} hasItems={data.accounts.length > 0} />
        </>
      );
    case 4:
      return (
        <>
          <StepHeader
            title="Your income"
            description="Add your salary and any other regular income with when it arrives. FinSight uses these dates to forecast your month; nothing counts as received until you record it."
          />
          <ItemList
            title="Added"
            kind="income"
            preview={preview}
            items={data.incomeSources}
            render={(s) => ({
              name: s.name,
              detail: `${PAYROLL_FREQUENCY_LABELS[s.frequency]}${s.nextExpectedDate ? ` · next on ${formatDate(s.nextExpectedDate)}` : ""}`,
              amount: money(s.netAmountMinor),
            })}
          />
          <Card>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <Banknote className="size-4 text-muted-foreground" aria-hidden />{" "}
              {data.incomeSources.length ? "Add another income" : "Add income"}
            </h2>
            <IncomeForm accounts={data.accounts.map((a) => ({ id: a.id, name: a.name }))} />
          </Card>
          <Footer step={4} preview={preview} canSkip hasItems={data.incomeSources.length > 0} />
        </>
      );
    case 5:
      return (
        <>
          <StepHeader
            title="Regular commitments"
            description="Rent, bills, family support, subscriptions and loan payments: money that leaves on a schedule. They're planned for before you spend."
          />
          <ItemList
            title="Added"
            kind="commitment"
            preview={preview}
            items={data.rules}
            render={(r) => ({
              name: r.title,
              detail: `${COMMITMENT_KIND_LABELS[r.kind]} · ${RECURRENCE_FREQUENCY_LABELS[r.frequency]} · next on ${formatDate(r.nextDueDate)}`,
              amount: money(r.amountMinor),
            })}
          />
          <Card>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <CalendarClock className="size-4 text-muted-foreground" aria-hidden />{" "}
              {data.rules.length ? "Add another commitment" : "Add a commitment"}
            </h2>
            <CommitmentForm />
          </Card>
          <Footer step={5} preview={preview} canSkip hasItems={data.rules.length > 0} />
        </>
      );
    case 6:
      return (
        <>
          <StepHeader
            title="A savings goal"
            description="What are you saving for? FinSight shows how much to set aside each month to get there. Goals set money aside; they don't add to your net worth."
          />
          <ItemList
            title="Added"
            kind="goal"
            preview={preview}
            items={data.goals}
            render={(g) => ({
              name: g.name,
              detail: g.targetDate ? `By ${formatDate(g.targetDate)}` : "No target date",
              amount: money(g.targetMinor),
            })}
          />
          <Card>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <PiggyBank className="size-4 text-muted-foreground" aria-hidden /> {data.goals.length ? "Add another goal" : "Add a goal"}
            </h2>
            <GoalForm />
          </Card>
          <Footer step={6} preview={preview} canSkip hasItems={data.goals.length > 0} />
        </>
      );
    default:
      return <SummaryStep data={data} />;
  }
}

function SummaryStep({ data }: { data: OnboardingData }) {
  const { overview, prefs, preview } = data;
  const money = (minor: number) => <Money minor={minor} currency={prefs.currency} locale={prefs.locale} trim display />;
  const rows = [
    { label: "Accounts", value: data.accounts.length, step: 3 },
    { label: "Income sources", value: data.incomeSources.length, step: 4 },
    { label: "Commitments", value: data.rules.length, step: 5 },
    { label: "Savings goals", value: data.goals.length, step: 6 },
  ];

  return (
    <>
      <StepHeader
        title="Your starting point"
        description="Here's what FinSight worked out from what you added. Select the calculator on any figure in the overview to see how."
      />
      {overview && overview.counts.accounts > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <Card>
            <p className="text-[13px] text-muted-foreground">Net worth today</p>
            <p className="mt-2 text-[2.2rem] leading-none">{money(overview.netWorth.netWorthMinor)}</p>
            <p className="mt-2 text-xs text-muted-foreground">What you own minus what you owe</p>
          </Card>
          <Card>
            <p className="text-[13px] text-muted-foreground">Projected on {formatDate(overview.monthEnd.date)}</p>
            <p className="mt-2 text-[2.2rem] leading-none">{money(overview.monthEnd.projectedMinor)}</p>
            <p className="mt-2 text-xs text-muted-foreground">Cash now, plus pay still expected, minus commitments due</p>
          </Card>
        </div>
      )}
      <Card>
        <ul className="divide-y divide-rule">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between py-2.5 text-sm">
              <span className="flex items-center gap-2">
                {r.value > 0 ? <Check className="size-4 text-income" aria-hidden /> : <span className="size-4" aria-hidden />}
                {r.label}
              </span>
              <span className="flex items-center gap-3">
                <span className="tabular text-muted-foreground">{r.value > 0 ? r.value : "None yet"}</span>
                <Link
                  href={preview ? `/preview/onboarding?step=${r.step}` : `/onboarding?step=${r.step}`}
                  className="text-xs font-medium underline-offset-4 hover:underline"
                >
                  Edit
                </Link>
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-5 text-sm text-muted-foreground">
        Next, record transactions as they happen to see your income, spending and savings rate. Transactions arrive in the next release.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
        <StepButton step={6} preview={preview} direction="back">
          Back
        </StepButton>
        <FinishButton preview={preview} />
      </div>
    </>
  );
}
