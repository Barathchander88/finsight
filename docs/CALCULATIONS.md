# Calculations

Every figure FinSight shows is computed by the pure functions in `src/lib/finance` and `src/lib/calculations` from the user's records. Nothing is estimated by AI, and nothing is hard-coded. Each dashboard figure carries a **calculation slip** (`CalcSlip`) listing its operands, operators, result and basis, which the calculator button on the figure opens.

## 1. Money

- Amounts are **integers in minor units** (paise). ₹1,23,456.78 is `12345678`.
- Parsing (`parseMoney`) accepts `₹`, `Rs.`, `INR`, commas and spaces; rejects more decimals than the currency has (no silent rounding of `10.005`).
- Sums use plain integer addition guarded by `Number.isSafeInteger`; division and formatting go through `BigInt`.
- Display uses `Intl.NumberFormat` with the user's locale (`en-IN` default: lakh/crore grouping). Negative amounts use a true minus sign (−). Screen readers hear the amount in words ("minus 500 Indian rupees").

## 2. Ratios and rounding

- Percentages are **basis points** (1% = 100 bp), rounded **half to even** from exact integer division.
- `ratio(a, b)` returns `{ available: false, reason }` when `b` is zero, so a percentage is never invented from nothing.
- `percentChange(current, previous)` = (current − previous) ÷ |previous|. When the previous figure is zero the change is "not available", not infinite.
- Money divisions that must not fall short (a monthly saving to reach a goal) round **up** to the paisa (`ceilDivMinor`).

## 3. Dates and periods

- Calendar dates are `IsoDate` strings (`2026-12-11`), with arithmetic in UTC so time zones and daylight saving never shift a day.
- **Today** is resolved in the user's timezone (default `Asia/Kolkata`).
- Adding a month clamps to the month's end (31 Jan + 1 month = 28/29 Feb).
- Periods (`resolvePeriod`): this month; previous month; last 3 / last 6 months (including the current month); this calendar year; financial year (default April–March, labelled "FY 2026–27"); custom range (max 5 years).
- Comparison period: for month-based periods, the same number of whole months immediately before (previous month, previous 3 months, previous calendar or financial year); for a custom range, the same number of days immediately before.

## 4. Income, expenses, savings (`periodTotals`)

Counted: **posted** entries dated inside the period, not soft-deleted.

| Figure         | Formula                                               |
| -------------- | ----------------------------------------------------- |
| Total income   | sum of `income` entries                               |
| Total expenses | sum of `expense` entries − sum of `refund` entries    |
| Net savings    | income − expenses                                     |
| Savings rate   | net savings ÷ income (not available when income is 0) |

Never counted: **transfers** between your own accounts (including paying a credit card from a bank: two transfer legs, not an expense), **adjustments**, **pending** entries. The slip lists how many were left out.

## 5. Account balance (`accountBalance`)

```
balance = opening balance + Σ account_delta of posted entries dated after the opening-balance date (up to "as of")
```

- The opening balance is the balance **at the end of** its date, so entries on that date are already included in it.
- `account_delta` is signed. Asset accounts: money in is positive. Liability (card) accounts: a purchase raises the amount owed (+), a repayment lowers it (−).
- Pending entries are reported separately and not included.

## 6. Net worth (`netWorth`)

```
net worth = total assets − total liabilities
assets      = asset account balances + investment holdings (current value, or cost if not valued)
liabilities = liability account balances + debts not linked to a card account
```

- A debt linked to a credit-card account is the same money as that card's balance: **counted once**.
- A holding without a valuation is counted **at cost** and the slip says so.
- Accounts in a currency other than the main currency are **left out** (named in the slip) until exchange rates exist.
- Savings goals are earmarks on money already in accounts: **never added**.
- "As of" a past date ignores later entries and accounts opened later.

## 7. Month-end projection (Overview "Rest of the month")

```
projected at month end = cash in accounts now + pay still expected − commitments still due   (today → end of month)
```

- _Cash in accounts now_: balances of asset **accounts** (not investments) in the main currency.
- _Pay still expected_: scheduled income dates from today to month end (§9).
- _Commitments still due_: active recurring outflows from today to month end.
- Card balances owed are **not** deducted unless their payment is entered as a commitment (the slip says so).
- It is a forecast: nothing is treated as received or paid until a transaction is posted.

## 8. Savings goals (`goalProgress`)

```
progress           = saved ÷ target
remaining          = max(target − saved, 0)
months left        = calendar months from this month to the target month, inclusive
required per month = remaining ÷ months left, rounded up to the paisa
```

Statuses: reached; on the way; past target date (required = everything remaining); no target date (no monthly figure).

Example: ₹15,000 of ₹50,000 by 28 Dec 2027, on 11 Dec 2026 → 13 months → ₹2,692.31/month (₹35,000 ÷ 13 = 2,692.307… rounded up).

## 9. Schedules (`lib/finance/schedules.ts`)

| Frequency                            | Dates                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| Monthly                              | Same day each month from the next date; short months clamp to their last day. |
| Twice a month                        | Two fixed days (e.g. 10th and 25th); short months clamp.                      |
| Fortnightly / weekly / every 10 days | Fixed day steps from the next date.                                           |
| Custom                               | Every N days, weeks or months.                                                |
| Irregular                            | Not projected; listed as "not projected".                                     |
| Quarterly / annually (commitments)   | 3 or 12 months.                                                               |

Projection starts at the later of the next date and the window start, so a date the user has already moved past is never assumed pending. Misconfigured schedules are skipped and named, never guessed.

## 10. Overview KPIs

| KPI                                       | Value                                                                                                                                     | Comparison                                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Total income, total expenses, net savings | §4 for the selected period                                                                                                                | % change vs the comparison period                                                         |
| Savings rate                              | §4                                                                                                                                        | change in **percentage points**                                                           |
| Net worth                                 | §6 today                                                                                                                                  | % change vs net worth at the end of the comparison period (only if accounts existed then) |
| Remaining budget                          | All-spending budget if there is one, else the sum of category budgets: available (with rollover) − spent, in each budget's current window | —                                                                                         |

Empty states say why ("No transactions recorded yet", "Nothing posted in this period") instead of showing ₹0 as if it were a fact.

## 11. Modules added in Phases 2–5

| Figure               | Function                              | Rule                                                                                                                                                                                                                          |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spending by category | `spendingByCategory`                  | Posted expenses minus refunds, rolled up to the top-level category; uncategorised kept separate                                                                                                                               |
| Budget status        | `budgetStatus`                        | Window from the period type; rollover carries only the previous window's unspent amount; alerts at 50/75/90/100% and the user's threshold; daily allowance = remaining ÷ days left                                            |
| Cash flow            | `cashFlowStatement`                   | Opening cash + inflows − outflows = closing; transfers between own cash accounts shown separately and netted out                                                                                                              |
| Expected pay         | `expectedPayments`                    | From each source's schedule and its income records: expected, awaiting (due, not recorded), delayed, partial                                                                                                                  |
| Portfolio            | `portfolio`                           | Simple return = (value − invested) ÷ invested over **valued** holdings; unvalued holdings counted at cost; valuations over 90 days flagged                                                                                    |
| Debts                | `debtSummary`, `monthlyInterestMinor` | Card-linked debts use the card's ledger balance; monthly obligation = EMI, else minimum due; interest = outstanding × annual rate ÷ 12 (integer maths with BigInt)                                                            |
| Forecast             | `forecast`                            | Starting cash + scheduled income − scheduled commitments − everyday spending (90-day baseline excluding recurring); conservative ×1.2 spending and salary 7 days late; optimistic ×0.9 spending plus irregular income average |
| Emergency fund       | `emergencyCoverage`                   | Liquid cash ÷ average monthly expenses of recent complete months, against 6 months                                                                                                                                            |
| Goal pace            | `views/goals.ts`                      | Net contributions over the last 3 full months ÷ 3; estimated completion = remaining ÷ pace                                                                                                                                    |

## 12. Repeating-payment detection (`lib/insights/recurring-patterns.ts`)

The Recurring page's "Repeating payments we found" panel. Fixed rules over the user's transactions, not AI; the panel says so.

1. **Rows considered:** posted income and expense rows dated today or earlier. Left out: transfers, refunds, adjustments, pending and deleted rows, and rows already tied to a commitment (`source = recurring`) or an income source.
2. **Grouping:** by direction plus a merchant key taken from the title. The key is lowercased; rails (UPI, NEFT, IMPS, NACH, ACH, POS…), reference numbers (any token with a digit), month names and UPI bank handles are dropped, and the first three distinct words are kept. For example, `UPI/NETFLIX COM/412345678901/Pay` → `netflix com`. Same-day rows in a group are added together.
3. **Schedule:** at least 3 dates. Every gap must fit the schedule whose range holds the median gap: weekly 6–8 days, monthly 26–35, quarterly 85–95, yearly 355–375. One gap of two periods (a missed payment) is allowed.
4. **Still running:** the last payment is at most 3 periods old for weekly and monthly patterns (statements are often imported weeks after they end), or 1.5 periods for quarterly and yearly ones.
5. **Amount:** the median. Each payment must be within a tolerance of it:
   - income: ±25%
   - bills: ±30%
   - other named kinds (rent, EMI, insurance, subscription): ±15%
   - unnamed payments: ±5%, so everyday shopping at the same shop isn't mistaken for a commitment

   One payment may fall outside the tolerance when there are five or more.

6. **Kind:** guessed from words in the title.
   - subscription: Netflix, Prime, Spotify, Hotstar, YouTube, gym…
   - bills: electricity, TNEB, BESCOM, Airtel, Jio, broadband…
   - loan: EMI, loan, NACH
   - insurance: LIC, policy, premium
   - rent: rent
   - anything else is "Custom"

   For income: salary (sal, salary, payroll), interest, dividends or rental. Without such a word, the largest regular monthly credit is taken as the salary, unless an active salary source already exists.

7. **Already covered:** a suggestion is hidden when an active commitment or income source has a similar amount (±15%) and either shares a name word or falls within 3 days of the same day of the month.
8. **Next date:** the last payment plus one period, repeated from the last payment until it isn't in the past.
9. **"Very regular" vs "fairly regular":** "very regular" needs at least 4 payments, no missed period, no outlier, and every amount within 2% of the median. Every other suggestion is "fairly regular".

Each suggestion carries a slip showing its last six payments, the median, the gaps and the tolerance used. "Add" sends the same values a person would type into the commitment or income form, and both browser and server validate them with that form's Zod schema. "Dismiss" is remembered in this browser only (`localStorage` key `finsight:dismissed-patterns`, per user).

## 13. Statement import (`lib/statement/`)

Users upload a statement exactly as their bank provides it. The browser reads it and hands a clean CSV to the import wizard. The server then parses and validates that CSV again (`importTransactionsAction`), so nothing below is trusted on its own.

1. **File type** is taken from the first bytes, not the name. `%PDF` is a PDF; a zip or OLE file is Excel (.xlsx/.xls). An `.xls` that is really an HTML table is read by SheetJS. Anything else is read as CSV/TSV, with the delimiter chosen from the busiest of the first 60 lines.
2. **Grid.**
   - **CSV:** raw records (`parseCsvRecords`).
   - **Excel:** the sheet with the most date-like cells. Date cells become ISO dates and number cells plain numbers, whatever the cell format.
   - **PDF:** text positions are grouped into lines. A line's pieces are joined into chunks, the header line sets the column bands, and each chunk goes to the band it overlaps most. Page breaks become blank rows. Scanned PDFs (no text) and wrong passwords are reported in words.
3. **Header row:** the best of the first 80 rows by `headerScore`. It must name a date column, a money column (debit/credit, amount, or a Dr/Cr column) and at least 3 roles in total. Each header is matched by patterns, for example "Withdrawal Amt." becomes debit and "Chq./Ref.No." becomes reference (`columns.ts`). When both are present, the transaction date wins over the value date.
4. **Rows.**
   - **Kept:** a row with a date and a non-zero amount is a transaction.
   - **Skipped:** blank, separator (`*****`) and repeated-header rows.
   - **Wrapped narration:** a row with no date or money right after a transaction is that row's narration continuing.
   - **Footer:** opening, closing and summary lines start a footer.
   - **Opening balance:** taken from an "Opening balance"/"B/F" row.
   - **Amount styles:** separate debit/credit columns; one amount plus a Dr/Cr flag (found by the header or by its values); or one signed amount. Amounts like "1,23,456.00", "500.00 Dr", "(500.00)" and "60,000.00(Cr)" all become integer paise.
5. **Normalised CSV:** `Date` (ISO), `Description`, `Reference`, then `Withdrawal`/`Deposit` (or a signed `Amount`, so the wizard's outflow-sign choice still applies), then `Balance`. Amounts are plain decimals. Unreadable amount cells pass through as written, so the preview shows the error.
6. **Running-balance check** (`balance.ts`): neighbouring rows must satisfy _balance = previous balance ± movement_ within 1 paisa.
   - Oldest-first and newest-first order are both tried, each with the balance as money held or as an amount owed (cards). The reading with the fewest breaks wins.
   - Breaks are listed as warnings on the review step and never corrected.
   - If more than 30 % of pairs break (minimum 3), the column isn't a running balance and the check is reported as not possible.

Limits: CSV up to 2 MB, Excel and PDF up to 10 MB, at most 5,000 transactions, 200 PDF pages.

## 14. Ask FinSight engine (`lib/assistant/`)

Ask FinSight answers plain-language questions with fixed rules over the user's own workspace, on the server, with no network call and no cost. It is never called AI: answers are labelled "Worked out from your records by fixed rules".

1. **Normalise** (`text.ts`): lowercase, ₹ → a word, punctuation dropped except inside numbers ("₹5,000.50" stays whole). Tanglish/Hinglish words map to English: evlo/evvalavu/kitna → "how much", selavu/kharcha → "spent", sambalam → "salary".
2. **Typos**: optimal-string-alignment Damerau-Levenshtein; 1 edit allowed for words of 4–7 letters, 2 for 8+, none below 4. Simple plurals and -ing/-ed are stemmed first.
3. **Names** (`entities.ts`): the vocabulary is the user's categories (children included), active accounts, goals, debts, commitments, income sources and payees (`merchantKey` over the last 18 months, at most 2,000). A partial match must use a distinctive word, never only a question word like "income", "cash" or "total". Everyday words fall back to default categories (swiggy → Ordering food, medicine → Healthcare) only when no name claimed them.
4. **Time** (`time.ts`), in the profile's calendar: today, yesterday, this/last week (Mon–Sun), this/last month, "in October" or "Oct" (the most recent October that has started), "Oct 2026", last N days/weeks (rolling, ending today), last N months (N whole months before this one), this/last year, this/last FY (profile `fiscalYearStartMonth`), "since 1 Nov", "1–15 Nov", "between X and Y". Default: this month. "May" counts as a month only with a year or after in/of/for/since.
5. **Amounts**: ₹/rs, commas, k (×1,000), lakh/L (×1,00,000), crore (×1,00,00,000), with over/under; percents and "half/a third/a quarter/a fifth" as basis points.
6. **Intent scoring**: each intent has weighted patterns; names add weight (a goal → "when will I reach", a debt → payoff, a category or payee → spending, a named past period → spending). The highest score wins; ties go to the earlier rule. A question starting "and / what about / same for" is a follow-up and inherits the previous answer's intent, names and period (sent back by the browser, validated with Zod, ignored if invalid).
7. **Answers** reuse the calculators, so figures match the other pages:

| Intent                                                                       | How it is worked out                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spending / income                                                            | `spendingEffect` / posted income over the period, category with its children (`descendantsOf`) or payee; compared with the previous period of the same shape (previous month; the same number of whole months; else the same number of days). |
| Savings rate                                                                 | `periodTotals`: (income − spending) ÷ income.                                                                                                                                                                                                 |
| Compare                                                                      | Two named periods, or this month against last.                                                                                                                                                                                                |
| Trend                                                                        | The last 6 whole months (or N from "last N months", 2–12); the later half's average against the earlier half's; under 5 % either way is "about flat".                                                                                         |
| Top                                                                          | `spendingByCategory`, or payees grouped by `merchantKey` when shops/payees are asked about or a category is named.                                                                                                                            |
| Unusual                                                                      | A category is flagged at ≥ 1.5× its median over the 3 whole months before the period and ≥ ₹500 above it; a single payment at ≥ 2× that payee's median of 3+ payments in the 6 months before and ≥ ₹1,000 above it.                           |
| Find                                                                         | Up to 10 newest matching entries (default the last 3 months), with count, total and over/under filters.                                                                                                                                       |
| Subscriptions                                                                | Active subscription commitments plus detected monthly patterns, as monthly equivalents (`monthlyEquivalentMinor`).                                                                                                                            |
| Goal: when                                                                   | `goalCard` pace, or the amount in the question: months = ⌈remaining ÷ monthly⌉.                                                                                                                                                               |
| Debt payoff                                                                  | Month by month: interest = `monthlyInterestMinor(balance, rate)`, added before the payment; if a payment is ≤ that month's interest the answer says it would never be cleared and how much the interest is. Up to 600 months.                 |
| What-if                                                                      | Average of the last 3 whole months for the category; cut by % or amount; savings rate before and after.                                                                                                                                       |
| Budgets, bills, pay, cash, 30-day outlook, goals, debts, investments, afford | The computed answers in `lib/ai/computed.ts`, unchanged.                                                                                                                                                                                      |

Every answer carries a slip ("How this was worked out"), and where it helps a table, a small chart and an "Open in Transactions" link using the Transactions page's query parameters. A question that isn't understood gets what was caught plus three suggestions built from the user's own categories, goals and debts; numbers are never invented.

## 15. Decision tools (`lib/intelligence/`)

Four tools ported from LifeOps (`~/neurobit/barath/LifeOs`): safe to spend, money health, "Can I afford it?" and the monthly review. They were rebuilt here on FinSight's own calculators, with integer paise, basis points and slips. LifeOps' rupee floats and its separate forecaster were not carried over. Every page says "Computed from your records by fixed rules." It is never called AI.

### Shared inputs (`shared.ts`)

- **Plan inputs** (`planSetup`) = `forecastSetup` (§11 Forecast) plus each debt's next payment as a monthly outflow. A debt payment is added only when the debt has a next due date and an obligation (EMI, else minimum due) above zero. The amount is the smaller of the obligation and what is still owed. It is skipped if an active loan-payment commitment already has the same amount, so it is never counted twice.
- **Next pay** = the first income event in `cashPlan` over the next 92 days.
- **Safety buffer** = one usual month of spending: `emergencyFor().monthlyEssentialMinor`, the average of the last ≤ 6 complete months with spending. It is capped at half of today's cash. With no complete month of spending the buffer is ₹0, and the slip says why. There is no user override yet.

### Safe to spend (`safe-to-spend.ts`, Overview hero)

```
safe to spend = cash − bills due before next pay − this month's goal top-ups − safety buffer
```

| Line         | Rule                                                                                                                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cash         | Bank, cash and wallet accounts in the base currency (`forecastSetup.startingCashMinor`)                                                                                                                                                            |
| Window       | Today → the day before the next pay (today if pay is today). With no pay in 92 days: → the end of this month                                                                                                                                       |
| Bills        | Commitments and debt payments due in the window (`cashPlan` over the plan inputs)                                                                                                                                                                  |
| Goal top-ups | Each active, in-progress goal with a deadline: planned = ⌈(remaining + put in this month) ÷ months left⌉; top-up = planned − already put in this month, at least 0. Overdue goals and goals with no deadline are named in the slip but not counted |
| Per day      | ⌊safe ÷ days in the window⌋, shown only when the figure isn't negative                                                                                                                                                                             |

A negative result is never shown bare. It reads "Over by ₹X" with a warning icon. The caption names the window: "until salary on 1 Jan", "until <source> pay on <date>", or "until 31 Dec, the end of the month". Next pay itself, pending entries and irregular income are not counted, and the slip says so.

### Money health score (`health-score.ts`, `/health`, Overview)

Score = points earned ÷ points possible × 100, rounded. A factor without enough history shows "Not enough history yet" and leaves the denominator. It is never guessed. With fewer than 40 points possible there is no score. Bands: **80+ Strong · 60–79 Steady · 40–59 Stretched · below 40 At risk**. Each factor's points scale in a straight line between "none" and "full" and are rounded to whole points.

| Factor          | Weight | Measures                                                                     | Full points | No points | Not enough history when                                                            |
| --------------- | -----: | ---------------------------------------------------------------------------- | ----------- | --------- | ---------------------------------------------------------------------------------- |
| Savings rate    |     25 | (income − spending) ÷ income over the last 3 complete months with records    | ≥ 20%       | ≤ 0%      | fewer than 2 such months, or no income                                             |
| Emergency cover |     25 | liquid cash ÷ usual month (`emergencyFor`)                                   | ≥ 6 months  | 0         | no accounts, or fewer than 2 complete months of spending                           |
| Debt load       |     15 | monthly debt payments (EMI, else minimum due) ÷ average monthly income       | ≤ 10%       | ≥ 40%     | a debt is missing its EMI/minimum due, or no income (no debts owing = full points) |
| Budgets kept    |     15 | share of budgets running last month that ended it within their limit         | all kept    | none kept | no budgets, no records last month, or no budget running then                       |
| Bills covered   |     10 | cash ÷ commitments + debt payments due in the next 30 days                   | ≥ 2×        | 0×        | no accounts or no active commitments (nothing due = full points)                   |
| Spending trend  |     10 | last month's spending vs the average of the 3 months before it with spending | ≤ 0% change | ≥ +30%    | fewer than 2 earlier months with spending                                          |

Each factor shows points earned/possible, its figure, a one-line reason, one action (for example "Keep about ₹X more each month to reach 20%", "Put ₹X a month aside for 12 months to reach 6 months", or the category that rose most), and its own slip. The Overview shows the 2–3 factors with the most points still to gain.

### Can I afford it? (`affordability.ts`, `/afford`)

Inputs are validated with one Zod schema in the browser and on the server (`affordFormSchema`):

- **Amount:** `parseMoney`, more than zero, up to ₹100 crore.
- **Date:** empty means today; it must be within the next 60 days.
- **What for:** optional, up to 60 characters.
- **Category:** optional, one of the user's.

There is no account input, because the forecast is not per account.

1. **Start** = plan-input cash − this month's goal top-ups. This keeps it in step with safe to spend.
2. **Run** `runForecast` from today to the chosen date + 30 days, once without the purchase and once with it as a one-off on the date. Lowest balance = the lowest expected balance from the date onward.
3. **Room above the buffer** = lowest balance − safety buffer, before and after.
4. **Verdict:**
   - **Yes** if the room after is ≥ 0.
   - **Wait until <date>** if a later pay day (within 61 days of the chosen date) passes the same test. Only pay days are tried, because those are the days cash goes up.
   - **Not now** otherwise.
5. **Most that fits** on the date = max(lowest balance before − buffer, 0).
6. **Follow-ups** for "Not now":
   - With a positive average net over the last 3 complete months: "Save ₹X a month for N months", where N = ⌈shortfall ÷ that average⌉. Beyond 36 months it says it would take more than 3 years.
   - With no such average: the shortfall spread over 12 months, and why.
7. **Budget impact:** when a category is chosen, each budget covering it shows what would be left after the purchase.

The scheduled pay and bills in the window, and the assumptions, are listed with the result.

### Monthly review (`monthly-review.ts`, `/review`)

Any of the last 12 complete months; the default is last month (`?month=YYYY-MM`). Totals come from `periodTotals` for the month and the month before it. Bullets sit in three sections, and each carries a figure, a link and a slip:

| Section | Bullet (when it shows)                                                                                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wins    | Kept money (income above spending) · kept more than the month before · income up · the biggest category fall (≥ 20% and ≥ ₹500) · budgets kept ("all N" or "N of M") · money put into goals                                                                                                 |
| Watch   | Spent more than came in · kept less than the month before · income down ≥ 10% · the biggest category rise (≥ 20% and ≥ ₹500) · up to 3 budgets over their limit · money taken out of a goal · a confirmed bill paid ≥ 10% and ≥ ₹100 above its expected amount                              |
| Next    | Keep spending under income (after a month that overspent) · bring the riser back to its earlier level · plan each over-budget at its limit, or raise the limit. **Only for the month just gone:** bills still due this month (plan inputs, today → month end) and this month's goal top-ups |

Missing data is said plainly. An empty month shows "No records for <month>". With no records the month before, the note reads "Nothing is recorded for <month>, so there is no month-on-month comparison" and the comparison bullets are left out. Nothing is filled in.

## Verified by

`tests/unit/` (money, ratio, dates, periods, schedules, calculations, overview, validation) and `tests/integration/seed.test.ts`. The PRD §32 sample data gives: income ₹33,000, expenses ₹16,200, net savings ₹16,800, savings rate 50.9%, net worth ₹60,300, and on 11 Dec 2026 a projected month end of ₹52,601.

The decision tools (§15) are covered by `tests/unit/intelligence-*.test.ts`. On 11 Dec 2026 the demo workspace gives:

- **Safe to spend:** ₹24,102.35 until salary on 1 Jan. That is ₹53,800 cash − ₹1,199 bills − ₹8,025.65 goal top-ups − ₹20,473 buffer.
- **Money health:** 86, Strong.
- **Can I afford it?** ₹25,000 → "Wait until 1 Feb"; ₹5,000 → "Yes".
