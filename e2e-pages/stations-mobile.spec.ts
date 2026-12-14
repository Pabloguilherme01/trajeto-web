import { expect, test } from "@playwright/test";

// These tests control the tile provider. A service worker can bypass Playwright
// request interception; offline package behavior is covered in the other specs.
test.use({ serviceWorkers: "block" });

test("Pages: station map and directory are usable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // Keep this layout test independent of the tile provider's availability.
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64"),
  }));
  await page.goto("mapa/postos", { waitUntil: "domcontentloaded" });
  const map = page.locator("#aguas-lindas-map");
  const picker = map.getByRole("button", { name: "Escolher posto no mapa" });
  await expect(picker).toBeVisible();
  await expect(map.getByText(/\d+ posicionados · \d+ sem coordenada/)).toBeVisible();
  await picker.click();
  const search = page.getByRole("combobox", { name: "Pesquisar lugares no mapa" });
  await expect(search).toBeFocused();
  await expect.poll(() => page.getByRole("listbox", { name: "Resultados de lugares" }).getByRole("option").count()).toBeGreaterThan(1);
  const option = page.getByRole("listbox", { name: "Resultados de lugares" }).getByRole("option").last();
  const station = { name: (await option.locator(".font-bold").textContent())! };
  await search.fill("zzzz-inexistente");
  await expect(page.getByRole("listbox", { name: "Resultados de lugares" }).getByRole("option")).toHaveCount(0);
  await search.fill("");
  const panel = page.locator('[data-slot="popover-content"]');
  expect((await panel.boundingBox())!.height).toBeLessThan(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("listbox", { name: "Resultados de lugares" }).getByRole("option").last().click();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/mapa\/postos/);
  const marker = map.getByRole("button", { name: "Abrir " + station.name, exact: true });
  await expect(marker).toHaveAttribute("aria-pressed", "true");
  const box = await marker.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await marker.click({ trial: true });
  await expect(map.locator("p").filter({ hasText: station.name })).toBeVisible();
  const directory = page.getByRole("textbox", { name: "Buscar postos" });
  await directory.scrollIntoViewIfNeeded();
  expect(await directory.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await directory.fill("zzzz-inexistente");
  await directory.press("Enter");
  await expect(page.getByRole("button", { name: /Mostrar mais \d+ postos/ })).toHaveCount(0);
  await directory.fill("postos");
  await directory.press("Enter");
  const card = page.locator("article[id^='posto-']").first();
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole("heading")).toBeVisible();
  expect(await card.evaluate(el => {
    const texts = [...el.querySelectorAll("p, span, button, a")].filter(item => item.textContent?.trim());
    return Math.min(...texts.map(item => parseFloat(getComputedStyle(item).fontSize)));
  })).toBeGreaterThanOrEqual(12);
  const layout = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    overflowing: [...document.querySelectorAll("main input, main select, main section, main button")]
      .filter(el => el.getBoundingClientRect().right > innerWidth)
      .map(el => ({ tag: el.tagName, text: el.textContent?.slice(0, 80), right: el.getBoundingClientRect().right, classes: el.className })),
  }));
  expect(layout.width, JSON.stringify(layout.overflowing)).toBeLessThanOrEqual(320);
});

test("Pages: background failure keeps the offline picker and navigation touchable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("https://tile.openstreetmap.org/**", route => route.abort());
  await page.goto("mapa/postos", { waitUntil: "domcontentloaded" });
  const map = page.locator("#aguas-lindas-map");
  await expect(map.getByRole("img", { name: /Mapa offline vetorial/ })).toBeVisible();
  const picker = map.getByRole("button", { name: "Escolher posto no mapa offline" });
  await picker.click();
  const option = page.getByRole("listbox", { name: "Resultados de lugares" }).getByRole("option").last();
  const name = (await option.locator(".font-bold").textContent())!;
  await option.click();
  await expect(page).toHaveURL(/mapa\/postos/);
  await expect(map.locator("p").filter({ hasText: name })).toBeVisible();
  await map.getByRole("button", { name: "Navegar pelo Google Maps", exact: true }).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("Pages: saved station map does not clip its navigation card", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem("trajeto-mobile-station-favorites", JSON.stringify([
    { placeId: "fixture-saved", name: "Posto salvo de teste", address: "Endereço de teste", lat: -15.7545, lng: -48.2816, openingHours: [] },
  ])));
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64"),
  }));
  await page.goto("postos?salvos=1", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Abrir mapa", exact: true }).click();
  const picker = page.getByRole("button", { name: "Escolher posto no mapa" });
  await expect(picker).toBeVisible();
  await page.getByRole("button", { name: "Google", exact: true }).click({ trial: true });
});

test("Pages: station search uses compact cards and resets an empty query", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("postos?q=ponteio", { waitUntil: "domcontentloaded" });
  const card = page.locator("article[id^='posto-']").first();
  await expect(card.getByRole("heading")).toContainText(/ponteio/i);
  await expect(card.getByRole("link", { name: "Ir até aqui", exact: true })).toHaveAttribute("href", /planejar.*destino=/);
  await expect(card.getByRole("link", { name: /Abrir no (Google Maps|Waze|Apple Maps)/ })).toBeVisible();
  await card.getByText("Mais opções do posto").click();
  await expect(card.getByRole("link", { name: "Pesquisar este posto na web" })).toBeVisible();
  await expect(card.locator("details").filter({ hasText: "Sobre os dados deste posto" })).not.toHaveAttribute("open");
  await expect(page.locator("details").filter({ has: page.getByText("Fontes e referências adicionais", { exact: true }) })).not.toHaveAttribute("open");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Abrir mapa", exact: true }).click();
  await expect(page.locator("#aguas-lindas-map")).toBeVisible();
  await page.getByRole("button", { name: "Ocultar mapa", exact: true }).click();
  await expect(page.locator("#aguas-lindas-map")).toHaveCount(0);
  await page.goto("postos?q=zzzz-inexistente", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Nenhum posto encontrado com esses filtros.")).toBeVisible();
  await page.getByRole("button", { name: "Ver todos os postos", exact: true }).click();
  await expect(page.locator("article[id^='posto-']").first()).toBeVisible();
});


test("Pages: ANP identity enrichment survives formatted local CNPJ and fuel filters", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("postos?q=postos", { waitUntil: "domcontentloaded" });
  const fuel = page.getByRole("combobox", { name: "Filtrar por combustível" });
  await fuel.selectOption("etanol");
  await expect(page.locator("article[id^='posto-']").first()).toBeVisible();
  await expect(page.getByText("Nenhum posto encontrado com esses filtros.")).toHaveCount(0);
  await fuel.selectOption("diesel-s10");
  await expect(page.locator("article[id^='posto-']").first()).toBeVisible();
  await page.getByRole("textbox", { name: "Buscar postos" }).fill("Forquilha");
  await page.getByRole("textbox", { name: "Buscar postos" }).press("Enter");
  const card = page.locator("article[id^='posto-']").first();
  await expect(card).toContainText(/Forquilha/i);
  await expect(card).toContainText(/ANP/i);
  await expect(card.getByRole("link", { name: "Ir até aqui", exact: true })).toHaveAttribute("href", /-15\.6811689|-48\.2680336/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("Pages: price ordering is disabled when the ANP price snapshot is empty", async ({ page }) => {
  await page.route("**/data/aguas-lindas-anp-precos.json*", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      source: "ANP", retrievedAt: "2026-10-09T00:00:00.000Z",
      referencePeriod: "27/09/2026 a 03/10/2026", totalRows: 0, totalStations: 0,
      data: [], warning: "Nenhum registro municipal reconhecido nesta coleta.",
    }),
  }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("postos?q=postos", { waitUntil: "domcontentloaded" });
  const sort = page.getByRole("combobox", { name: "Ordenar diretório de postos" });
  await expect(sort.locator('option[value="price"]')).toBeDisabled();
  await expect(page.getByText(/Preço individual ANP indisponível nesta coleta/)).toBeVisible();
});


test("Pages: enriched station favorites survive reload without duplicate identity", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -15.6811689, longitude: -48.2680336 });
  await page.goto("postos?q=postos", { waitUntil: "domcontentloaded" });
  await page.getByRole("textbox", { name: "Buscar postos" }).fill("Forquilha");
  await page.getByRole("textbox", { name: "Buscar postos" }).press("Enter");
  const card = page.locator("article[id^='posto-']");
  await expect(card).toHaveCount(1);
  await card.getByRole("button", { name: "Salvar posto neste aparelho" }).click();
  await expect(card.getByRole("button", { name: "Remover posto dos salvos" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("textbox", { name: "Buscar postos" }).fill("Forquilha");
  await page.getByRole("textbox", { name: "Buscar postos" }).press("Enter");
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("button", { name: "Remover posto dos salvos" })).toBeVisible();
  await card.getByRole("button", { name: "Remover posto dos salvos" }).click();
  await expect(card.getByRole("button", { name: "Salvar posto neste aparelho" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("Pages: ficha associa CNPJ formatado à ANP e usa a mesma identidade dos favoritos", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const cnpj = "13902675000178";
  const snapshot = await (await page.request.get("data/aguas-lindas-anp.json")).json();
  const official = snapshot.data.find((row: { cnpj: string }) => row.cnpj === cnpj);
  expect(official).toBeTruthy();
  await page.goto("buscar?q=" + encodeURIComponent("13.902.675/0001-78"));
  await page.getByRole("button", { name: /Aguas Lindas Combustiveis/ }).click();
  await expect(page).toHaveURL(/local\/aguas-lindas-combustiveis/);
  const save = page.getByRole("button", { name: "Salvar local neste aparelho" });
  await expect(save).toBeEnabled();
  await expect(page.getByText("ANP", { exact: true })).toBeVisible();
  await expect(page.getByText("Invalid Date")).toHaveCount(0);
  const prices = await (await page.request.get("data/aguas-lindas-anp-precos.json")).json();
  const hasPrice = prices.data.some((row: { cnpj: string }) => row.cnpj === cnpj);
  if (hasPrice) {
    await expect(page.getByText(/Referência histórica ANP/)).toContainText(prices.referencePeriod);
    await expect(page.getByText(/Confirme o preço atual no posto/)).toBeVisible();
  }
  await page.evaluate(() => {
    window.open = url => {
      document.body.dataset.destination = new URL(String(url)).searchParams.get("destination") ?? "";
      return null;
    };
  });
  await page.getByRole("button", { name: "Google Maps", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-destination",
    Number(official.latitude) + "," + Number(official.longitude));
  await save.click();
  const favorite = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("trajeto-mobile-station-favorites") || "[]")[0]
  );
  expect(favorite).toMatchObject({
    placeId: "aguas-lindas:" + cnpj, lat: Number(official.latitude), lng: Number(official.longitude),
  });
  await page.route("**/aguas-lindas-anp-precos.json", route =>
    route.fulfill({ json: { ...prices, data: [], totalRows: 0, totalStations: 0 } }));
  await page.reload();
  await expect(page.getByText("Preço individual: não disponível.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remover local dos salvos" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
