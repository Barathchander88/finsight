/** Repeating-payment detection: fixed rules over transactions, not AI. */
import { describe, expect, it } from "vitest";
import type { IncomeSource, RecurringRule, Transaction } from "@/lib/data/rows";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { addDays, addMonths, type IsoDate } from "@/lib/finance/dates";
import {
  amountTolerance,
  detectCadence,
  detectRecurringPatterns,
  displayTitle,
  guessIncomeType,
  guessKind,
  merchantKey,
  nextDue,
  staleAfterDays,
} from "@/lib/insights/recurring-patterns";
import { patternPanel } from "@/lib/views/recurring";

const today = "2026-12-11" as IsoDate;
const rupees = (n: number) => n * 100;
let seq = 0;

function tx(o: Partial<Transaction> & { title: string; date: IsoDate; amount: number }): Transaction {
  seq += 1;
  const type = o.type ?? "expense";
  return {
    id: `t${seq}`,
    accountId: o.accountId ?? "acc-1",
    categoryId: o.categoryId ?? null,
    type,
    status: o.status ?? "posted",
    amountMinor: rupees(o.amount),
    accountDeltaMinor: type === "income" ? rupees(o.amount) : -rupees(o.amount),
    date: o.date,
    deleted: o.deleted ?? false,
    title: o.title,
    paymentMethod: null,
    transferGroupId: null,
    externalReference: null,
    notes: null,
    tags: [],
    source: o.source ?? "import",
    importBatchId: null,
    incomeSourceId: o.incomeSourceId ?? null,
    liabilityId: null,
    createdAt: `${o.date}T09:00:00.000Z`,
  };
}

/** One payment a month, counting back from `last`. */
function monthly(title: string, amounts: number[], last: IsoDate, o: Partial<Transaction> = {}): Transaction[] {
  return amounts.map((amount, i) => tx({ ...o, title, amount, date: addMonths(last, -(amounts.length - 1 - i)) }));
}

const rule = (o: Partial<RecurringRule>): RecurringRule => ({
  id: "r1",
  title: "Rent",
  kind: "rent",
  amountMinor: rupees(15_000),
  direction: "outflow",
  frequency: "monthly",
  nextDueDate: "2026-12-05" as IsoDate,
  endDate: null,
  config: {},
  isActive: true,
  status: "active",
  transactionType: "expense",
  categoryId: null,
  accountId: null,
  reminderDays: 3,
  ...o,
});

const source = (o: Partial<IncomeSource>): IncomeSource => ({
  id: "s1",
  name: "Acme",
  incomeType: "salary",
  netAmountMinor: rupees(50_000),
  grossMinor: null,
  deductionsMinor: null,
  frequency: "monthly",
  nextExpectedDate: "2027-01-01" as IsoDate,
  config: {},
  defaultAccountId: null,
  isActive: true,
  ...o,
});

describe("merchantKey", () => {
  it("keeps the payee and drops rails, references, dates and handles", () => {
    expect(merchantKey("UPI/NETFLIX COM/412345678901/Pay")).toBe("netflix com");
    expect(merchantKey("NACH-DR-HDFC LTD EMI 123")).toBe("hdfc ltd emi");
    expect(merchantKey("UPI-SWIGGY-swiggy@icici-ICIC0000001-412233445566-UPI")).toBe("swiggy");
    expect(merchantKey("POS 4521XXXX1234 AMAZON PRIME 05-DEC-2026")).toBe("amazon prime");
    expect(merchantKey("NEFT/N123456789/ACME TECHNOLOGIES PVT LTD/SALARY NOV")).toBe("acme technologies pvt");
    expect(merchantKey("12345 / 678")).toBe("");
  });

  it("gives the same key every month", () => {
    expect(merchantKey("UPI/NETFLIX COM/111/Pay")).toBe(merchantKey("UPI/NETFLIX COM/999999/Pay"));
    expect(merchantKey("ACH D- LIC OF INDIA-JAN 2026")).toBe(merchantKey("ACH D- LIC OF INDIA-FEB 2026"));
  });
});

describe("displayTitle", () => {
  it("uses a clean narration, title-casing shouting capitals", () => {
    expect(displayTitle("CULT FIT GYM MEMBERSHIP", "cult fit gym")).toBe("Cult Fit Gym Membership");
    expect(displayTitle("ACT FIBERNET BILL", "act fibernet bill")).toBe("ACT Fibernet Bill");
    expect(displayTitle("House rent · Anna Nagar", "house rent anna")).toBe("House rent · Anna Nagar");
  });
  it("falls back to the tidied key for raw narrations", () => {
    expect(displayTitle("UPI/NETFLIX COM/4123/Pay", "netflix com")).toBe("Netflix");
    expect(displayTitle("NACH-DR-HDFC LTD EMI 123", "hdfc ltd emi")).toBe("HDFC EMI");
    expect(displayTitle("123/456", "com ltd")).toBe("Com Ltd");
  });
});

describe("guessing the kind", () => {
  it("reads commitment kinds from the narration", () => {
    expect(guessKind("UPI/NETFLIX COM/1/Pay")).toBe("subscription");
    expect(guessKind("AMAZON PRIME")).toBe("subscription");
    expect(guessKind("TNEB ELECTRICITY")).toBe("bills");
    expect(guessKind("NACH HDFC LTD EMI")).toBe("loan_payment");
    expect(guessKind("LIC OF INDIA PREMIUM")).toBe("insurance");
    expect(guessKind("Rent for flat")).toBe("rent");
    expect(guessKind("Ramesh Kumar")).toBeNull();
  });
  it("reads income types", () => {
    expect(guessIncomeType("NEFT ACME SALARY NOV")).toBe("salary");
    expect(guessIncomeType("SAL CR ACME")).toBe("salary");
    expect(guessIncomeType("INT PD SB")).toBe("interest");
    expect(guessIncomeType("DIVIDEND INFOSYS")).toBe("dividends");
    expect(guessIncomeType("Rent from tenant")).toBe("rental");
    expect(guessIncomeType("Ramesh")).toBeNull();
  });
  it("allows more variation for bills and salaries than for unnamed payments", () => {
    expect(amountTolerance("in", null)).toBe(0.25);
    expect(amountTolerance("out", "bills")).toBe(0.3);
    expect(amountTolerance("out", "subscription")).toBe(0.15);
    expect(amountTolerance("out", null)).toBe(0.05);
  });
});

describe("detectCadence", () => {
  const d = (...days: string[]) => days as IsoDate[];
  it("recognises each schedule", () => {
    expect(detectCadence(d("2026-11-01", "2026-11-08", "2026-11-15"))?.cadence).toBe("weekly");
    expect(detectCadence(d("2026-08-05", "2026-09-05", "2026-10-05", "2026-11-05"))?.cadence).toBe("monthly");
    expect(detectCadence(d("2026-01-10", "2026-04-10", "2026-07-10"))?.cadence).toBe("quarterly");
    expect(detectCadence(d("2024-03-15", "2025-03-15", "2026-03-15"))?.cadence).toBe("annually");
  });
  it("allows one missed period but not two", () => {
    const one = detectCadence(d("2026-06-03", "2026-07-03", "2026-09-03", "2026-10-03"));
    expect(one).toMatchObject({ cadence: "monthly", missed: 1 });
    expect(detectCadence(d("2026-04-03", "2026-06-03", "2026-07-03", "2026-09-03", "2026-10-03"))).toBeNull();
  });
  it("rejects irregular dates and too few of them", () => {
    expect(detectCadence(d("2026-01-01", "2026-01-20", "2026-03-30"))).toBeNull();
    expect(detectCadence(d("2026-01-01", "2026-02-01"))).toBeNull();
    expect(detectCadence(d("2026-01-01", "2026-01-15", "2026-02-15", "2026-02-28"))).toBeNull();
  });
});

describe("nextDue", () => {
  it("moves forward from the last payment until it is not in the past", () => {
    expect(nextDue("2026-12-05" as IsoDate, "monthly", today)).toBe("2027-01-05");
    expect(nextDue("2026-10-07" as IsoDate, "monthly", today)).toBe("2027-01-07");
    expect(nextDue("2026-11-11" as IsoDate, "monthly", today)).toBe("2026-12-11");
    expect(nextDue("2026-12-04" as IsoDate, "weekly", today)).toBe("2026-12-11");
    expect(nextDue("2026-07-10" as IsoDate, "quarterly", today)).toBe("2027-01-10");
    expect(nextDue("2026-03-15" as IsoDate, "annually", today)).toBe("2027-03-15");
  });
  it("keeps month-end dates without drifting", () => {
    expect(nextDue("2026-08-31" as IsoDate, "monthly", "2026-11-01" as IsoDate)).toBe("2026-11-30");
    expect(nextDue("2026-08-31" as IsoDate, "monthly", "2026-12-01" as IsoDate)).toBe("2026-12-31");
  });
  it("treats short cycles as ended after a few missed payments", () => {
    expect(staleAfterDays("monthly")).toBe(105);
    expect(staleAfterDays("weekly")).toBe(24);
    expect(staleAfterDays("annually")).toBe(563);
  });
});

describe("detectRecurringPatterns", () => {
  it("finds a fixed monthly subscription with a slip", () => {
    const txs = monthly("UPI/NETFLIX COM/4123/Pay", [649, 649, 649, 649], "2026-12-07" as IsoDate, { categoryId: "cat-ott" });
    const [s] = detectRecurringPatterns(txs, [], [], today);
    expect(s).toMatchObject({
      id: "out:netflix com",
      title: "Netflix",
      direction: "out",
      kind: "subscription",
      incomeType: null,
      amountMinor: rupees(649),
      frequency: "monthly",
      nextDueDate: "2027-01-07",
      occurrences: 4,
      firstDate: "2026-09-07",
      lastDate: "2026-12-07",
      missed: 0,
      confidence: "high",
      accountId: "acc-1",
      categoryId: "cat-ott",
    });
    expect(s!.slip.lines.at(-1)).toMatchObject({ op: "=", label: "Median", minor: rupees(649) });
    expect(s!.slip.basis.join(" ")).toContain("Not AI");
  });

  it("allows one missed month, marking it fairly regular", () => {
    const txs = [
      ...monthly("CULT FIT GYM", [1_500, 1_500], "2026-08-03" as IsoDate),
      ...monthly("CULT FIT GYM", [1_500, 1_500], "2026-11-03" as IsoDate),
    ];
    const [s] = detectRecurringPatterns(txs, [], [], today);
    expect(s).toMatchObject({ title: "Cult Fit Gym", missed: 1, confidence: "medium", occurrences: 4 });
  });

  it("keeps bills that vary but drops everyday shopping that varies", () => {
    const bills = monthly("BESCOM ELECTRICITY", [1_100, 1_400, 980, 1_250], "2026-12-02" as IsoDate);
    const shop = monthly("BIGBASKET", [3_200, 2_950, 3_400, 3_100], "2026-12-02" as IsoDate);
    const found = detectRecurringPatterns([...bills, ...shop], [], [], today);
    expect(found.map((s) => s.title)).toEqual(["BESCOM Electricity"]);
    expect(found[0]!.kind).toBe("bills");
  });

  it("tolerates one odd amount among five or more, but not among three", () => {
    const five = monthly("Society maintenance", [2_000, 2_000, 2_000, 3_500, 2_000], "2026-12-01" as IsoDate);
    expect(detectRecurringPatterns(five, [], [], today)).toHaveLength(1);
    const three = monthly("Society maintenance", [2_000, 2_000, 3_500], "2026-12-01" as IsoDate);
    expect(detectRecurringPatterns(three, [], [], today)).toHaveLength(0);
  });

  it("labels the largest regular credit as salary and others plainly", () => {
    const txs = [
      ...monthly("NEFT/ACME TECHNOLOGIES/1234", [52_000, 50_000, 50_000], "2026-12-01" as IsoDate, { type: "income" }),
      ...monthly("IMPS/PRIYA SHARMA/99", [5_000, 5_000, 5_000], "2026-12-03" as IsoDate, { type: "income" }),
      ...monthly("SB INT PD", [120, 118, 121], "2026-12-01" as IsoDate, { type: "income" }),
    ];
    const found = detectRecurringPatterns(txs, [], [], today);
    const by = (t: string) => found.find((s) => s.title === t)!;
    expect(by("Acme Technologies").incomeType).toBe("salary");
    expect(by("Acme Technologies").amountMinor).toBe(rupees(50_000));
    expect(by("Priya Sharma").incomeType).toBe("other");
    expect(found.find((s) => s.merchantKey.includes("int"))!.incomeType).toBe("interest");
  });

  it("doesn't call a credit salary when a salary is already set up", () => {
    const txs = monthly("IMPS/PRIYA SHARMA/99", [5_000, 5_000, 5_000], "2026-12-03" as IsoDate, { type: "income" });
    const [s] = detectRecurringPatterns(txs, [], [source({ netAmountMinor: rupees(90_000), name: "Globex" })], today);
    expect(s!.incomeType).toBe("other");
  });

  it("leaves out what an active commitment or income source already covers", () => {
    const rent = monthly("NEFT/RAMESH LANDLORD/1", [15_000, 15_000, 15_000], "2026-12-04" as IsoDate);
    const salary = monthly("NEFT/ACME/1", [50_000, 50_000, 50_000], "2026-12-01" as IsoDate, { type: "income" });
    // Covered by the same day of the month and a similar amount.
    expect(detectRecurringPatterns([...rent, ...salary], [rule({})], [source({})], today)).toEqual([]);
    // A paused rule doesn't count; a different amount doesn't either.
    expect(detectRecurringPatterns(rent, [rule({ status: "paused" })], [], today)).toHaveLength(1);
    expect(detectRecurringPatterns(rent, [rule({ amountMinor: rupees(9_000) })], [], today)).toHaveLength(1);
    // Covered by name even on another day.
    expect(detectRecurringPatterns(rent, [rule({ title: "Ramesh rent", nextDueDate: "2026-12-20" as IsoDate })], [], today)).toEqual([]);
    expect(detectRecurringPatterns(salary, [], [source({ isActive: false })], today)).toHaveLength(1);
  });

  it("ignores transfers, refunds, pending, deleted, future and already-linked rows", () => {
    const base = "2026-12-05" as IsoDate;
    const sets: Transaction[][] = [
      monthly("Card bill", [5_000, 5_000, 5_000], base, { type: "transfer" }),
      monthly("Refund Myntra", [500, 500, 500], base, { type: "refund" }),
      monthly("Pending thing", [100, 100, 100], base, { status: "pending" }),
      monthly("Deleted thing", [100, 100, 100], base, { deleted: true }),
      monthly("Rent", [100, 100, 100], base, { source: "recurring" }),
      monthly("Salary", [100, 100, 100], base, { type: "income", incomeSourceId: "s1" }),
      monthly("Future thing", [100, 100, 100], "2027-02-05" as IsoDate),
    ];
    for (const set of sets) expect(detectRecurringPatterns(set, [], [], today)).toEqual([]);
  });

  it("drops patterns that have stopped and hides dismissed ones", () => {
    const old = monthly("Old gym", [1_000, 1_000, 1_000], "2026-07-01" as IsoDate);
    expect(detectRecurringPatterns(old, [], [], today)).toEqual([]);
    const live = monthly("Spotify", [119, 119, 119], "2026-12-01" as IsoDate);
    expect(detectRecurringPatterns(live, [], [], today, { dismissed: new Set(["out:spotify"]) })).toEqual([]);
  });

  it("merges same-day payments to one payee and orders by confidence then size", () => {
    const split = [
      ...monthly("Tuition fees", [2_000, 2_000, 2_000, 2_000, 2_000], "2026-12-06" as IsoDate),
      tx({ title: "Tuition fees", amount: 2_000, date: "2026-12-06" as IsoDate }),
    ];
    const big = monthly("Car EMI", [12_000, 12_000, 12_500], "2026-12-10" as IsoDate);
    const found = detectRecurringPatterns([...split, ...big], [], [], today);
    expect(found.map((s) => s.title)).toEqual(["Car EMI", "Tuition fees"]);
    // The doubled December day counts once, at 4,000: the one outlier allowed among five.
    expect(found).toHaveLength(2);
    expect(found[1]!.amountMinor).toBe(rupees(2_000));
  });

  it("orders very regular suggestions first", () => {
    const steady = monthly("Spotify", [119, 119, 119, 119], "2026-12-01" as IsoDate);
    const rough = monthly("Car EMI", [12_000, 12_000, 12_500], "2026-12-10" as IsoDate);
    expect(detectRecurringPatterns([...rough, ...steady], [], [], today).map((s) => s.confidence)).toEqual(["high", "medium"]);
  });

  it("finds weekly patterns", () => {
    const txs = [0, 7, 14, 21].map((n) => tx({ title: "Milk delivery", amount: 210, date: addDays("2026-11-13" as IsoDate, n) }));
    const [s] = detectRecurringPatterns(txs, [], [], today);
    expect(s).toMatchObject({ frequency: "weekly", nextDueDate: "2026-12-11" });
  });
});

describe("patternPanel on the sample data", () => {
  const p = patternPanel(demoWorkspace(today));
  it("suggests the regular payments that have no commitment yet", () => {
    expect(p.suggestions.map((s) => s.title).sort()).toEqual(["ACT Fibernet Broadband Bill", "Cult Fit Gym Membership", "Netflix"]);
    expect(p.hasHistory).toBe(true);
    expect(p.userKey).toBeTruthy();
  });
  it("leaves out the ones already set up as commitments or income", () => {
    const titles = p.suggestions.map((s) => s.title.toLowerCase()).join(" ");
    expect(titles).not.toContain("streaming");
    expect(titles).not.toContain("acme");
  });
});
