<!-- Source PRD as supplied for the project, kept verbatim. Deviations are recorded in docs/IMPLEMENTATION_STATUS.md. -->

# FINSIGHT — PERSONAL FINANCE ANALYST
## Complete Product Requirements Document (PRD)

**Document Version:** 1.0  
**Product Type:** Personal Finance Management & Intelligence SaaS  
**Working Product Name:** FinSight  
**Target Market:** India initially, expandable globally  
**Default Currency:** INR (₹)  
**Default Timezone:** Asia/Kolkata  
**Platform:** Responsive Web Application  
**Primary Users:** Salaried professionals, freelancers, independent workers and individuals managing personal finances.  
**Development Approach:** Incremental, test-driven, production-oriented implementation.

---

# 1. EXECUTIVE SUMMARY

## 1.1 Product Overview

FinSight is an intelligent personal finance management platform that helps individuals understand, manage, analyse and improve their financial situation.

The platform brings income, salary, expenses, savings, investments, recurring commitments, debts and financial goals into one unified dashboard.

Unlike traditional expense trackers, FinSight should go beyond recording financial transactions.

It should understand financial behaviour, analyse cash flow, calculate financial indicators, identify spending patterns and provide personalised insights based on actual recorded financial data.

Users should be able to answer questions such as:

- How much money do I actually earn every month?
- How much money do I spend?
- How much can I save after all my commitments?
- Where is my money going?
- How much money will remain before my next salary?
- Can I afford a new purchase?
- How much am I saving compared with last month?
- How much debt do I currently have?
- How much are my investments worth?
- When will I reach my financial goals?
- What happens if my salary or expenses change?

FinSight should turn financial data into understandable, actionable information.

## 1.2 Product Vision

Build a personal financial intelligence system that helps people make better money decisions through accurate calculations, clear visualisations, financial forecasting and responsible AI assistance.

## 1.3 Core Product Philosophy

1. Numbers must be accurate.
2. Every calculation must be explainable.
3. Users must control their financial data.
4. Financial insights must be based on actual records.
5. AI must never invent financial facts.
6. The platform must remain useful without AI.
7. Every financial transaction must be traceable.
8. The application must prioritise privacy and security.

---

# 2. PRODUCT OBJECTIVES

## 2.1 Primary Objectives

- Provide a centralised view of personal finances.
- Track multiple income sources and salary schedules.
- Manage everyday expenses.
- Create and maintain realistic budgets.
- Track savings and financial goals.
- Monitor investments and debt.
- Calculate monthly and yearly financial performance.
- Forecast upcoming income and expenses.
- Identify unnecessary spending and financial risks.
- Provide a conversational AI financial analyst.
- Generate downloadable financial reports.

## 2.2 Secondary Objectives

- Support multiple income sources.
- Support irregular salary schedules.
- Import transactions using CSV files.
- Support freelancers with inconsistent income.
- Provide month-on-month comparisons.
- Support annual financial planning.
- Allow users to export and delete their data.
- Prepare the architecture for future financial integrations.

## 2.3 Non-Goals for Version 1

Do not implement the following in the initial release:

- Direct bank account access.
- Automatic UPI access.
- Bank credential collection or screen scraping.
- Automatic stock trading.
- Investment purchasing or selling.
- Tax filing.
- Loan disbursement.
- Credit scoring.
- Insurance purchasing.
- Cryptocurrency trading.
- Automated investment recommendations.

Bank integrations may be introduced in future versions through appropriate regulated providers and explicit user consent.

---

# 3. TARGET USERS

## Persona A — Salaried Professional

Needs:
- Track monthly salary.
- Handle different payroll schedules.
- Manage rent, bills and family commitments.
- Monitor savings.
- Plan purchases.

## Persona B — Freelancer

Needs:
- Track multiple clients.
- Handle irregular income.
- Track pending payments.
- Calculate monthly earnings.
- Forecast inconsistent cash flow.

## Persona C — Investor

Needs:
- Track investments.
- Monitor invested capital.
- Calculate portfolio value.
- Track gains and losses.
- Understand total net worth.

## Persona D — Budget-Conscious Individual

Needs:
- Set spending limits.
- Track daily transactions.
- Find unnecessary spending.
- Set savings targets.
- Reduce debt.

---

# 4. PRODUCT MODULES

The application must contain the following primary modules.

| Module | Purpose | Priority |
|---|---|---|
| Overview Dashboard | Complete financial summary | P0 |
| Income Management | Salary and other income | P0 |
| Expense Management | Transactions and categorisation | P0 |
| Account Management | Bank, cash and card balances | P0 |
| Budget Management | Monthly spending limits | P0 |
| Recurring Commitments | Bills and subscriptions | P0 |
| Savings Goals | Financial target tracking | P0 |
| Financial Reports | Monthly and annual analysis | P0 |
| AI Financial Analyst | Financial explanations and insights | P1 |
| Investment Tracker | Portfolio monitoring | P1 |
| Debt Management | Loans and credit card liabilities | P1 |
| CSV Import/Export | Transaction data management | P1 |
| Financial Forecasting | Future cash flow projections | P1 |
| Advanced Analytics | Spending behaviour and trends | P2 |
| Notifications | Upcoming financial obligations | P2 |

P0 means essential for the first usable release. P1 and P2 should follow after the core system is reliable.

---

# 5. UI/UX DESIGN REQUIREMENTS

## 5.1 Overall Design Direction

Build a premium fintech SaaS interface.

The design should feel like a modern financial intelligence platform, not a basic expense-tracking application.

Visual direction:

- Clean and spacious interface.
- Professional typography.
- Premium dashboard aesthetics.
- Subtle shadows and borders.
- Consistent spacing.
- Beautiful charts.
- Responsive layouts.
- High contrast for important numbers.
- Clear visual distinction between income, expenses, savings and debt.
- Support both light and dark modes.

Suggested colours:

| Purpose | Colour |
|---|---|
| Primary | Deep Navy |
| Secondary | Slate |
| Income | Emerald |
| Expense | Coral / Red |
| Savings | Teal |
| Investments | Blue |
| Warning | Amber |
| Background | Off-white / Dark Navy |
| Cards | White / Dark Surface |

Use green and red consistently, but do not rely on colour alone to communicate meaning.

## 5.2 Application Layout

### Desktop Layout

Sidebar navigation:

1. Overview
2. Transactions
3. Income
4. Expenses
5. Budgets
6. Accounts
7. Savings Goals
8. Investments
9. Debts
10. Reports
11. AI Analyst
12. Settings

Top navigation:

- Current reporting period selector.
- Global search.
- Quick Add Transaction.
- Notifications.
- Profile menu.

Main content area:

- Page title.
- Contextual actions.
- Analytics cards.
- Interactive charts.
- Transaction tables.
- Filters and controls.

### Mobile Layout

- Collapsible or bottom navigation.
- Single-column cards.
- Responsive tables.
- Bottom-sheet transaction forms.
- Compact charts.
- Floating Add Transaction button.
- Touch-friendly controls.

All desktop functionality must remain usable on mobile.

---

# 6. MODULE 1 — OVERVIEW DASHBOARD

## 6.1 Purpose

Provide a complete financial snapshot immediately after login.

## 6.2 Dashboard KPI Cards

Display:

1. Total Income
2. Total Expenses
3. Net Savings
4. Savings Rate
5. Total Net Worth
6. Remaining Budget

Each card must show:

- Current amount.
- Comparison with previous period.
- Percentage change.
- Appropriate indicator.
- Hover information explaining how the value is calculated.

## 6.3 Dashboard Charts

### Chart A — Income vs Expenses

Interactive line or bar chart.

Features:
- Monthly income.
- Monthly expenses.
- Net savings.
- Previous month comparison.
- Selectable date range.

### Chart B — Expense Breakdown

Donut chart.

Categories:
- Rent.
- Food.
- Transportation.
- Shopping.
- Entertainment.
- Bills.
- Healthcare.
- Education.
- Family Support.
- Other.

Allow users to click a category to open the corresponding filtered transactions.

### Chart C — Cash Flow

Show:
- Opening balance.
- Total money received.
- Total money spent.
- Transfers.
- Closing balance.

### Chart D — Savings Growth

Show how savings change over time.

### Dashboard Widgets

- Upcoming bills.
- Next expected salary.
- Active savings goals.
- Budget alerts.
- Recent transactions.
- Investment overview.
- AI financial insights.
- Outstanding debt summary.

## 6.4 Dashboard Interactions

When the user selects a date period, every relevant KPI and chart should update.

Filters:
- This month.
- Previous month.
- Last 3 months.
- Last 6 months.
- This year.
- Financial year.
- Custom date range.

Default: Current calendar month.

---

# 7. MODULE 2 — INCOME MANAGEMENT

## 7.1 Purpose

Track salary, freelance income, business income, interest and other incoming money.

## 7.2 Income Types

- Salary.
- Freelance.
- Business.
- Rental income.
- Interest.
- Dividends.
- Gifts.
- Reimbursements.
- Other income.

## 7.3 Add Income Form

Fields:

- Income title.
- Income source.
- Income type.
- Gross amount (optional).
- Deduction amount (optional).
- Net received amount.
- Received date.
- Account.
- Description.
- Recurrence.
- Status.

Status:
- Expected.
- Received.
- Partially received.
- Delayed.
- Cancelled.

## 7.4 Salary Management

Allow the user to create multiple income sources.

Salary configuration fields:

- Employer or source name.
- Salary amount.
- Gross or take-home basis.
- Payroll frequency.
- Next expected payment date.
- Expected deductions.
- Default receiving account.

Supported payroll frequencies:

- Weekly.
- Fortnightly (every 14 days).
- Twice monthly.
- Monthly.
- Every 10 days.
- Custom interval.
- Irregular.

For twice-monthly schedules, allow two configurable pay dates.

For custom schedules, allow configurable payment intervals and next expected date.

## 7.5 Salary Features

- Monthly salary history.
- Salary received vs expected.
- Delayed salary tracking.
- Salary deductions.
- Multiple income source management.
- Historical income comparison.
- Expected income forecast.

Do not assume every month has the same number of working days or payments.

Calculate expected income using the actual configured schedule.

## 7.6 Income Analytics

Display:
- Total monthly income.
- Average monthly income.
- Income by source.
- Income growth.
- Income consistency.
- Expected upcoming income.

---

# 8. MODULE 3 — EXPENSE AND TRANSACTION MANAGEMENT

## 8.1 Purpose

Allow users to record and manage every financial transaction.

## 8.2 Transaction Types

- Income.
- Expense.
- Transfer.
- Refund.
- Adjustment.

Investment contributions and debt repayments should be represented correctly so they are not incorrectly counted as ordinary spending.

## 8.3 Add Transaction Form

Fields:

- Transaction title.
- Amount.
- Transaction type.
- Category.
- Account.
- Transaction date.
- Payment method.
- Notes.
- Optional tags.
- Optional recurring configuration.

Actions:
- Save.
- Save and add another.
- Cancel.

## 8.4 Expense Categories

Default categories:

**Housing**
- Rent.
- Maintenance.
- Utilities.

**Food**
- Groceries.
- Restaurant.
- Ordering food.

**Transportation**
- Fuel.
- Public transportation.
- Cab.
- Vehicle maintenance.

**Lifestyle**
- Shopping.
- Entertainment.
- Subscriptions.

**Family**
- Parents.
- Relatives.
- Household support.

**Financial**
- Loan interest.
- Bank charges.
- Insurance.

**Personal**
- Healthcare.
- Education.
- Fitness.

Users must be able to create custom categories and subcategories.

## 8.5 Transaction Table

Columns:

- Date.
- Description.
- Category.
- Account.
- Type.
- Amount.
- Status.
- Actions.

Features:

- Search.
- Sorting.
- Date filters.
- Category filters.
- Account filters.
- Bulk selection.
- Edit.
- Delete.
- Export.

## 8.6 Transaction Rules

- Every transaction must have a unique ID.
- Store a transaction date separately from its creation timestamp.
- Transfers between a user's own accounts must not count as income or expenses.
- Refunds must reduce the relevant expense category total.
- Duplicate imported transactions must be detected.
- Deleted records must not affect reports.
- Transaction changes must recalculate affected metrics.
- Support negative account balance where applicable.
- Pending transactions must be distinguishable from posted transactions.

### Critical Accounting Rule

Never double-count money.

Example:

A user spends ₹1,000 using a credit card.

The purchase counts as an expense.

When the user later pays ₹1,000 from their bank account to the credit card:

That payment is a transfer, not another expense.

---

# 9. MODULE 4 — ACCOUNT MANAGEMENT

## 9.1 Purpose

Track balances across financial accounts.

## 9.2 Supported Accounts

- Savings account.
- Current account.
- Cash wallet.
- Digital wallet.
- Credit card.
- Other manual accounts.

## 9.3 Account Creation

Fields:

- Account name.
- Account type.
- Institution name (optional).
- Opening balance.
- Opening balance date.
- Currency.
- Notes.

## 9.4 Account Dashboard

Display:

- Current balance.
- Opening balance.
- Total credits.
- Total debits.
- Recent transactions.
- Account status.

## 9.5 Account Balance Formula

Current balance:

Opening balance + sum of signed account ledger entries after the opening balance date.

Credit card purchases increase outstanding liability.

Credit card payments reduce outstanding liability and bank balance through paired transfer entries.

Account adjustments must be auditable.

---

# 10. MODULE 5 — BUDGET MANAGEMENT

## 10.1 Purpose

Enable users to allocate spending limits and monitor budget utilisation.

## 10.2 Budget Creation

Fields:

- Budget name.
- Category.
- Budget amount.
- Period.
- Start date.
- End date.
- Optional rollover.
- Alert threshold.

## 10.3 Budget Periods

- Weekly.
- Monthly.
- Quarterly.
- Yearly.
- Custom.

## 10.4 Budget Dashboard

Display:

- Total allocated budget.
- Total spent.
- Remaining amount.
- Utilisation percentage.
- Categories exceeding limits.

## 10.5 Budget Logic

Budget utilisation:

(Eligible category expenses / Budget amount) × 100

Budget remaining:

Budget amount - Eligible category expenses.

Alert conditions:

- 50% usage: optional informational message.
- 75% usage: warning.
- 90% usage: high-priority warning.
- 100% usage: budget reached.
- Above 100%: overspending.

Allow users to customise these thresholds.

## 10.6 Budget Rollover

If rollover is enabled:

Unused eligible budget from one period is added to the next period according to the configured budget rule.

Do not apply rollover automatically to all budgets.

---

# 11. MODULE 6 — RECURRING COMMITMENTS

## 11.1 Purpose

Track predictable financial obligations and scheduled income.

## 11.2 Supported Recurrences

- Daily.
- Weekly.
- Monthly.
- Quarterly.
- Annually.
- Custom interval.

## 11.3 Examples

- Monthly rent.
- Electricity.
- Internet.
- Mobile bills.
- Subscriptions.
- Insurance.
- Loan payments.
- Family support.
- Salary payments.

## 11.4 Features

- Create recurring schedules.
- Configure next due date.
- Record expected amount.
- Track due and paid status.
- Notify before due dates.
- Display upcoming obligations.
- Pause or cancel recurrence.

Important: A recurring schedule must not automatically create a confirmed paid transaction.

Generate a scheduled occurrence or reminder first. Only create a posted transaction when payment is confirmed or explicitly authorised by the user.

---

# 12. MODULE 7 — SAVINGS GOALS

## 12.1 Purpose

Help users define and track financial targets.

## 12.2 Goal Types

- Emergency fund.
- Travel.
- Electronics.
- Education.
- Vehicle.
- House.
- Wedding.
- Debt repayment.
- Custom.

## 12.3 Goal Creation

Fields:

- Goal name.
- Goal category.
- Target amount.
- Current amount.
- Target date.
- Priority.
- Description.

## 12.4 Goal Dashboard

Display:

- Target value.
- Current saved amount.
- Remaining amount.
- Progress percentage.
- Suggested monthly contribution.
- Estimated completion date.

## 12.5 Goal Formulas

Progress:

(Current saved amount / Target amount) × 100

Remaining:

Target amount - Current saved amount

Required monthly contribution:

Remaining amount / Number of remaining contribution months.

Handle already-achieved goals, overdue targets and zero remaining periods correctly.

Goal contributions must be recorded separately from ordinary expenses.

Moving money into a savings goal must not automatically reduce total net worth.

---

# 13. MODULE 8 — INVESTMENT TRACKER

## 13.1 Purpose

Give users an overview of their investments and portfolio performance.

## 13.2 Supported Investment Types

- Mutual funds.
- Stocks.
- ETFs.
- Fixed deposits.
- Gold.
- Bonds.
- Cryptocurrency.
- Other assets.

## 13.3 Investment Creation

Fields:

- Investment name.
- Asset category.
- Institution or platform.
- Investment date.
- Amount invested.
- Units or quantity (optional).
- Current value.
- Valuation date.
- Notes.

## 13.4 Investment Dashboard

Display:

- Total invested.
- Current portfolio value.
- Unrealised gain/loss.
- Return percentage.
- Asset allocation.
- Holding-wise performance.

## 13.5 Calculation Rules

Absolute gain/loss:

Current value - Invested capital

Percentage return:

((Current value - Invested capital) / Invested capital) × 100

This basic return must be clearly labelled as a simple return, not an annualised or money-weighted return.

## 13.6 Important Limitations

Version 1 uses user-entered investment valuations.

Do not display fictional live market prices.

Future versions may introduce verified market data providers, transaction-level investment tracking, dividends, realised gains and XIRR.

The platform must not provide personalised buy, sell or hold recommendations.

---

# 14. MODULE 9 — DEBT MANAGEMENT

## 14.1 Purpose

Track money owed and repayment commitments.

## 14.2 Supported Debts

- Personal loans.
- Education loans.
- Home loans.
- Vehicle loans.
- Credit card balances.
- Informal loans.
- Other liabilities.

## 14.3 Debt Creation

Fields:

- Debt name.
- Lender.
- Original principal.
- Outstanding balance.
- Interest rate (optional).
- Monthly payment.
- Minimum due (optional).
- Due date.
- Start date.
- Expected closure date.

## 14.4 Debt Dashboard

Display:

- Total outstanding debt.
- Monthly payment obligation.
- Interest obligations, when entered.
- Debt by category.
- Repayment progress.
- Upcoming payments.

## 14.5 Debt Calculations

Outstanding principal:

Previous outstanding principal - Principal repaid.

Interest expense:

Interest charged during the period.

Total net worth must deduct outstanding liabilities.

For loans with an unknown amortisation schedule, do not invent an exact payoff date.

---

# 15. MODULE 10 — FINANCIAL REPORTS

## 15.1 Purpose

Create useful reports from recorded financial information.

## 15.2 Report Types

1. Monthly financial statement.
2. Annual financial statement.
3. Income report.
4. Expense report.
5. Savings report.
6. Budget performance report.
7. Investment report.
8. Debt report.
9. Net worth report.
10. Cash-flow report.

## 15.3 Comparison Features

Allow comparison across:

- Current month vs previous month.
- Current quarter vs previous quarter.
- Current year vs previous year.
- Current financial year vs previous financial year.

For India, financial year follows April 1 to March 31.

## 15.4 Report Exports

Support:

- CSV.
- PDF.

Reports should contain:

- Reporting period.
- Summary.
- Financial metrics.
- Charts.
- Detailed tables.
- Calculation notes.
- Generation timestamp.

---

# 16. MODULE 11 — AI FINANCIAL ANALYST

## 16.1 Purpose

Provide an intelligent conversational interface for understanding the user's recorded financial data.

The AI assistant should act as a financial data analyst, not a transaction executor or investment adviser.

## 16.2 Interface

Dedicated page named "AI Analyst".

Include:

- Chat interface.
- Suggested questions.
- Financial context panel.
- Conversation history.
- Clear conversation.
- Export report.
- Source data references.

## 16.3 Suggested Questions

- Analyse my spending this month.
- How much did I save?
- Compare this month with last month.
- Which expense category increased the most?
- How much money can I safely allocate to a savings goal based on my recorded commitments?
- What are my upcoming financial obligations?
- How much do I spend on food each month?
- What is my current net worth?
- How much debt do I have?
- Forecast my next 30 days of cash flow.
- What happens if my monthly expenses increase by ₹3,000?
- How much do I need to save each month to achieve my goal?

## 16.4 AI Processing Architecture

The AI must never independently invent or calculate authoritative account balances.

Processing:

1. Receive user question.
2. Identify required financial metrics.
3. Retrieve relevant user data securely.
4. Call deterministic calculation services.
5. Generate a minimal financial context object.
6. Pass context to the selected LLM provider.
7. Generate a natural-language explanation.
8. Validate the output.
9. Display relevant reporting period and supporting figures.
10. Save conversation history only according to user privacy settings.

## 16.5 AI Guardrails

- Never fabricate missing transaction records.
- Never invent salary amounts.
- Never assume an expected income has been received.
- Never treat transfers as spending.
- Never claim investment returns are live without verified market data.
- Never recommend specific securities or investment trades.
- Identify assumptions.
- Mention missing data.
- Explain calculation methods.
- Clearly distinguish historical facts from forecasts.
- Allow users to disable AI analysis.

## 16.6 AI Insight Examples

Example:

"You spent ₹4,800 on food this month, compared with ₹3,600 last month. This represents a 33.3% increase. The increase is primarily associated with restaurant spending."

Example:

"Based on your upcoming recurring commitments, your projected cash balance at the end of the month is ₹12,500, assuming all expected income and scheduled payments occur on time."

The above values are illustrative.

## 16.7 AI Provider

Use a server-side LLM provider adapter.

Initial provider may be Anthropic Claude.

Allow future integration with OpenAI or other providers.

Use structured output validation and a defined response schema.

Financial data must never be sent to an external AI provider without appropriate disclosure and user consent.

Prefer aggregated figures over raw transaction descriptions.

---

# 17. MODULE 12 — CSV IMPORT AND EXPORT

## 17.1 Purpose

Allow users to import financial transaction data without connecting bank accounts.

## 17.2 Supported Format — Version 1

CSV files.

## 17.3 Import Workflow

Step 1: Upload CSV.

Step 2: Preview file contents.

Step 3: Detect columns.

Step 4: Allow field mapping:

- Date.
- Description.
- Debit.
- Credit.
- Amount.
- Category.
- Account.

Step 5: Validate rows.

Step 6: Show duplicates.

Step 7: Allow user to select accepted rows.

Step 8: Confirm import.

Step 9: Display successful and rejected row counts.

## 17.4 Import Safety

- Never import transactions without user confirmation.
- Detect duplicates using a combination of account, date, amount, description and source reference.
- Show validation errors.
- Prevent accidental re-import.
- Support preview and cancellation.
- Maintain import history.
- Allow imported transactions to be deleted or corrected.

CSV import must be atomic per confirmed batch where practical, with clear recovery for partially processed imports.

## 17.5 Export

Users can download:

- All transactions.
- Selected date ranges.
- Monthly reports.
- Expense breakdown.
- Income history.
- Investment summary.

---

# 18. FINANCIAL CALCULATION ENGINE

This is the most important technical component.

Create a dedicated calculation engine independent of the UI and AI layer.

All authoritative financial calculations must run through tested business logic.

## 18.1 Base Metrics

Total Income:

Sum of eligible posted income during the reporting period.

Total Expenses:

Sum of eligible posted expenses minus applicable refunds during the reporting period.

Net Savings:

Total Income - Total Expenses.

Savings Rate:

(Net Savings / Total Income) × 100.

If total income is zero, return a defined unavailable or zero state, not NaN or Infinity.

Budget Utilisation:

(Eligible budget spending / Budget allocation) × 100.

Net Worth:

Total Assets - Total Liabilities.

Investment Gain/Loss:

Current portfolio value - Invested capital.

## 18.2 Cash Flow

Closing Cash Balance:

Opening Cash Balance + Cash Inflows - Cash Outflows.

Transfers between the user's accounts must not be counted as new income or expenses.

## 18.3 Emergency Fund Coverage

Emergency Fund Coverage (months):

Eligible Liquid Assets / Average Monthly Essential Expenses.

Show this only when the underlying information is sufficient.

## 18.4 Savings Projections

Calculate:

- Required monthly contribution.
- Estimated completion date.
- Goal shortfall.
- Scenario-based savings progress.

Clearly distinguish deterministic calculations from forecasts.

## 18.5 Financial Forecasting

Provide:

- 7-day forecast.
- 30-day forecast.
- 90-day forecast.

Inputs:

- Current account balances.
- Configured upcoming recurring payments.
- Expected income.
- Confirmed scheduled bills.
- User-entered planned expenses.

Scenarios:

- Expected.
- Conservative.
- Optimistic.

Forecast assumptions must always be visible.

## 18.6 Precision

Use integer currency minor units or appropriate fixed-precision decimal arithmetic.

Do not use JavaScript floating-point arithmetic for authoritative money calculations.

All dates and reporting periods must use consistent timezone rules.

Transaction dates should be represented as date-only values so they do not shift unexpectedly across timezones.

---

# 19. DATA MODEL AND DATABASE ARCHITECTURE

Use PostgreSQL through Supabase.

Every private record must be associated with its owner.

Use UUID primary keys.

Use foreign keys, indexes, constraints and appropriate delete behaviour.

## 19.1 Core Tables

### profiles

- id
- user_id
- full_name
- email
- default_currency
- timezone
- fiscal_year_start_month
- created_at
- updated_at

### financial_accounts

- id
- user_id
- account_name
- account_type
- account_nature
- institution_name
- currency
- opening_balance_minor
- opening_balance_date
- credit_limit_minor
- is_active
- created_at
- updated_at

### categories

- id
- user_id
- name
- category_type
- parent_category_id
- colour
- icon
- is_default
- created_at

### transactions

- id
- user_id
- account_id
- category_id
- title
- transaction_type
- amount_minor
- account_delta_minor
- transaction_date
- status
- transfer_group_id
- external_reference
- notes
- source
- import_batch_id
- created_at
- updated_at

### income_sources

- id
- user_id
- source_name
- income_type
- expected_amount_minor
- gross_amount_minor
- deduction_amount_minor
- net_amount_minor
- payroll_frequency
- next_expected_date
- schedule_config
- is_active
- created_at

### recurring_rules

- id
- user_id
- title
- amount_minor
- transaction_type
- category_id
- account_id
- frequency
- interval_config
- next_due_date
- end_date
- is_active
- created_at
- updated_at

### recurring_occurrences

- id
- recurring_rule_id
- scheduled_date
- expected_amount_minor
- status
- linked_transaction_id
- created_at

### budgets

- id
- user_id
- name
- category_id
- amount_minor
- period_type
- start_date
- end_date
- rollover_enabled
- alert_threshold
- created_at

### savings_goals

- id
- user_id
- name
- category
- target_amount_minor
- current_amount_minor
- target_date
- priority
- status
- created_at
- updated_at

### goal_contributions

- id
- goal_id
- user_id
- amount_minor
- contribution_date
- source_account_id
- notes
- created_at

### liabilities

- id
- user_id
- name
- lender
- liability_type
- original_principal_minor
- outstanding_balance_minor
- interest_rate
- monthly_payment_minor
- due_date
- created_at
- updated_at

### investment_holdings

- id
- user_id
- investment_name
- asset_type
- institution
- units
- invested_amount_minor
- current_value_minor
- valuation_date
- created_at
- updated_at

### import_batches

- id
- user_id
- filename
- total_rows
- successful_rows
- rejected_rows
- duplicate_rows
- status
- created_at

### monthly_snapshots

- id
- user_id
- period_start
- period_end
- income_minor
- expense_minor
- savings_minor
- assets_minor
- liabilities_minor
- net_worth_minor
- generated_at

### ai_conversations

- id
- user_id
- title
- created_at
- updated_at

### ai_messages

- id
- conversation_id
- user_id
- role
- content
- context_metadata
- created_at

### audit_logs

- id
- user_id
- entity_type
- entity_id
- action
- created_at

## 19.2 Database Integrity Rules

- Use database constraints for required fields.
- Use unique constraints for external transaction references where available.
- Index user_id and commonly filtered dates.
- Validate transaction account ownership.
- Validate all linked records belong to the authenticated user.
- Avoid deleting historical financial records through cascading relationships unless explicitly intended.
- Store financial values in minor units with appropriate currency precision.
- Keep financial transaction history separate from AI-generated explanations.

Use migrations for all schema changes.

---

# 20. TECHNICAL ARCHITECTURE

## 20.1 Recommended Stack

Frontend:
- Next.js App Router.
- React.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Recharts.
- Lucide icons.

Backend:
- Next.js server-side services.
- Route Handlers for API operations.
- Server Actions where appropriate.
- Zod validation.

Database:
- Supabase PostgreSQL.
- Supabase Auth.
- Row Level Security.
- Supabase Storage only where needed.

Utilities:
- date-fns for date operations.
- PapaParse for CSV parsing.
- React Hook Form.
- Zod.
- Vitest.
- Playwright.

AI:
- Anthropic Claude API.
- Server-side provider adapter.
- Structured output validation.

Deployment:
- Vercel.
- Supabase.
- GitHub.

Keep the first version modular within one application rather than introducing unnecessary microservices.

## 20.2 Project Structure

finsight/
│
├── public/
│
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── sign-in/
│   │   │   └── sign-up/
│   │   │
│   │   ├── (dashboard)/
│   │   │   ├── overview/
│   │   │   ├── transactions/
│   │   │   ├── income/
│   │   │   ├── expenses/
│   │   │   ├── budgets/
│   │   │   ├── accounts/
│   │   │   ├── goals/
│   │   │   ├── investments/
│   │   │   ├── debts/
│   │   │   ├── reports/
│   │   │   ├── ai-analyst/
│   │   │   └── settings/
│   │   │
│   │   └── api/
│   │
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── dashboard/
│   │   ├── transactions/
│   │   ├── income/
│   │   ├── budgets/
│   │   ├── goals/
│   │   ├── investments/
│   │   ├── debts/
│   │   ├── charts/
│   │   └── ai/
│   │
│   ├── lib/
│   │   ├── supabase/
│   │   ├── finance/
│   │   ├── calculations/
│   │   ├── validation/
│   │   ├── formatting/
│   │   ├── imports/
│   │   ├── reports/
│   │   └── ai/
│   │
│   ├── services/
│   │   ├── account-service.ts
│   │   ├── transaction-service.ts
│   │   ├── income-service.ts
│   │   ├── budget-service.ts
│   │   ├── goal-service.ts
│   │   ├── investment-service.ts
│   │   ├── debt-service.ts
│   │   ├── report-service.ts
│   │   └── analytics-service.ts
│   │
│   ├── hooks/
│   ├── types/
│   └── constants/
│
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── tests/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docs/
│   ├── architecture.md
│   ├── database.md
│   └── calculations.md
│
├── .env.example
├── .gitignore
├── README.md
└── package.json

Follow this structure where practical. Do not create empty files merely to match the tree.

---

# 21. API REQUIREMENTS

Use consistent versioned APIs.

Suggested endpoints:

### Authentication
Handled through Supabase Auth.

### Accounts
GET /api/v1/accounts  
POST /api/v1/accounts  
PATCH /api/v1/accounts/:id  
DELETE /api/v1/accounts/:id

### Transactions
GET /api/v1/transactions  
POST /api/v1/transactions  
PATCH /api/v1/transactions/:id  
DELETE /api/v1/transactions/:id

### Income
GET /api/v1/income  
POST /api/v1/income  
PATCH /api/v1/income/:id

### Budgets
GET /api/v1/budgets  
POST /api/v1/budgets  
PATCH /api/v1/budgets/:id

### Goals
GET /api/v1/goals  
POST /api/v1/goals  
POST /api/v1/goals/:id/contributions

### Investments
GET /api/v1/investments  
POST /api/v1/investments  
PATCH /api/v1/investments/:id

### Debts
GET /api/v1/debts  
POST /api/v1/debts  
PATCH /api/v1/debts/:id

### Analytics
GET /api/v1/analytics/overview  
GET /api/v1/analytics/cash-flow  
GET /api/v1/analytics/expenses  
GET /api/v1/analytics/net-worth  
GET /api/v1/analytics/forecast

### Reports
GET /api/v1/reports/monthly  
GET /api/v1/reports/annual  
POST /api/v1/reports/export

### AI
POST /api/v1/ai/chat  
GET /api/v1/ai/conversations  
GET /api/v1/ai/conversations/:id

All endpoints must validate ownership, authentication and input data.

Use pagination for large transaction lists.

---

# 22. SECURITY AND PRIVACY REQUIREMENTS

Financial information is sensitive.

Security must be implemented from the first development milestone.

## Authentication

- Supabase Auth.
- Email and password.
- Password reset.
- Secure session management.
- Optional OAuth.

## Database Security

- Enable RLS on all user-owned tables.
- Ensure users can only access their own financial records.
- Verify ownership on every mutation.
- Keep privileged keys server-side.
- Test cross-user access restrictions.

## Sensitive Data

- Never log complete financial records unnecessarily.
- Never expose transaction details through public URLs.
- Never return secrets to the browser.
- Avoid storing bank login credentials.
- Minimise third-party data sharing.
- Disclose external AI processing and obtain user consent.
- Provide data export and deletion.
- Protect file uploads.
- Restrict file types and size.
- Avoid trusting imported CSV values.

## Auditability

Important financial changes must be traceable.

Examples:
- Transaction created.
- Transaction updated.
- Account balance adjusted.
- Budget modified.
- Investment valuation changed.
- Data exported.
- User data deleted.

Never allow AI to modify a user's financial records without an explicit user action and confirmation.

---

# 23. NON-FUNCTIONAL REQUIREMENTS

## Performance

- Dashboard should load quickly.
- Use server-side queries where appropriate.
- Avoid unnecessary chart recalculations.
- Paginate transaction tables.
- Optimise expensive analytics queries.
- Cache only where data freshness rules permit.

Initial engineering targets:

- Dashboard API p95 response under 1 second for a typical small account.
- Common CRUD operations p95 under 500 ms under normal test conditions.
- Large reports should use background processing where necessary.
- No blocking AI call required for opening the dashboard.

Targets must be measured in the deployed environment.

## Reliability

- Clear API error handling.
- Safe retries.
- Database transactions for paired transfers.
- Protection against duplicate submissions.
- Recovery from interrupted CSV imports.
- Consistent financial data after edits and deletions.

## Accessibility

- Keyboard navigation.
- Accessible form labels.
- Screen-reader-friendly charts and tables.
- Appropriate colour contrast.
- Visible focus states.
- Responsive layouts.

Target WCAG 2.2 AA where practical.

---

# 24. NOTIFICATIONS

Notification types:

- Upcoming bill.
- Budget threshold reached.
- Budget exceeded.
- Expected salary approaching.
- Salary delayed.
- Savings milestone reached.
- Goal deadline approaching.
- Import completed.
- Unusual spending detected.

Version 1:
- In-app notifications.

Future:
- Email notifications.
- Push notifications.
- WhatsApp integrations where appropriate.

Allow users to configure notification preferences.

---

# 25. SETTINGS AND USER PREFERENCES

Settings page should contain:

### Profile
- Full name.
- Email.
- Avatar.

### Preferences
- Currency.
- Timezone.
- Date format.
- Number formatting.
- Default reporting period.
- Financial year start.

### Appearance
- Light mode.
- Dark mode.
- System preference.

### Data
- Download financial data.
- Export reports.
- Delete individual records.
- Delete account and associated personal financial data.

### AI Preferences
- Enable or disable AI analysis.
- AI provider.
- Data sharing consent.
- Conversation retention preferences.

### Security
- Password management.
- Active sessions where supported.
- Account security settings.

---

# 26. USER ONBOARDING

First-time user experience:

### Step 1 — Welcome

Explain what FinSight does.

### Step 2 — Basic Profile

Collect:
- Name.
- Currency.
- Timezone.
- Reporting preference.

Defaults:
- INR.
- Asia/Kolkata.
- Calendar month.

### Step 3 — Add Accounts

Allow user to enter opening balances manually.

This step should be skippable.

### Step 4 — Add Income

Ask whether the user earns through:
- Salary.
- Freelancing.
- Business.
- Other sources.

### Step 5 — Add Financial Commitments

Optional:
- Rent.
- Family support.
- Bills.
- Loan payments.
- Subscriptions.

### Step 6 — Add Financial Goals

Allow one or more savings targets.

### Step 7 — Dashboard

Show an initial financial dashboard.

If no data exists, show clear onboarding prompts instead of empty or misleading charts.

Never infer or invent financial information from incomplete onboarding.

---

# 27. BUSINESS LOGIC AND EDGE CASES

These rules are mandatory.

1. A transfer between owned accounts does not count as income or expense.
2. A credit card payment must not create a second expense.
3. A refund must adjust the original expense reporting.
4. Pending transactions must not be mixed with posted transactions.
5. A scheduled income must not count as received income.
6. An unpaid recurring bill must not count as confirmed spending.
7. Investment contributions must not be treated as normal expenses.
8. Investment valuations must not be treated as fresh cash income.
9. Savings goal contributions must not artificially increase net worth.
10. Loan principal repayments must reduce outstanding debt rather than be classified entirely as interest expense.
11. Interest and charges must be separately accounted for where known.
12. Editing historical transactions must update impacted reports.
13. Zero-income periods must not cause division errors.
14. Negative cash balances must display accurately.
15. Deleted categories must not destroy historical transaction data.
16. Duplicate CSV records must be detected.
17. Timezones must not shift transaction dates.
18. Multi-step operations must be atomic where required.
19. Users must not be able to access other users' records by manipulating IDs.
20. Missing investment valuations must not be presented as current market values.

---

# 28. TESTING REQUIREMENTS

## Unit Tests

Test:
- Income calculation.
- Expense calculation.
- Savings rate.
- Budget utilisation.
- Net worth.
- Cash flow.
- Investment return.
- Debt balance.
- Goal progress.
- Salary schedules.
- Date ranges.
- Currency formatting.

## Integration Tests

Test:
- Authentication.
- Account creation.
- Transaction creation.
- Transfer creation.
- Transaction edits.
- Transaction deletion.
- Income processing.
- Budget updates.
- CSV import.
- Report generation.
- RLS enforcement.

## End-to-End Tests

Test these user journeys:

1. New user signs up.
2. User creates a bank account.
3. User adds income.
4. User records expenses.
5. Dashboard updates correctly.
6. User creates a budget.
7. User records a transfer.
8. User creates a savings goal.
9. User uploads a CSV.
10. User asks the AI Analyst a financial question.
11. User downloads a report.
12. User deletes a transaction and verifies that calculations update.

## Security Tests

- User A cannot access User B's transactions.
- User A cannot update User B's account.
- Invalid IDs return safe errors.
- Unauthenticated requests are rejected.
- API keys are never exposed to frontend code.
- Uploaded files cannot execute as code.

---

# 29. ACCEPTANCE CRITERIA

The first complete release is accepted only when:

- Authentication works.
- Users can create and manage accounts.
- Income can be recorded and analysed.
- Expenses can be recorded and categorised.
- Transfers do not inflate income or expenses.
- Salary schedules support irregular payment frequency.
- Budgets calculate correctly.
- Recurring commitments work.
- Savings goals track progress.
- Investment data can be entered and analysed.
- Debts can be recorded and monitored.
- Dashboard figures reconcile with the transaction ledger.
- Historical reports work.
- CSV preview and import work safely.
- AI responses use actual computed financial data.
- Users can export their data.
- RLS security tests pass.
- Core business logic has automated tests.
- Responsive UI works on desktop and mobile.
- Error, loading and empty states are implemented.
- No fake data is displayed in production.

---

# 30. DEVELOPMENT ROADMAP

Do not try to implement everything in one prompt.

Build incrementally.

## PHASE 1 — Product Foundation

- Next.js application.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Supabase setup.
- Authentication.
- Application layout.
- Navigation.
- Database migrations.
- User profile and preferences.

Deliverable: A working secure application shell.

## PHASE 2 — Core Financial Engine

- Account management.
- Category management.
- Transaction management.
- Income management.
- Transfer handling.
- Salary schedules.
- Accurate financial calculations.

Deliverable: A reliable financial record system.

## PHASE 3 — Dashboard and Budgets

- KPI cards.
- Charts.
- Financial overview.
- Budget creation.
- Budget tracking.
- Recurring schedules.
- Notifications.

Deliverable: Fully functional finance dashboard.

## PHASE 4 — Goals, Investments and Debts

- Savings targets.
- Goal contributions.
- Investment holdings.
- Portfolio valuation.
- Debt records.
- Repayment tracking.

Deliverable: Comprehensive personal finance management.

## PHASE 5 — Reports and Forecasting

- Monthly reports.
- Annual reports.
- Financial year reports.
- CSV import.
- CSV export.
- PDF export.
- Cash-flow projection.
- Scenario analysis.

Deliverable: Financial intelligence and reporting.

## PHASE 6 — AI Analyst

- AI chat interface.
- Financial metrics retrieval.
- Data-grounded prompts.
- Provider integration.
- Structured output validation.
- Insight generation.
- Conversation history.
- Consent management.

Deliverable: An AI-powered personal financial analyst.

## PHASE 7 — Production Readiness

- Security audit.
- RLS verification.
- Unit tests.
- Integration tests.
- E2E tests.
- Error monitoring.
- Performance optimisation.
- Backup and recovery.
- Production deployment.

Deliverable: Production-ready FinSight.

---

# 31. SUCCESS METRICS

Measure product quality using:

| Metric | Initial target |
|---|---:|
| Core calculation tests passing | 100% |
| RLS security tests passing | 100% |
| Duplicate imports | Below 1% |
| Transaction reconciliation | 100% |
| Critical UI errors | 0 |
| AI factual claims supported by app data | 100% |
| Core business logic test coverage | 80%+ |
| Export data completeness | 100% |

These are engineering targets, not existing product performance claims.

---

# 32. DEMONSTRATION DATA

Create a separate development seed dataset to demonstrate the complete interface.

Example data:

Currency: INR

Accounts:
- Primary Bank: ₹25,000
- Secondary Bank: ₹10,000
- Cash Wallet: ₹3,000
- Credit Card Outstanding: ₹5,000

Income:
- Salary: ₹28,000
- Freelance: ₹5,000

Expenses:
- Rent: ₹6,700
- Food: ₹4,000
- Transportation: ₹1,500
- Family Support: ₹3,000
- Utilities: ₹1,000

Savings goal:
- Emergency Fund: ₹50,000 target.

Investment:
- Mutual Funds: ₹10,000 invested; ₹10,500 manually entered current value.

Debt:
- Credit Card: ₹5,000 outstanding.

These are fictional demonstration values and must only exist in development seed data.

Do not insert demonstration records into real user accounts.

Provide a reset function for development data.

---

# 33. CLAUDE CODE IMPLEMENTATION INSTRUCTIONS

You are acting as the principal software architect, senior full-stack engineer, product designer and QA engineer responsible for building FinSight.

You must implement the product using this PRD as the source of truth.

## Engineering Behaviour

1. Read the entire PRD before changing files.
2. Inspect the existing repository before creating or modifying anything.
3. Never overwrite existing user work without understanding it.
4. Create an implementation plan.
5. Explain major architectural decisions.
6. Work in small milestones.
7. Implement complete, working features rather than decorative mockups.
8. Use reusable components and clean architecture.
9. Keep business logic out of UI components.
10. Keep financial calculations in dedicated tested services.
11. Use TypeScript strict mode.
12. Validate inputs with Zod.
13. Use proper error handling.
14. Write database migrations.
15. Implement Supabase RLS policies.
16. Never expose secrets.
17. Never use fake financial calculations.
18. Never hardcode dashboard financial totals.
19. Never use AI to perform authoritative arithmetic.
20. Use responsive and accessible interfaces.
21. Verify all pages and navigation.
22. Run the relevant tests after each implementation milestone.
23. Fix failures before moving forward.
24. Maintain an implementation status document.
25. Document any deviation from this PRD.

## UI Implementation Rules

The interface must look like a polished commercial fintech product.

Do not create:
- Generic admin dashboards.
- Oversized empty cards.
- Excessive gradients.
- Random decorative charts.
- Non-functional buttons.
- Hardcoded financial figures presented as actual data.
- Inconsistent navigation.
- Poorly designed forms.

Build:
- A complete reusable design system.
- Consistent form components.
- Reusable KPI cards.
- Interactive charts.
- Functional filters.
- Accessible dialogs and modals.
- Useful loading states.
- Empty states.
- Error states.
- Confirmation dialogs for destructive actions.

Use shadcn/ui and Tailwind CSS consistently.

## Data and Calculation Rules

The financial calculation engine is a critical subsystem.

Every calculation must have:
- A defined input.
- A clear formula.
- A predictable output.
- Edge case handling.
- Unit tests.

Use fixed-precision money values or integer minor units.

Never silently round financial amounts.

The dashboard must be calculated from stored records.

The UI must never display invented balances.

## AI Implementation Rules

The AI analyst must only receive the minimum relevant financial context necessary to answer the question.

Use the backend calculation engine to prepare financial metrics.

Validate the model response.

Clearly disclose assumptions and missing information.

Do not permit the AI to execute financial transactions, move money, change account balances or make investment trades.

## Development Workflow

For every milestone:

1. State the implementation objective.
2. Inspect the codebase.
3. Identify files to create or update.
4. Implement the functionality.
5. Add database migrations when necessary.
6. Add tests.
7. Run lint and type checks.
8. Run tests.
9. Fix all critical failures.
10. Update documentation.
11. Summarise completed work and remaining tasks.

Do not skip testing to save time.

Do not start all phases simultaneously.

Do not claim features are complete if they are only mocked.

## Required Project Documents

Maintain:

- README.md
- docs/PRD.md
- docs/ARCHITECTURE.md
- docs/DATABASE.md
- docs/CALCULATIONS.md
- docs/API.md
- docs/SECURITY.md
- docs/IMPLEMENTATION_STATUS.md

## Initial Execution Instruction

Start with PHASE 1 only.

First inspect the repository and existing configuration.

Then:
1. Propose the application architecture.
2. Create the project foundation.
3. Configure the design system.
4. Configure Supabase clients securely.
5. Create the initial database migrations.
6. Implement authentication.
7. Build the responsive application shell.
8. Implement initial user onboarding.
9. Add automated checks.

Do not implement the remaining finance modules yet.

Before moving to Phase 2, show the completed work, file structure, schema, test results and any remaining blockers.

---

# 34. FINAL PRODUCT DEFINITION

FinSight is not simply an application for entering expenses.

It is a personal financial intelligence platform.

The finished product should allow a user to:

- Understand all income.
- Monitor every major expense.
- See where money goes.
- Manage different salary cycles.
- Plan around recurring commitments.
- Monitor accounts and liabilities.
- Build financial goals.
- Track investment value.
- Forecast cash flow.
- Generate reports.
- Ask questions about actual financial data.
- Understand financial trade-offs through transparent calculations.

The most important standard:

**Every financial decision should be supported by accurate data, transparent calculations and clearly explained assumptions.**

Build a product that users can trust with their financial information.
