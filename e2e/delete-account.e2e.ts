import { expect, test } from "@playwright/test";

import { DELETE_AUTH_FILE, DELETE_USER } from "./constants";

// Signed in as a second throwaway user, which this test deletes.
test.use({ storageState: DELETE_AUTH_FILE });

test("Delete my account asks to confirm, deletes it and signs you out", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page.getByText(`Hi, ${DELETE_USER.name}`)).toBeVisible();

  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Delete my account" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("delete");
  await confirm.click();

  await expect(page).toHaveURL("/");
  await expect(
    page.getByText("Your account and everything in it was deleted."),
  ).toBeVisible();
  // The session went with the account.
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/");
});
