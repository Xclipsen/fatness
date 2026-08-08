import { describe, expect, it } from "vitest";
import { isExactIdOrder } from "../src/modules/trainingPlan/order.js";

describe("isExactIdOrder", () => {
  it("accepts every owned id exactly once in any order", () => {
    expect(isExactIdOrder(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
  });

  it("rejects missing, duplicate, and foreign ids", () => {
    expect(isExactIdOrder(["a", "b"], ["a"])).toBe(false);
    expect(isExactIdOrder(["a", "b"], ["a", "a"])).toBe(false);
    expect(isExactIdOrder(["a", "b"], ["a", "foreign"])).toBe(false);
  });
});
