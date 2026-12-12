import { describe, expect, it } from "vitest";
import { balanceAdjustmentSchema } from "@/lib/validation/accounts";
import { optionalRecordId, recordId } from "@/lib/validation/common";
import { categoryFormSchema, idListSchema, transactionFormSchema, transferFormSchema } from "@/lib/validation/ledger";

const UUID = "3f0b8a52-6a1e-4c55-9b1f-2a7c1d9e8f10";
const UUID2 = "7c2d4e6f-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const base = { type: "expense", title: " Groceries ", amount: "1,250.50", date: "2026-12-11", accountId: UUID, status: "posted" } as const;

describe("transaction form", () => {
  it("turns text into paise and a direction", () => {
    const v = transactionFormSchema.parse({ ...base, categoryId: UUID2, paymentMethod: "upi", tags: "Food, food ,weekly", notes: "", reference: "" });
    expect(v).toMatchObject({ title: "Groceries", amountMinor: 125_050, direction: -1, paymentMethod: "upi", tags: ["food", "weekly"], notes: null, reference: null });
  });

  it("income and refunds add money; adjustments need a direction and drop the category", () => {
    expect(transactionFormSchema.parse({ ...base, type: "income" }).direction).toBe(1);
    expect(transactionFormSchema.parse({ ...base, type: "refund", paymentMethod: "none" }).paymentMethod).toBeNull();
    expect(transactionFormSchema.safeParse({ ...base, type: "adjustment" }).success).toBe(false);
    const up = transactionFormSchema.parse({ ...base, type: "adjustment", direction: "increase", categoryId: UUID2 });
    expect(up).toMatchObject({ direction: 1, categoryId: null });
    expect(transactionFormSchema.parse({ ...base, type: "adjustment", direction: "decrease" }).direction).toBe(-1);
  });

  it("refuses zero, a blank title, too many or too-long tags", () => {
    expect(transactionFormSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, title: "  " }).success).toBe(false);
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`).join(",");
    expect(transactionFormSchema.safeParse({ ...base, tags: many }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, tags: "x".repeat(41) }).success).toBe(false);
  });
});

describe("transfer form", () => {
  it("needs two different accounts and defaults the title", () => {
    const v = transferFormSchema.parse({ fromAccountId: UUID, toAccountId: UUID2, amount: "500", date: "2026-12-11", status: "posted" });
    expect(v).toMatchObject({ amountMinor: 50_000, title: "Transfer", notes: null });
    expect(transferFormSchema.safeParse({ fromAccountId: UUID, toAccountId: UUID, amount: "500", date: "2026-12-11", status: "posted" }).success).toBe(false);
  });
});

describe("ids, bulk lists and categories", () => {
  it("form ids accept UUIDs and sample ids but not other text", () => {
    expect(recordId.safeParse(UUID).success).toBe(true);
    expect(recordId.safeParse("acc-primary").success).toBe(true);
    expect(recordId.safeParse("acc primary").success).toBe(false);
    expect(optionalRecordId.parse(undefined)).toBeNull();
    expect(optionalRecordId.parse("none")).toBeNull();
    expect(optionalRecordId.safeParse("<script>").success).toBe(false);
  });

  it("bulk actions take 1–500 real UUIDs", () => {
    expect(idListSchema.safeParse([UUID]).success).toBe(true);
    expect(idListSchema.safeParse([]).success).toBe(false);
    expect(idListSchema.safeParse(["acc-primary"]).success).toBe(false);
    expect(idListSchema.safeParse(Array.from({ length: 501 }, () => UUID)).success).toBe(false);
  });

  it("categories need a name and a hex colour when given", () => {
    expect(categoryFormSchema.parse({ name: "Pets", type: "expense" })).toMatchObject({ parentId: null, colour: null });
    expect(categoryFormSchema.safeParse({ name: "Pets", type: "expense", colour: "red" }).success).toBe(false);
    expect(categoryFormSchema.safeParse({ name: "", type: "expense" }).success).toBe(false);
  });
});

describe("balance adjustment", () => {
  it("allows a negative balance (overdraft) and refuses junk", () => {
    expect(balanceAdjustmentSchema.parse({ accountId: UUID, actualBalance: "-1,000", date: "2026-12-11" }).actualBalance).toBe(-100_000);
    expect(balanceAdjustmentSchema.safeParse({ accountId: UUID, actualBalance: "abc", date: "2026-12-11" }).success).toBe(false);
  });
});
