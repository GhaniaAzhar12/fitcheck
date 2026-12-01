import { describe, expect, test } from "bun:test";

import { isOnboarded, minReposFor, nextStep } from "./onboarding";

describe("onboarding", () => {
  test("a CV plus repos, or a CV alone by choice, finishes Set up", () => {
    expect(isOnboarded({ cvText: "CV", repos: ["a/b"] })).toBe(true);
    expect(isOnboarded({ cvText: "CV", repos: [], cvOnly: true })).toBe(true);
    expect(isOnboarded({ cvText: "CV", repos: [] })).toBe(false);
    expect(isOnboarded({ cvText: null, repos: [], cvOnly: true })).toBe(false);
    expect(isOnboarded(null)).toBe(false);
  });

  test("nextStep skips the repo step once the CV-only choice is made", () => {
    expect(nextStep(null)).toBe(1);
    expect(nextStep({ cvText: "CV", repos: [] })).toBe(2);
    expect(nextStep({ cvText: "CV", repos: [], cvOnly: true })).toBe(3);
    expect(nextStep({ cvText: "CV", repos: ["a/b"] })).toBe(3);
  });

  test("minReposFor never asks for more repos than exist", () => {
    expect(minReposFor(10)).toBe(3);
    expect(minReposFor(2)).toBe(2);
    expect(minReposFor(0)).toBe(1);
  });
});
