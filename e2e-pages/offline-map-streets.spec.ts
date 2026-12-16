import { expect, test, type Page } from "@playwright/test";

 // Diagnostics only for failed tests. Never record GPS, query strings or URL parameters.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const state = await Promise.race([
    page.evaluate(async () => {
      const keys = await caches.keys();
      const dataCacheName = keys.find(key => key.endsWith("-data"));
      let mapPrepared = false;
      if (dataCacheName) {
        const dataCache = await caches.open(dataCacheName);
        mapPrepared = Boolean(await dataCache.match("/trajeto-web/data/aguas-lindas-city-atlas.json"));
      }
      const progress = document.querySelector<HTMLProgressElement>('progress[aria-label="Arquivos preparados para uso offline"]');
      const readinessText = document.querySelector('[aria-labelledby="offline-readiness-title"] [role="status"]')?.textContent?.trim();
      return {
        serviceWorkerControlled: Boolean(navigator.serviceWorker.controller),
        registrationReady: Boolean((await navigator.serviceWorker.getRegistration())?.active),
        offlineReadyLabelVisible: Boolean(document.body?.textContent?.includes("Pronto para usar sem internet neste aparelho.")),
        offlineStatusLabel: readinessText ?? null, // App status only; no coordinates or searches.
        download: progress ? { completed: progress.value, total: progress.max } : null,
        cacheCount: keys.length,
        mapPrepared,
      };
    }).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 1500)),
  ]);
  const snapshot = {
    test: testInfo.title,
    project: testInfo.project.name,
    pathname: new URL(page.url()).pathname,
    browserClosed: page.isClosed(),
    ...(state ?? { browserStateUnavailable: true }),
  };
  console.log("[pages-offline-diagnostic]", JSON.stringify(snapshot));
  await testInfo.attach("offline-failure-state", {
    body: JSON.stringify(snapshot),
    contentType: "application/json",
  });
});


async function waitForMapPackage(page: Page) {
  await expect.poll(() => page.evaluate(async () => {
    const key = (await caches.keys()).find(key => key.endsWith("-data"));
    if (!key) return false;
    const cache = await caches.open(key);
    const responses = await Promise.all(["aguas-lindas-offline-map.json", "aguas-lindas-city-atlas.json"].map(
      name => cache.match("/trajeto-web/data/" + name),
    ));
    return responses.every(response => response?.ok && /json/i.test(response.headers.get("Content-Type") || ""));
  })).toBe(true);
}

test("Pages: city streets and controls survive an offline reload without external map requests", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("mapa");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller))
    )
    .toBe(true);
  // Online uses the tile map; confirm the fallback snapshots committed before airplane mode.
  await waitForMapPackage(page);
  await context.setOffline(true);
  const external: string[] = [];
  page.on("request", request => {
    if (/tile\.openstreetmap|nominatim|router\.project/.test(request.url()))
      external.push(request.url());
  });
  await page.reload();
  await expect(page.getByText(/Ruas locais disponíveis/)).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Mapa offline vetorial/ })
  ).toBeVisible();
  const map = page.getByRole("region", { name: "Explorar mapa offline" });
  const marker = page.getByRole("button", {
    name: "Selecionar UPA",
    exact: true,
  });
  const initial = await marker.getAttribute("style");
  await map.focus();
  await map.press("ArrowRight");
  await expect(marker).not.toHaveAttribute("style", initial!);
  await map.press("Home");
  await expect(marker).toHaveAttribute("style", initial!);
  const themeToggle = page.getByRole("button", { name: /Usar mapa (claro|escuro)/ });
  const initialThemePressed = await themeToggle.getAttribute("aria-pressed");
  await themeToggle.click();
  const toggledTheme = page.getByRole("button", { name: /Usar mapa (claro|escuro)/ });
  await expect(toggledTheme).not.toHaveAttribute("aria-pressed", initialThemePressed ?? "");
  await page.getByRole("button", { name: "Ampliar mapa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reduzir mapa", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Reduzir mapa", exact: true }).click();
  await page.getByRole("textbox", { name: "Buscar destino no mapa" }).fill("HEAL");
  await page.getByRole("button", { name: "Selecionar HEAL", exact: true }).click();
  await expect(page.getByText("HEAL", { exact: true }).last()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320);
  expect(external).toEqual([]);
});

test("Pages: calculate a new local trip after offline reload and resume online", async ({ page, context }) => {
  await page.goto("mapa");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await waitForMapPackage(page);
  await context.setOffline(true);
  await page.goto("planejar?origem=Prefeitura&destino=HEAL&experiencia=offline");
  await page.getByTestId("planner-primary-action").click();
  await expect(page.getByText(/Rota calculada no mapa viário offline salvo neste aparelho/)).toBeVisible();
  await expect(page.getByRole("img", { name: "Prévia offline da rota" })).toBeVisible();
  if (!(await page.getByRole("button", { name: "Iniciar acompanhamento", exact: true }).isVisible())) await page.locator("summary").filter({ hasText: /^Outros mapas, acompanhamento e offline/ }).click();
  await expect(page.getByRole("button", { name: "Iniciar acompanhamento", exact: true })).toBeVisible();
  await page.reload();
  await page.getByTestId("planner-primary-action").click();
  await expect(page.getByRole("img", { name: "Prévia offline da rota" })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("online", { exact: true }).first()).toBeVisible();
  if (!(await page.getByRole("button", { name: "Iniciar acompanhamento", exact: true }).isVisible())) await page.locator("summary").filter({ hasText: /^Outros mapas, acompanhamento e offline/ }).click();
  await expect(page.getByRole("button", { name: "Iniciar acompanhamento", exact: true })).toBeVisible();
});

test("Pages: selects both endpoints and calculates every travel mode from the offline catalog", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("mapa");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await waitForMapPackage(page);
  await context.setOffline(true);
  await page.goto("planejar?experiencia=offline");
  await page.locator("summary").filter({ hasText: "Escolher origem no catálogo" }).click();
  await page.getByRole("button", { name: "Escolher origem no catálogo local", exact: true }).click();
  await page.getByRole("textbox", { name: "Buscar origem local", exact: true }).fill("Avenida Brasília");
  await page.getByRole("list", { name: "Pontos locais para origem", exact: true }).getByRole("button").first().click();
  await page.locator("summary").filter({ hasText: "Escolher destino no catálogo" }).click();
  await page.getByRole("button", { name: "Escolher destino no catálogo local", exact: true }).click();
  await page.getByRole("textbox", { name: "Buscar destino local", exact: true }).fill("HEAL");
  await page.getByRole("list", { name: "Pontos locais para destino", exact: true }).getByRole("button").first().click();
  for (const mode of ["Carro", "A pé", "Bicicleta", "Transporte"]) {
    if (!await page.getByRole("button", { name: mode, exact: true }).isVisible()) await page.locator("summary").filter({ hasText: "Alterar viagem" }).click();
    await page.getByRole("button", { name: mode, exact: true }).click();
    await page.getByTestId("planner-primary-action").click();
    await expect(page.getByRole("img", { name: "Prévia offline da rota", exact: true })).toBeVisible();
    await expect(page.getByText(/^(Estimativa local|Rota viária offline)$/).first()).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("Pages: imported companies reload offline and plan all modes from their actual catalog coordinates", async ({ page, context }) => {
  // Complete preparation may take 65 seconds, followed by offline route checks.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await test.step("prepare offline package and confirm ready on Pages", async () => {
    const started = performance.now();
    let controlled: number | null = null;
    let stage = "navigation";
    let confirmed = false;
    try {
      await page.goto("ajuda");
      // The installation is asynchronous. Prepare only after this page is
      // controlled, just as the other Pages offline preparation test does.
      // This tests package recovery instead of racing the first installation.
      stage = "worker-ready";
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      stage = "worker-control";
      if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
        await page.reload({ waitUntil: "domcontentloaded" });
      }
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 20000 }).toBe(true);
      controlled = performance.now();
      stage = "preparation";
      await page.getByRole("button", { name: "Preparar acesso offline", exact: true }).click();
      stage = "offline-readiness";
      await expect(page.getByText("Pronto para usar sem internet neste aparelho.")).toBeVisible({ timeout: 65000 });
      stage = "business-readiness";
      await expect(page.getByText("Catálogo de empresas disponível offline neste aparelho.")).toBeVisible();
      confirmed = true;
      stage = "ready";
    } finally {
      // Includes UI latency. Keep timing available in CI even without trace artifacts.
      console.log("[pages-offline-timing]", JSON.stringify({
        stage,
        controlMs: controlled === null ? null : Math.round(controlled - started),
        preparationMs: controlled === null ? null : Math.round(performance.now() - controlled),
        confirmed,
      }));
    }
  });
  await page.goto("mapa");
  await page.getByRole("button", { name: "Explorar empresas", exact: true }).click();
  await expect(page.getByText(/21\.486 empresas do arquivo/)).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await waitForMapPackage(page);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Explorar empresas", exact: true }).click();
  await expect(page.getByText(/21\.486 empresas do arquivo/)).toBeVisible();
  await page.getByRole("textbox", { name: "Buscar destino no mapa" }).fill("42.115.689/0001-40");
  const card = page.getByRole("article").filter({ has: page.getByText("AMAG", { exact: true }) });
  await expect(card).toHaveCount(1);
  await expect(card.getByText(/Referência aproximada: Quadra/)).toBeVisible();
  await card.getByRole("link", { name: "Ir até aqui", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Escolher origem no catálogo" }).click();
  await page.getByRole("button", { name: "Escolher origem no catálogo local", exact: true }).click();
  await page.getByRole("textbox", { name: "Buscar origem local", exact: true }).fill("HEAL");
  await page.getByRole("list", { name: "Pontos locais para origem", exact: true }).getByRole("button").first().click();
  for (const mode of ["Carro", "A pé", "Bicicleta", "Transporte"]) {
    if (!await page.getByRole("button", { name: mode, exact: true }).isVisible()) await page.locator("summary").filter({ hasText: "Alterar viagem" }).click();
    await page.getByRole("button", { name: mode, exact: true }).click();
    await page.getByTestId("planner-primary-action").click();
    await expect(page.getByRole("img", { name: "Prévia offline da rota", exact: true })).toBeVisible();
    await expect(page.getByText(/^(Estimativa local|Rota viária offline)$/).first()).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await context.setOffline(false);
  await expect(page.getByText("online", { exact: true }).first()).toBeVisible();
});
