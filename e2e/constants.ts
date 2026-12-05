// Shared by the tests and the test-user script. No imports, so Playwright
// can load it without the app's server code.

export const TEST_USER = {
  id: "e2e-test-user",
  name: "E2E Tester",
  email: "e2e-tester@fitcheck.test",
} as const;

/** A job the test user has already saved and analysed (for the extension). */
export const SAVED_JOB = {
  url: "http://localhost:3005/__fixtures/saved-job",
  title: "Platform Engineer",
  company: "Kitepay",
  score: 78,
} as const;

/** A second user, deleted by the "Delete my account" test. */
export const DELETE_USER = {
  id: "e2e-delete-user",
  name: "E2E Leaver",
  email: "e2e-leaver@fitcheck.test",
} as const;
export const DELETE_AUTH_FILE = "e2e/.auth/delete-user.json";

/** Where the signed-in browser state is saved for the tests to reuse. */
export const AUTH_FILE = "e2e/.auth/user.json";
