import { describe, expect, it } from "vitest";
import { shouldNeedReview } from "../../src/services/classification/confidenceGate";

describe("shouldNeedReview", () => {
  it("flags UNCLEAR regardless of confidence", () => {
    expect(shouldNeedReview("UNCLEAR", 0.99, 0.7)).toBe(true);
  });

  it("flags confidence below the threshold", () => {
    expect(shouldNeedReview("DELAYED", 0.5, 0.7)).toBe(true);
  });

  it("does not flag confidence at or above the threshold", () => {
    expect(shouldNeedReview("DELAYED", 0.7, 0.7)).toBe(false);
    expect(shouldNeedReview("EXCLUDED", 0.9, 0.7)).toBe(false);
  });
});
