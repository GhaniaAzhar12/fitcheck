import { describe, expect, test } from "bun:test";

import { withRetries } from "./ci";

describe("withRetries", () => {
  test("retries after each wait, then succeeds", async () => {
    let calls = 0;
    const result = await withRetries(
      async () => {
        calls++;
        if (calls < 3) throw new Error("503 model overloaded");
        return "ok";
      },
      { waits: [1, 1] },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  test("gives up after the last wait and throws the error", async () => {
    let calls = 0;
    await expect(
      withRetries(
        async () => {
          calls++;
          throw new Error("429 rate limited");
        },
        { waits: [1] },
      ),
    ).rejects.toThrow("429 rate limited");
    expect(calls).toBe(2);
  });
});
