import { describe, expect, it } from "vitest";
import { forgotPasswordSchema, newPasswordSchema, passwordField, signInSchema, signUpSchema } from "@/lib/validation/auth";
import { fieldErrors, optionalUuid, uuidString } from "@/lib/validation/common";
import { aiPreferencesSchema, isValidTimeZone, preferencesSchema, profileBasicsSchema } from "@/lib/validation/profile";
import { accountFormSchema, commitmentFormSchema, goalFormSchema, incomeFormSchema } from "@/lib/validation/setup";

const errorsOf = (result: { success: boolean; error?: unknown }) =>
  result.success ? {} : fieldErrors(result.error as Parameters<typeof fieldErrors>[0]);

describe("account form", () => {
  const base = { name: "SBI savings", type: "savings", currency: "INR", openingBalance: "1,23,456.50", openingBalanceDate: "2026-12-01" };

  it("stores the balance in paise and the nature from the type", () => {
    expect(accountFormSchema.parse(base)).toEqual({
      account_name: "SBI savings",
      account_type: "savings",
      account_nature: "asset",
      institution_name: null,
      currency: "INR",
      opening_balance_minor: 12_345_650,
      opening_balance_date: "2026-12-01",
    });
  });

  it("treats credit cards as money owed and refuses a negative amount owed", () => {
    expect(accountFormSchema.parse({ ...base, type: "credit_card", openingBalance: "5000" })).toMatchObject({
      account_nature: "liability",
      opening_balance_minor: 500_000,
    });
    expect(errorsOf(accountFormSchema.safeParse({ ...base, type: "credit_card", openingBalance: "-5000" }))).toHaveProperty(
      "openingBalance",
    );
  });

  it("allows an overdraft on a bank account", () => {
    expect(accountFormSchema.parse({ ...base, openingBalance: "-250" }).opening_balance_minor).toBe(-25_000);
  });

  it("rejects missing names, bad dates, unknown currencies and fractions of a paisa", () => {
    const errors = errorsOf(accountFormSchema.safeParse({ ...base, name: " ", openingBalanceDate: "2026-02-30", currency: "XYZ" }));
    expect(Object.keys(errors).sort()).toEqual(["currency", "name", "openingBalanceDate"]);
    expect(errorsOf(accountFormSchema.safeParse({ ...base, openingBalance: "10.005" }))).toHaveProperty("openingBalance");
  });
});

describe("income form", () => {
  const base = { name: "Acme Pvt Ltd", incomeType: "salary", netAmount: "28,000", frequency: "monthly", nextExpectedDate: "2027-01-01" };

  it("records a monthly salary with its next date", () => {
    expect(incomeFormSchema.parse(base)).toMatchObject({
      source_name: "Acme Pvt Ltd",
      net_amount_minor: 2_800_000,
      payroll_frequency: "monthly",
      next_expected_date: "2027-01-01",
      schedule_config: {},
      default_account_id: null,
    });
  });

  it("needs a next date for scheduled pay", () => {
    expect(errorsOf(incomeFormSchema.safeParse({ ...base, nextExpectedDate: "" }))).toHaveProperty("nextExpectedDate");
  });

  it("stores twice-monthly pay days in order and needs two different days", () => {
    const twice = { ...base, frequency: "twice_monthly", nextExpectedDate: "", payDay1: "25", payDay2: "10" };
    expect(incomeFormSchema.parse(twice)).toMatchObject({ schedule_config: { payDays: [10, 25] }, next_expected_date: null });
    expect(errorsOf(incomeFormSchema.safeParse({ ...twice, payDay2: "25" }))).toHaveProperty("payDay2");
    expect(errorsOf(incomeFormSchema.safeParse({ ...twice, payDay1: "32" }))).toHaveProperty("payDay1");
  });

  it("needs an interval for a custom schedule", () => {
    expect(incomeFormSchema.parse({ ...base, frequency: "custom", intervalUnit: "week", intervalCount: "3" }).schedule_config).toEqual({
      interval: { unit: "week", count: 3 },
    });
    expect(errorsOf(incomeFormSchema.safeParse({ ...base, frequency: "custom" }))).toHaveProperty("intervalCount");
  });

  it("keeps irregular income unscheduled", () => {
    expect(incomeFormSchema.parse({ ...base, frequency: "irregular" }).next_expected_date).toBeNull();
  });

  it("checks gross minus deductions equals take-home", () => {
    expect(incomeFormSchema.parse({ ...base, grossAmount: "32,000", deductions: "4,000" })).toMatchObject({
      gross_amount_minor: 3_200_000,
      deduction_amount_minor: 400_000,
    });
    expect(errorsOf(incomeFormSchema.safeParse({ ...base, grossAmount: "32,000", deductions: "3,000" }))).toHaveProperty("deductions");
  });

  it("accepts 'none' or a well-formed id for the paying account, and nothing else", () => {
    expect(incomeFormSchema.parse({ ...base, defaultAccountId: "none" }).default_account_id).toBeNull();
    // Sample ids pass the form so the preview can explain; the database only accepts UUIDs.
    expect(incomeFormSchema.parse({ ...base, defaultAccountId: "acc-1" }).default_account_id).toBe("acc-1");
    expect(errorsOf(incomeFormSchema.safeParse({ ...base, defaultAccountId: "acc 1'; drop" }))).toHaveProperty("defaultAccountId");
  });
});

describe("commitment form", () => {
  const base = { title: "Rent", kind: "rent", amount: "6,700", frequency: "monthly", nextDueDate: "2027-01-05" };

  it("records an expense rule", () => {
    expect(commitmentFormSchema.parse(base)).toEqual({
      title: "Rent",
      commitment_kind: "rent",
      amount_minor: 670_000,
      transaction_type: "expense",
      frequency: "monthly",
      interval_config: {},
      next_due_date: "2027-01-05",
      end_date: null,
    });
  });

  it("refuses zero, an end before the start, and a custom rule without an interval", () => {
    expect(errorsOf(commitmentFormSchema.safeParse({ ...base, amount: "0" }))).toHaveProperty("amount");
    expect(errorsOf(commitmentFormSchema.safeParse({ ...base, endDate: "2026-12-01" }))).toHaveProperty("endDate");
    expect(errorsOf(commitmentFormSchema.safeParse({ ...base, frequency: "custom" }))).toHaveProperty("intervalCount");
    expect(commitmentFormSchema.parse({ ...base, frequency: "custom", intervalUnit: "month", intervalCount: "2" }).interval_config).toEqual(
      {
        interval: { unit: "month", count: 2 },
      },
    );
  });
});

describe("goal form", () => {
  const base = {
    name: "Emergency fund",
    category: "emergency_fund",
    target: "50,000",
    saved: "15,000",
    targetDate: "2027-12-28",
    priority: "high",
  };

  it("records the target and what is already saved", () => {
    expect(goalFormSchema.parse(base)).toMatchObject({ target_amount_minor: 5_000_000, current_amount_minor: 1_500_000, status: "active" });
  });

  it("marks a goal already reached as achieved and treats blank saved as zero", () => {
    expect(goalFormSchema.parse({ ...base, saved: "50,000" }).status).toBe("achieved");
    expect(goalFormSchema.parse({ ...base, saved: "", targetDate: "" })).toMatchObject({ current_amount_minor: 0, target_date: null });
  });
});

describe("auth forms", () => {
  it("requires 10+ characters with upper, lower and a digit", () => {
    expect(passwordField.safeParse("Abcdefghi1").success).toBe(true);
    const weak = passwordField.safeParse("abc");
    expect(weak.success).toBe(false);
    expect(weak.error?.issues[0]?.message).toBe("Password needs: at least 10 characters, an uppercase letter, a number");
  });

  it("normalises emails and checks the sign-up fields", () => {
    expect(signInSchema.parse({ email: "  Priya@Example.COM ", password: "x" }).email).toBe("priya@example.com");
    expect(Object.keys(errorsOf(signUpSchema.safeParse({ fullName: "", email: "nope", password: "short" }))).sort()).toEqual([
      "email",
      "fullName",
      "password",
    ]);
    expect(forgotPasswordSchema.safeParse({ email: "a@b.co" }).success).toBe(true);
  });

  it("needs the new password typed twice", () => {
    expect(errorsOf(newPasswordSchema.safeParse({ password: "Abcdefghi1", confirm: "Abcdefghi2" }))).toEqual({
      confirm: "The passwords don't match",
    });
  });
});

describe("profile and preferences", () => {
  it("validates timezones against the runtime's list", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(
      errorsOf(
        profileBasicsSchema.safeParse({
          fullName: "Priya",
          currency: "INR",
          timezone: "Mars/Olympus",
          defaultPeriod: "this-month",
          fiscalYearStartMonth: 4,
        }),
      ),
    ).toHaveProperty("timezone");
  });

  it("accepts the fiscal year month as text from a select", () => {
    const parsed = preferencesSchema.parse({
      currency: "INR",
      timezone: "Asia/Kolkata",
      dateFormat: "DD/MM/YYYY",
      numberFormat: "en-IN",
      defaultPeriod: "financial-year",
      fiscalYearStartMonth: "4",
    });
    expect(parsed.fiscalYearStartMonth).toBe(4);
    expect(preferencesSchema.safeParse({ ...parsed, fiscalYearStartMonth: 13 }).success).toBe(false);
  });

  it("refuses to switch AI on without consent", () => {
    const on = { enabled: true, consent: false, provider: "anthropic", retention: "30_days" } as const;
    expect(errorsOf(aiPreferencesSchema.safeParse(on))).toHaveProperty("consent");
    expect(aiPreferencesSchema.safeParse({ ...on, consent: true }).success).toBe(true);
    expect(aiPreferencesSchema.safeParse({ ...on, enabled: false }).success).toBe(true);
  });
});

describe("ids", () => {
  it("accepts only UUIDs", () => {
    expect(uuidString.safeParse("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa").success).toBe(true);
    expect(uuidString.safeParse("1; drop table").success).toBe(false);
    expect(optionalUuid.parse(undefined)).toBeNull();
  });
});
