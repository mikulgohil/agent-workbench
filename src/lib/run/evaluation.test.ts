import { describe, expect, it } from "vitest";
import { cases, evaluate } from "../../../public/review/cases.mjs";
import { readFileSync } from "node:fs";

describe("checkout examples", () => {
  it("reproduces the published results including the missed case", () => {
    const report = evaluate();
    expect(report).toEqual(JSON.parse(readFileSync("docs/evaluation.json", "utf8")));
    expect(report).toMatchObject({ basicCaught: 3, fullCaught: 11, seeded: 12, falseAlarms: 0, controls: 3 });
    const refund = cases[2];
    const escaped = refund.mutants[3][1];
    if (typeof escaped !== "function") throw new Error("Expected a refund function");
    expect(escaped(30001)).toBe(30000);
    expect(refund.expected(30001)).toBe(22000);
  });
  it("matches the independent price rule at each slider position", () => {
    for (const c of cases) {
      for (let offset = -100; offset <= 100; offset++) {
        const n = c.threshold + offset;
        expect(c.fixed(n)).toBe(c.expected(n));
      }
    }
  });
});
