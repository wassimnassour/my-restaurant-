import { test, expect } from "@playwright/test";

test("phone registration, local and international lookup, association", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Identifiant").fill("caisse");
  await page.getByLabel("Mot de passe").fill("Demo-caisse1");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Continuer");
  await expect(page.getByLabel("Téléphone fidélité")).toBeVisible();
  expect((await (await page.request.get("/api")).json()).demo).toBe(true);
  const number = "06" + Date.now().toString().slice(-8);
  const field = page.getByLabel("Téléphone fidélité");
  await field.fill(number);
  await field.press("Enter");
  await expect(page.getByLabel("Téléphone facultatif")).toHaveValue(number);
  await page.getByLabel("Nom facultatif").fill("Nora");
  await page.getByLabel("Accord du client").check();
  await click("Inscrire");
  await expect(page.getByText("Imprimer carte QR")).toBeVisible();
  await click("Fermer");
  await field.fill("+212 " + number.slice(1));
  await click("Chercher le numéro");
  await expect(
    page.getByRole("heading", { name: /Nora .*0 pts/ }),
  ).toBeVisible();
  await expect(page.getByText("Imprimer carte QR")).toHaveCount(0);
  await click("Associer au panier");
  await expect(
    page.getByRole("button", { name: "Nora · 0 pts" }),
  ).toBeVisible();
});
