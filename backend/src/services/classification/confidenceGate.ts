import { ReplyClassification } from "../../integrations/claude/claudeClient";

/**
 * Extracted as a pure function (rather than inlined in applyClassification.ts)
 * specifically so it's unit-testable without mocking Prisma/Gmail/Claude —
 * this one line is the entire "never auto-apply a guess" policy (Step 3 §6).
 */
export function shouldNeedReview(category: ReplyClassification["category"], confidence: number, threshold: number): boolean {
  return category === "UNCLEAR" || confidence < threshold;
}
