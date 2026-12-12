/**
 * Ask FinSight: understanding a question — normalising, typos, synonyms,
 * Tanglish/Hinglish words, names from the user's records, amounts, percents
 * and intent scoring. Sample records, today 11 Dec 2026.
 */
import { describe, expect, it } from "vitest";
import { understand } from "@/lib/assistant/engine";
import { buildVocabulary, findEntities, parseAmountFilter, parsePercentBp, payeeName } from "@/lib/assistant/entities";
import { editDistance, normalise, sameWord, typoBudget } from "@/lib/assistant/text";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";

const w = demoWorkspace("2026-12-11" as IsoDate);
const vocab = buildVocabulary(w);
const intentOf = (q: string) => understand(q, w, vocab).intent;
const names = (q: string) => findEntities(normalise(q), vocab).map((e) => `${e.kind}:${e.name}`);

describe("normalising", () => {
  it("lowercases, keeps amounts whole and maps Tanglish/Hinglish words", () => {
    expect(normalise("How much did I spend on FOOD?")).toBe("how much did i spent on food");
    expect(normalise("₹5,000.50")).toContain("5,000.50");
    expect(normalise("evlo selavu this month")).toBe("how much spent this month");
    expect(normalise("kitna kharcha hua")).toContain("how much spent");
    expect(normalise("sambalam eppo varum")).toContain("salary");
  });
});

describe("typo tolerance", () => {
  it("measures edits with adjacent swaps as one", () => {
    expect(editDistance("food", "fodo")).toBe(1);
    expect(editDistance("groceries", "grocereis")).toBe(1);
    expect(editDistance("rent", "rant")).toBe(1);
    expect(editDistance("abc", "xyz", 2)).toBeGreaterThan(2);
  });

  it("allows 1 typo from 4 letters and 2 from 8", () => {
    expect(typoBudget("gas")).toBe(0);
    expect(typoBudget("rent")).toBe(1);
    expect(typoBudget("restaurant")).toBe(2);
    expect(sameWord("restaurent", "restaurant")).toBe(true);
    expect(sameWord("resturent", "restaurant")).toBe(true);
    expect(sameWord("car", "cab")).toBe(false);
    expect(sameWord("groceries", "grocery")).toBe(true);
  });
});

describe("names from the user's records", () => {
  it("finds categories, accounts, goals and debts, typos included", () => {
    expect(names("restaurent")).toContain("category:Restaurant");
    expect(names("primary bank balance")).toContain("account:Primary Bank");
    expect(names("new laptp")).toContain("goal:New laptop");
    expect(names("credit card")).toContain("debt:Credit Card");
  });

  it("falls back to everyday synonyms only for words no name claimed", () => {
    const swiggy = findEntities(normalise("swiggy"), vocab);
    expect(swiggy[0]?.name).toBe("Ordering food");
    expect(swiggy[0]?.viaSynonym).toBe(true);
    expect(names("medicines")[0]).toMatch(/^category:/);
  });

  it("finds payees from transaction descriptions and names them readably", () => {
    expect(names("netflix")).toContain("merchant:Netflix");
    expect(payeeName("UPI/NETFLIX COM/412360000002/Pay")).toBe("Netflix");
    expect(payeeName("Rent · Flat 4B")).toBe("Rent · Flat 4B");
  });

  it("doesn't take question words like 'income' for a partly matching name", () => {
    expect(names("income last 3 months")).not.toContain("category:Other income");
    expect(names("other income")).toContain("category:Other income");
  });
});

describe("amounts and percents", () => {
  it("reads rupees, k, lakh, L and crore as paise", () => {
    expect(parseAmountFilter(normalise("over ₹5,000"))).toEqual({ minor: 500_000, comparison: "over" });
    expect(parseAmountFilter(normalise("under 2k"))).toEqual({ minor: 200_000, comparison: "under" });
    expect(parseAmountFilter(normalise("1.5 lakh"))?.minor).toBe(15_000_000);
    expect(parseAmountFilter(normalise("2L"))?.minor).toBe(20_000_000);
    expect(parseAmountFilter(normalise("1 crore"))?.minor).toBe(1_000_000_000);
    expect(parseAmountFilter(normalise("rs 499"))).toEqual({ minor: 49_900, comparison: null });
    expect(parseAmountFilter(normalise("nothing here"))).toBeNull();
  });

  it("reads percents and fractions as basis points", () => {
    expect(parsePercentBp("cut 20%")).toBe(2000);
    expect(parsePercentBp("by 12.5 percent")).toBe(1250);
    expect(parsePercentBp("by half")).toBe(5000);
    expect(parsePercentBp("by a quarter")).toBe(2500);
    expect(parsePercentBp("by a fifth")).toBe(2000);
    expect(parsePercentBp("by a third")).toBe(3333);
    expect(parsePercentBp("no number")).toBeNull();
  });
});

describe("intent scoring", () => {
  it.each([
    ["How much did I spend on food this month?", "spend"],
    ["evlo selavu this month", "spend"],
    ["How much did I earn in November?", "income"],
    ["What's my savings rate?", "savings"],
    ["Compare this month with last month", "compare"],
    ["Is my food spending going up?", "trend"],
    ["Where does most of my money go?", "top"],
    ["Anything unusual this month?", "unusual"],
    ["Show my expenses over ₹5,000", "find"],
    ["How am I doing on my budgets?", "budgets"],
    ["What bills are coming up?", "bills"],
    ["How much do my subscriptions cost?", "subscriptions"],
    ["When is my next salary due?", "pay"],
    ["How much cash do I have?", "cash"],
    ["What will my balance be in 30 days?", "outlook"],
    ["How are my goals going?", "goals"],
    ["When will I reach New laptop?", "goal-when"],
    ["How much do I owe?", "debts"],
    ["When will my credit card be cleared if I pay ₹2,000 a month?", "debt-payoff"],
    ["What if I cut food by 20%?", "what-if"],
    ["Can I afford ₹15,000?", "afford"],
    ["How are my investments doing?", "investments"],
    ["What can you do?", "help"],
  ])("%s → %s", (q, intent) => {
    expect(intentOf(q)).toBe(intent);
  });

  it("keeps spending questions about a named month as spending", () => {
    expect(intentOf("how much did I spend on subscriptions in october")).toBe("spend");
  });

  it("finds nothing in a question about something else", () => {
    expect(intentOf("tell me a joke about penguins")).toBeNull();
  });
});
