# Design system

**Direction: the private-bank statement.** Calm, exact, trustworthy. Deep navy ink on cool paper, figures set like a printed statement, and one signature element: the **calculation slip**, a small receipt that opens from any figure and shows the sum behind it. Boldness is spent there; everything else stays quiet.

## Colour (`src/app/globals.css`)

| Token                                                               | Light                                       | Dark                                      | Use                                         |
| ------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `ink` / `foreground`                                                | `#0e1a2f`                                   | near-white                                | Text                                        |
| `paper` / `background`                                              | `#f4f6f9`                                   | `#0a1222`                                 | Page                                        |
| `primary`                                                           | `#13264b` navy                              | light                                     | Buttons, the month-plan panel               |
| `sidebar`                                                           | `#0f1c35`                                   |                                           | Navigation rail, auth panel                 |
| `sidebar-primary`                                                   | `#6fd8bd` mint                              |                                           | Active nav, logo dot                        |
| `income` / `expense` / `savings` / `invest` / `warning` (+ `-soft`) | emerald / coral-red / teal / violet / amber |                                           | Meaning, always paired with an icon or word |
| `chart-1…5`                                                         | `#257de0 #00b894 #6a4ce2 #f2a600 #ee7fac`   | `#338ced #00a888 #9887ef #d28e05 #e24d8b` | Categorical series, fixed order             |

The chart palette was checked with a colour-vision validator (lightness band, chroma, adjacent-pair separation under colour-blindness simulation, contrast). Three light-mode hues are below 3:1 against white, so charts always show a legend **with values** (the net-worth legend is a table) and never rely on colour alone.

## Type

- **Hanken Grotesk** (UI text) and **Source Serif 4** (headings and figures, with optical sizes).
- `.figure`: serif, lining tabular numerals, so columns of amounts align. Display figures show the currency symbol and paise smaller and lighter, so the rupees read first.
- Sentence case everywhere; no all-caps labels.

## Components

| Component         | File                                | Notes                                                                                                                                     |
| ----------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `Money`           | `components/shared/money.tsx`       | Exact amount from minor units; Indian grouping; true minus sign; spoken form for screen readers.                                          |
| `CalcSlipPopover` | `components/shared/calc-slip.tsx`   | The calculation slip. Operator column, operands, ruled total, basis notes.                                                                |
| `KpiCard`         | `components/dashboard/kpi-card.tsx` | Figure, change with arrow and words (not colour alone), comparison label, empty reason.                                                   |
| `NetWorthPanel`   |                                     | Headline figure, segmented asset bar (2px gaps, max five segments then "Other"), legend-as-table with shares and amounts.                 |
| `MonthPlanPanel`  |                                     | The one navy surface: projected month-end balance and its three lines.                                                                    |
| `MoneyCalendar`   |                                     | 30-day strip: pay above the line, commitments below; every day is a focusable target with a tooltip; a list below is the accessible view. |
| Forms             | `components/forms/*`                | Shared field kit; money fields take text (`inputMode="decimal"`); live previews (next paydays, monthly goal plan).                        |

## Layout

- Desktop: fixed navy rail (Overview live, planned modules marked "Soon"), sticky top bar (⌘K search, period, Quick add, notifications, account).
- Phone: top bar plus a bottom bar with four destinations around a central add button; the rail becomes a sheet.
- Content max width 1320px. Overview: net worth + month plan; six KPIs; money calendar beside goals and accounts.

## Accessibility

Skip link; visible focus rings; landmarks and labelled regions; amounts read as words; progress bars with values; status conveyed by icon + text; `prefers-reduced-motion` respected; dark theme is designed, not inverted.
