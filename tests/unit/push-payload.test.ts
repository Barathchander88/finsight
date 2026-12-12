import { describe, expect, it } from "vitest";
import { MAX_SEPARATE, payloadsFor, pushPathFor, testPayload } from "@/lib/push/payload";

const alert = (n: number, link: string | null = "/recurring") => ({
  id: `id-${n}`,
  title: `Alert ${n}`,
  body: `Body ${n}`,
  link,
});

describe("push payloads", () => {
  it("sends nothing when there is nothing new", () => {
    expect(payloadsFor([])).toEqual([]);
  });

  it("sends up to three alerts separately, each opening its own page", () => {
    const out = payloadsFor([alert(1), alert(2, "/budgets"), alert(3, null)]);
    expect(out).toHaveLength(MAX_SEPARATE);
    expect(out[0]).toEqual({ title: "Alert 1", body: "Body 1", url: "/recurring", tag: "finsight-id-1" });
    expect(out[1]!.url).toBe("/budgets");
    expect(out[2]!.url).toBe("/overview");
  });

  it("folds four or more into one summary", () => {
    const out = payloadsFor([alert(1), alert(2), alert(3), alert(4), alert(5)]);
    expect(out).toEqual([
      { title: "5 new FinSight alerts", body: "Alert 1 · Alert 2 and 3 more", url: "/overview", tag: "finsight-summary" },
    ]);
  });

  it("never lets a notification open another site", () => {
    expect(pushPathFor("https://evil.example")).toBe("/overview");
    expect(pushPathFor("//evil.example/x")).toBe("/overview");
    expect(pushPathFor("/goals?id=1")).toBe("/goals?id=1");
    expect(pushPathFor(undefined)).toBe("/overview");
  });

  it("trims long text to what a lock screen shows", () => {
    const [p] = payloadsFor([{ id: "x", title: "t".repeat(300), body: "b".repeat(900), link: "/" }]);
    expect(p!.title).toHaveLength(120);
    expect(p!.body).toHaveLength(240);
  });

  it("has a test message that opens Settings", () => {
    expect(testPayload()).toMatchObject({ url: "/settings", tag: "finsight-test" });
  });
});
