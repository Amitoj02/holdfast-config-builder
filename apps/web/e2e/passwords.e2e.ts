import type { Editor } from "./editor";
import { expect, test } from "./test";

const PASSWORD = "not-a-real-password-1";

async function typeAdminPassword(editor: Editor): Promise<void> {
  await editor.openServerSettings();
  await editor.page.getByLabel("Admin password", { exact: true }).fill(PASSWORD);
}

test("a password that was typed is in the file and nowhere else", async ({ editor, page }) => {
  await typeAdminPassword(editor);
  await expect(editor.undo).toHaveAccessibleName("Undo: set the admin password");
  await editor.command("View config");
  await expect(editor.line("server_admin_password")).toContainText("••••");
  await expect(page.getByText(PASSWORD)).toHaveCount(0);

  // Only the button next to the box shows it.
  const box = page.getByLabel("Admin password", { exact: true });
  await expect(box).toHaveAttribute("type", "password");
  await editor.button("Show the admin password").click();
  await expect(box).toHaveAttribute("type", "text");
  await editor.button("Hide the admin password").click();
  await expect(box).toHaveAttribute("type", "password");

  await editor.review();
  await editor.button("Set to 5 seconds").click();
  await expect(page.getByRole("listitem").filter({ hasText: "Whole server" })).toContainText(
    /admin password/i,
  );
  await expect(page.getByText(PASSWORD)).toHaveCount(0);
  const { text } = await editor.download("Download .txt");
  expect(text).toMatch(new RegExp(`^server_admin_password ${PASSWORD}$`, "m"));
  await expect(page.getByText(PASSWORD)).toHaveCount(0);
  const kept = await page.evaluate(() => [
    location.href,
    ...Object.values(localStorage),
    ...Object.values(sessionStorage),
  ]);
  expect(kept.join("\n")).not.toContain(PASSWORD);
});

test("nobody can log in with the placeholder of a password", async ({ editor }) => {
  await editor.review();
  await editor.button("Set to 5 seconds").click();
  const { text } = await editor.download("Download .txt");
  expect(text).toMatch(/^#server_admin_password <ADMIN_PASSWORD>$/m);
  expect(text).not.toMatch(/^server_admin_password/m);
});

test("a copy for somebody else has no passwords", async ({ editor }) => {
  await typeAdminPassword(editor);
  await editor.review();
  await editor.button("Set to 5 seconds").click();
  const { text } = await editor.download("Copy without passwords");
  expect(text).toMatch(/^#server_admin_password <ADMIN_PASSWORD>$/m);
  expect(text).not.toContain(PASSWORD);
});
