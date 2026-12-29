import { test, expect } from "@playwright/test";
test("two screens, holds, member payment, recovery and queue", async ({
  page: p,
  browser,
  baseURL,
}) => {
  const chef = await browser.newPage({ baseURL });
  const click = (name, page = p) =>
    page
      .getByRole("button", { name, exact: true })
      .first()
      .click({ timeout: 6000 });
  async function login(page, user, pass) {
    await page.goto("/");
    await page.getByLabel("Identifiant").fill(user);
    await page.getByLabel("Mot de passe").fill(pass);
    await click("Continuer", page);
  }
  await login(chef, "chef", "Demo-cuisine1");
  await login(p, "caisse", "Demo-caisse1");
  await expect(
    p.getByRole("heading", { name: "Caisse", exact: true }),
  ).toBeVisible();
  if (await p.getByText("Ouvrir la caisse").isVisible()) {
    await p.getByLabel(/Fond/).fill("200");
    await click("Ouvrir");
  }
  const api = async (page = p) => await (await page.request.get("/api")).json();
  const before = await api();
  expect(before.demo).toBe(true);
  const count = before.board.length;
  for (let name of ["A", "B"]) {
    await p
      .getByRole("button", { name: /Eau 50 cl/ })
      .first()
      .click();
    await p.getByRole("button", { name: /Ajouter au panier/ }).click();
    await click("Garder");
    await p.getByLabel("Nom du panier").fill(name);
    await click("Mettre en attente");
    await expect(p.getByLabel("Nom du panier")).toHaveCount(0);
  }
  await p.reload();
  for (let name of ["A", "B"]) {
    await p.getByText(/En attente ·/).click();
    await p
      .getByText(name + " · 1 lignes")
      .first()
      .click();
    p.once("dialog", (d) => d.accept());
    await click("Vider");
  }
  expect((await api()).board.length).toBe(count);
  await p.getByText("Tacos poulet").first().click();
  await p.getByRole("button", { name: /Ajouter au panier/ }).click();
  await p
    .getByRole("button", { name: /Eau 50 cl/ })
    .first()
    .click();
  await p.getByRole("button", { name: /Ajouter au panier/ }).click();
  await click("Associer un membre");
  await p.getByPlaceholder("Code ou téléphone").fill("S000");
  await click("Rechercher");
  await click("Associer au panier");
  await expect(p.getByRole("heading", { name: "35,00 DH" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Encaisser" })).toBeInViewport({
    ratio: 1,
  });
  await p.screenshot({ path: "test-results/checkout.png" });
  await click("Encaisser");
  await click("50");
  await expect(p.getByText("À rendre 15,00 DH")).toBeVisible();
  await p.route(
    "**/api/pay",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await p.getByText("Valider espèces").dblclick();
  await expect(chef.locator("article")).toHaveCount(count + 1, {
    timeout: 3000,
  });
  await p.reload();
  await p.getByText(/Vérifier l’opération/).click();
  await expect(p.getByText(/Points \+35/)).toBeVisible();
  await p.evaluate(() => {
    window.print = () => {};
  });
  await click("Ticket");
  await p.emulateMedia({ media: "print" });
  await expect(p.locator("#paper")).toContainText("35,00 DH");
  await p.pdf({ path: "test-results/ticket.pdf", preferCSSPageSize: true });
  await p.emulateMedia({ media: "screen" });
  await click("Fermer");
  await click("Tickets");
  await p.locator("main button").first().click();
  await click("Ticket");
  await expect(p.locator("#paper")).toContainText("DUPLICATA");
  await click("Bon cuisine");
  await expect(p.locator("#paper")).not.toContainText("DH");
  await click("Fermer");
  await p.locator("aside button").filter({ hasText: "Caisse" }).first().click();
  expect((await api()).board.length).toBe(count + 1);
  const data = await api(chef);
  expect(data.tickets).toBeUndefined();
  expect(JSON.stringify(data.board)).not.toMatch(/price|member|phone|total/);
  for (let op of ["refund", "lookup", "reports"])
    expect(
      (
        await chef.request.post("/api/" + op, {
          headers: { "X-CSRF-TOKEN": data.csrf },
          data: {},
        })
      ).status(),
    ).toBe(403);
  for (let i = 0; i < 2; i++) {
    await p
      .getByRole("button", { name: /Eau 50 cl/ })
      .first()
      .click();
    await p.getByRole("button", { name: /Ajouter au panier/ }).click();
    await click("Encaisser");
    await click("Exact");
    await click("Valider espèces");
    await expect(p.getByText("Bon cuisine")).toBeVisible();
    await click("Fermer");
  }
  await expect(chef.locator("article")).toHaveCount(count + 3, {
    timeout: 3000,
  });
  await chef.close();
});
test("owner screens and offline cart", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Identifiant").fill("patron");
  await page.getByLabel("Mot de passe").fill("Demo-patron1");
  await page.getByText("Continuer").click();
  await page.getByText("Tacos poulet").first().click();
  await page.getByRole("button", { name: /Ajouter au panier/ }).click();
  await page.context().setOffline(true);
  await expect(page.getByText(/Serveur déconnecté/)).toBeVisible();
  await expect(page.getByText("Encaisser")).toBeDisabled();
  await page.context().setOffline(false);
  await expect(page.getByText(/Serveur déconnecté/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "30,00 DH" })).toBeVisible();
  for (const label of [
    "Carte",
    "Stock",
    "Rapports",
    "Journal",
    "Équipe",
    "Clôture",
  ]) {
    await page.locator("aside").getByText(label, { exact: true }).click();
    await expect(page.locator("main h1").first()).toContainText(label);
  }
});
test("photo checkout, multiple extras, separate configurations and editing", async ({
  page: p,
}) => {
  await p.goto("/");
  await p.getByLabel("Identifiant").fill("caisse");
  await p.getByLabel("Mot de passe").fill("Demo-caisse1");
  await p.getByText("Continuer").click();
  const taco = p.getByRole("button", { name: /Tacos poulet/ }).first();
  await taco.waitFor();
  const api = async () => await (await p.request.get("/api")).json();
  expect((await api()).demo).toBe(true);
  if (await p.getByText("Ouvrir la caisse").isVisible()) {
    await p.getByLabel(/Fond/).fill("200");
    await p.getByRole("button", { name: "Ouvrir" }).click();
  }
  await taco.click();
  const d = p.getByRole("dialog");
  await expect(d.getByRole("checkbox")).toHaveCount(17);
  for (const name of ["Fromage", "Extra sauce", "Extra frites"])
    await d.getByRole("checkbox", { name, exact: true }).check();
  await d.getByRole("button", { name: "Augmenter la quantité" }).click();
  await expect(d.getByText("78,00 DH")).toBeInViewport();
  await expect
    .poll(() =>
      d
        .locator("img")
        .evaluateAll(
          (images) => images.filter((img: any) => img.naturalWidth > 0).length,
        ),
    )
    .toBeGreaterThanOrEqual(4);
  await p.screenshot({ path: "test-results/options.png" });
  await d.getByLabel("Note cuisine").fill("Sauce à part");
  await d.getByText("Ajouter au panier").click();
  await taco.click();
  await expect(d.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await d.getByText("Ajouter au panier").click();
  await expect(p.getByRole("heading", { name: "108,00 DH" })).toBeVisible();
  await p
    .getByRole("button", { name: "Modifier Tacos poulet" })
    .first()
    .click();
  await expect(d.getByLabel("Note cuisine")).toHaveValue("Sauce à part");
  await d.getByRole("checkbox", { name: "Extra sauce" }).uncheck();
  await d.getByText("Enregistrer").click();
  await expect(p.getByRole("heading", { name: "104,00 DH" })).toBeVisible();
  await p.setViewportSize({ width: 1366, height: 850 });
  await p.screenshot({ path: "test-results/menu.png" });
  await p.getByText("Encaisser").click();
  await expect(p.getByText("À payer 104,00 DH")).toBeVisible();
  await p.getByText("Exact", { exact: true }).click();
  await p.getByText("Valider espèces").click();
  await expect(p.getByText("Bon cuisine")).toBeVisible();
  const q = (await api()).board.at(-1);
  expect(q.lines[0].options).toEqual([
    "Sauce maison",
    "Fromage",
    "Extra frites",
  ]);
  expect(q.lines[1].options).toEqual(["Sauce maison", "Sans fromage"]);
  expect(q.lines[0].note).toBe("Sauce à part");
});

test("mixed taco, crispy burger, drink temperature and exclusive sauces", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 880 });
  await p.goto("/");
  await p.getByLabel("Identifiant").fill("caisse");
  await p.getByLabel("Mot de passe").fill("Demo-caisse1");
  await p.getByText("Continuer").click();
  const button = (name) => p.getByRole("button", { name }).first();
  const d = p.getByRole("dialog");
  const choice = (name) => d.getByRole("checkbox", { name, exact: true });
  const add = () => d.getByText("Ajouter au panier").click();
  await expect(p.locator('button[aria-haspopup="dialog"]')).toHaveCount(22);
  await expect
    .poll(() =>
      p
        .locator('button[aria-haspopup="dialog"] img')
        .evaluateAll(
          (imgs) => imgs.filter((x: any) => x.naturalWidth > 0).length,
        ),
    )
    .toBe(22);
  await p.screenshot({ path: "test-results/full-menu.png" });
  await button(/Tacos mixte/).click();
  await choice("Algérienne").check();
  await expect(choice("Sauce maison")).not.toBeChecked();
  await choice("Biggy").check();
  await expect(choice("Barbecue")).toBeDisabled();
  await choice("Sans sauce").check();
  await expect(choice("Biggy")).not.toBeChecked();
  await expect(choice("Extra sauce")).toBeDisabled();
  await choice("Biggy").check();
  await choice("Barbecue").check();
  await choice("Sauce fromagère").check();
  await p.setViewportSize({ width: 1024, height: 768 });
  await expect(d.getByText("44,00 DH", { exact: true })).toBeInViewport();
  await p.screenshot({ path: "test-results/full-options.png" });
  await add();
  await button(/Burger poulet crispy/).click();
  await choice("Algérienne").check();
  await choice("Double cheddar").check();
  await add();
  await button(/^Boissons$/).click();
  await expect(p.locator('button[aria-haspopup="dialog"]')).toHaveCount(14);
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.screenshot({ path: "test-results/drinks.png" });
  await button(/Coca-Cola Zéro/).click();
  await choice("Température ambiante").check();
  await add();
  await p.getByText("Encaisser").click();
  await expect(p.getByText("À payer 94,00 DH")).toBeVisible();
  await expect(
    p.getByText("Coca-Cola Zéro · 33 cl", { exact: false }).first(),
  ).toBeVisible();
});
