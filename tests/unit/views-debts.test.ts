/** Debts view model and debt schemas, on the sample data for 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { bpToPercentText, debtPaymentSchema, liabilityFormSchema, parsePercentToBp } from "@/lib/validation/debts";
import { cardBalances, debtsView } from "@/lib/views/debts";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const uuid = "6f1f3c0e-2b1a-4c1d-9e0f-1a2b3c4d5e6f";

describe("debtsView on the sample data", () => {
  const w = demoWorkspace(today);
  const v = debtsView(w);

  it("takes a card-linked debt's outstanding from the card's ledger balance", () => {
    expect(cardBalances(w).get("acc-card")).toBe(rupees(4_000));
    expect(v.summary.outstandingMinor).toBe(rupees(4_000));
    expect(v.summary.rows[0]?.outstandingSource).toBe("card-ledger");
  });

  it("uses the minimum due as the obligation and estimates a month's interest", () => {
    expect(v.summary.monthlyObligationMinor).toBe(rupees(250));
    expect(v.monthlyInterest.get("debt-card")).toBe(rupees(140)); // 4,000 × 42% ÷ 12
    expect(v.monthlyInterestMinor).toBe(rupees(140));
    expect(v.withoutRate).toBe(0);
  });

  it("groups payments by debt, newest first, and counts debts without a rate", () => {
    const ws = demoWorkspace(today);
    ws.liabilities.push({
      id: "debt-bike",
      name: "Bike loan",
      lender: null,
      type: "vehicle_loan",
      originalPrincipalMinor: rupees(60_000),
      outstandingMinor: rupees(40_000),
      interestRateBp: null,
      monthlyPaymentMinor: rupees(3_000),
      minimumDueMinor: null,
      nextDueDate: null,
      startDate: null,
      expectedClosureDate: null,
      linkedAccountId: null,
    });
    const pay = (id: string, date: string) => ({
      id,
      liabilityId: "debt-bike",
      date: date as IsoDate,
      amountMinor: rupees(3_000),
      principalMinor: rupees(2_600),
      interestMinor: rupees(400),
      feesMinor: 0,
      fromAccountId: "acc-primary",
      notes: null,
    });
    ws.liabilityPayments.push(pay("p1", "2026-10-05"), pay("p2", "2026-11-05"));
    const view = debtsView(ws);
    expect(view.payments.get("debt-bike")?.map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(view.withoutRate).toBe(1);
    expect(view.summary.monthlyObligationMinor).toBe(rupees(3_250));
    expect(view.summary.principalPaidMinor).toBe(rupees(5_200));
    const bike = view.summary.rows.find((r) => r.id === "debt-bike");
    expect(bike?.repaidMinor).toBe(rupees(20_000));
  });
});

describe("percent parsing", () => {
  it("parses rates as text into basis points", () => {
    expect(parsePercentToBp("10.5")).toBe(1050);
    expect(parsePercentToBp("10.05%")).toBe(1005);
    expect(parsePercentToBp("42")).toBe(4200);
    expect(parsePercentToBp("0")).toBe(0);
    expect(parsePercentToBp("1000")).toBe(100_000);
    expect(parsePercentToBp("1000.01")).toBeNull();
    expect(parsePercentToBp("10.555")).toBeNull();
    expect(parsePercentToBp("-1")).toBeNull();
    expect(parsePercentToBp("abc")).toBeNull();
  });

  it("formats basis points back for editing", () => {
    expect(bpToPercentText(1050)).toBe("10.5");
    expect(bpToPercentText(1005)).toBe("10.05");
    expect(bpToPercentText(4200)).toBe("42");
    expect(parsePercentToBp(bpToPercentText(1234))).toBe(1234);
  });
});

describe("debt schemas", () => {
  const base = {
    name: "Bike loan",
    type: "vehicle_loan",
    lender: "",
    principal: "60,000",
    outstanding: "40,000",
    rate: "9.5",
    emi: "3,000",
    minimumDue: "",
    nextDueDate: "2027-01-05",
    startDate: "",
    closureDate: "",
    linkedAccountId: "none",
  };

  it("maps a debt to database columns", () => {
    expect(liabilityFormSchema.parse(base)).toMatchObject({
      liability_type: "vehicle_loan",
      original_principal_minor: rupees(60_000),
      outstanding_balance_minor: rupees(40_000),
      interest_rate_bp: 950,
      monthly_payment_minor: rupees(3_000),
      minimum_due_minor: null,
      linked_account_id: null,
      lender: null,
    });
  });

  it("refuses outstanding above principal, a closure before the start, and linking a non-card", () => {
    expect(liabilityFormSchema.safeParse({ ...base, outstanding: "70,000" }).error?.issues[0]?.path).toEqual(["outstanding"]);
    expect(liabilityFormSchema.safeParse({ ...base, startDate: "2026-01-01", closureDate: "2025-01-01" }).error?.issues[0]?.path).toEqual([
      "closureDate",
    ]);
    expect(liabilityFormSchema.safeParse({ ...base, linkedAccountId: uuid }).error?.issues[0]?.path).toEqual(["linkedAccountId"]);
    expect(liabilityFormSchema.safeParse({ ...base, type: "credit_card", principal: "", linkedAccountId: uuid }).success).toBe(true);
    expect(liabilityFormSchema.safeParse({ ...base, rate: "ten" }).success).toBe(false);
  });

  it("splits a payment and needs something paid", () => {
    const r = debtPaymentSchema.parse({
      liabilityId: "d",
      date: "2026-12-05",
      principal: "2,600",
      interest: "400",
      fees: "",
      accountId: uuid,
      chargesCategoryId: "none",
    });
    expect(r).toEqual({
      liabilityId: "d",
      date: "2026-12-05",
      principalMinor: rupees(2_600),
      interestMinor: rupees(400),
      feesMinor: 0,
      accountId: uuid,
      chargesCategoryId: null,
      notes: null,
    });
    expect(debtPaymentSchema.safeParse({ liabilityId: "d", date: "2026-12-05", principal: "0", accountId: uuid }).success).toBe(false);
    expect(
      debtPaymentSchema.safeParse({ liabilityId: "d", date: "2026-12-05", principal: "0", interest: "50", accountId: uuid }).success,
    ).toBe(true);
  });
});
