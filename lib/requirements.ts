import { ELIGIBILITY } from "@/lib/eligibility";
import { looksLikeInstruction } from "@/lib/untrusted";

// What counts as a job requirement. Used when a post is read, and again on
// saved analyses, so jobs added before a rule existed don't turn
// application steps ("include pineapple in your email") into skill gaps.

/**
 * Safety net for the rule above: drops items that are clearly application
 * steps or working arrangements even if the model includes them, because
 * nothing on a CV can prove them and they would count as unfair gaps.
 */
const NOT_A_REQUIREMENT = [
  /take[- ]?home|assignment|test task|coding challenge/i,
  /\b(include|mention|add|put)\b.*\b(email|subject|application|cover letter|message)\b/i,
  /\bcover letter\b|\bapply\b|\bapplication\b|\bsubmit\b|\bdisclos/i,
  /\bfull[- ]?time\b|\bpart[- ]?time\b|\bwork(ing)? remotely\b|\btime ?zones?\b|\boverlap\b|\bwork(ing)? hours\b/i,
  /\bonboard quickly\b|\bwithout supervision\b|\bself[- ]?starter\b|\bteam player\b/i,
];

/**
 * Legal eligibility always counts, even inside a sentence that also mentions
 * a time zone ("authorised to work in the US and live in a US time zone").
 * Found by the Day 23 eval: the time-zone rule was dropping these.
 */
export function isRealRequirement(item: string): boolean {
  // Text aimed at AI tools is never a requirement, eligibility words or not.
  if (looksLikeInstruction(item)) return false;
  if (ELIGIBILITY.test(item)) return true;
  return !NOT_A_REQUIREMENT.some((pattern) => pattern.test(item));
}

/** Evidence for real requirements only (older analyses may hold others). */
export function realEvidence<T extends { requirement: string }>(
  evidence: T[],
): T[] {
  return evidence.filter((e) => isRealRequirement(e.requirement));
}
