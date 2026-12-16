import { expect, test } from "@playwright/test";

test("filtro de contato prioriza telefone no card mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=caps&recurso=contato", { waitUntil: "domcontentloaded" });
  const card = page.locator("#service-caps");
  const primaryActions = card.getByRole("group", { name: "Ações principais do serviço" });
  const phone = primaryActions.getByRole("link", { name: /Ligar/i });
  await expect(phone).toBeVisible();
  await expect(phone).toHaveAttribute("href", "tel:6136181559");
});

test("Ciretran sem telefone mantém o e-mail oficial e a ressalva de atendimento", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=detran", { waitUntil: "domcontentloaded" });
  const card = page.locator("#service-detran");
  await expect(card.getByRole("heading", { name: "Detran-GO · CNH, veículo e licenciamento" })).toBeVisible();
  await expect(card.locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(card.getByText(/lista a Ciretran de Águas Lindas sem telefone/)).toBeVisible();
  await card.locator("summary").filter({ hasText: "Mais opções" }).click();
  const email = card.getByRole("link", { name: "aguaslindasdegoiasciretran@detran.go.gov.br", exact: true });
  await expect(email).toBeVisible();
  await expect(email).toHaveAttribute("href", "mailto:aguaslindasdegoiasciretran@detran.go.gov.br");
});

test("filtro online expõe a ação digital principal no card", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=detran&recurso=online", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Detran-GO · CNH, veículo e licenciamento/i })).toBeVisible();
  const card = page.locator("article").filter({ hasText: "Detran-GO · CNH, veículo e licenciamento" });
  const primaryActions = card.getByRole("group", { name: "Ações principais do serviço" });
  await expect(primaryActions.getByRole("link", { name: /Abrir serviços digitais do Detran · online/i })).toBeVisible();
});

test("serviço apenas digital mostra ação online no topo sem filtro", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=editais%20cultura", { waitUntil: "domcontentloaded" });
  const card = page.locator("#service-editais-cultura");
  await expect(card.getByRole("heading", { name: "Editais e seleções públicas de cultura" })).toBeVisible();
  const primaryActions = card.getByRole("group", { name: "Ações principais do serviço" });
  await expect(primaryActions.getByRole("link", { name: /Consultar editais culturais · online/i })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("transporte escolar fica encontrável e sem rota presumida em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=transporte%20escolar", { waitUntil: "domcontentloaded" });

  const card = page.locator("#service-transporte-escolar-municipal");
  await expect(
    card.getByRole("heading", { name: "Transporte Escolar Municipal" })
  ).toBeVisible();
  await expect(card.getByRole("link", { name: /.*ligar para Transporte Escolar Municipal/i })).toBeVisible();
  await expect(card.getByText("Sem destino confirmado para rota neste catálogo.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("resumo de filtros mostra estado ativo no mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?categoria=saude&recurso=rota", { waitUntil: "domcontentloaded" });
  const summary = page.locator("#service-filters summary");
  await expect(summary).toContainText("Saúde · Rota");
});

test("busca de rotas prontas filtra destinos sem overflow em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });
  const routes = page.locator('section[aria-labelledby="ready-routes-title"]');
  const search = routes.getByRole("searchbox", { name: "Buscar rota pronta" });
  await search.fill("biblioteca");
  const libraryCard = routes.locator("article").filter({ hasText: "Biblioteca Municipal · Jardim Barragem II" });
  await expect(libraryCard).toBeVisible();
  await expect(libraryCard.getByRole("button", { name: /Planejar rota para Biblioteca Municipal/ })).toBeVisible();
  const organic = libraryCard.getByRole("button", { name: /^Organic · .* · abrir Biblioteca Municipal/ });
  await expect(organic).toBeVisible();
  await expect(organic).toContainText("Organic · carro");
  await expect(routes.getByRole("status")).toContainText("1 destinos neste filtro · 1 exibidos");
  await expect(routes.locator("article")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await routes.getByRole("button", { name: "Limpar busca de rotas" }).click();
  await expect(search).toHaveValue("");

  await search.fill("UPA");
  const upaCard = routes.locator("article").filter({ hasText: "UPA" }).first();
  await expect(upaCard.locator('[data-route-readiness="offline"]')).toHaveText(/Localizável offline/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("rotas prontas incluem serviços físicos novos sem overflow em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const routes = page.locator('section[aria-labelledby="ready-routes-title"]');
  const search = routes.getByRole("searchbox", { name: "Buscar rota pronta" });

  await search.fill("agricultura");
  const agriculture = routes.locator("article").filter({
    hasText: "Secretaria Municipal de Agricultura e Abastecimento",
  });
  await expect(agriculture).toBeVisible();
  await expect(
    agriculture.getByRole("button", {
      name: /^Organic · .* · abrir Secretaria Municipal de Agricultura e Abastecimento/i,
    })
  ).toBeVisible();

  await search.fill("cadastro unico");
  const cadunico = routes.locator("article").filter({
    hasText: "Cadastro Único / Bolsa Família",
  });
  await expect(cadunico).toBeVisible();
  await expect(cadunico.getByRole("button", { name: /Planejar rota para Cadastro Único/ })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("rotas prontas acompanham automaticamente o catálogo e excluem bases de emergência", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const routes = page.locator('section[aria-labelledby="ready-routes-title"]');
  const search = routes.getByRole("searchbox", { name: "Buscar rota pronta" });

  await search.fill("Ouvidoria SUS");
  const sus = routes.locator("article").filter({ hasText: "Ouvidoria SUS" });
  await expect(sus).toBeVisible();
  await expect(
    sus.getByRole("button", { name: /^Organic · .* · abrir Ouvidoria SUS/i })
  ).toBeVisible();

  await search.fill("SAMU");
  await expect(routes.locator("article")).toHaveCount(0);
  await expect(
    routes.getByText("Nenhuma rota pronta corresponde a esta busca neste grupo.")
  ).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("filtro Offline mostra apenas rotas resolvidas localmente em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });
  const routes = page.locator('section[aria-labelledby="ready-routes-title"]');
  const offline = routes.getByRole("button", { name: /Mostrar somente locais offline/ });
  await offline.click();
  await expect(offline).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Não garante que o percurso por ruas esteja salvo/)).toBeVisible();
  await expect(offline).toHaveAttribute("aria-describedby", "service-offline-location-note");
  await expect(routes.locator('[data-route-readiness="online"]')).toHaveCount(0);
  await routes.getByRole("searchbox", { name: "Buscar rota pronta" }).fill("UPA");
  await expect(routes.locator('[data-route-readiness="offline"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("ações principais ficam acessíveis e sem overflow em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const actions = page.getByRole("navigation", { name: "Ações principais da Central" });
  await expect(actions.getByRole("button", { name: "Buscar serviço" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Mapa da cidade" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Rotas prontas" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Localizar offline" })).toBeVisible();

  await actions.getByRole("button", { name: "Buscar serviço" }).click();
  await expect(page.getByRole("textbox", { name: "Buscar serviços públicos" })).toBeFocused();

  await actions.getByRole("button", { name: "Localizar offline" }).click();
  await expect(page.getByRole("button", { name: /Mostrar somente locais offline/ })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("resumo da Central abre filtros e rotas offline em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const summary = page.getByRole("group", { name: "Resumo da Central" });
  await summary.getByRole("button", { name: /^\d+ categorias · abrir filtros/ }).click();
  await expect(page.locator("#service-filters details")).toHaveJSProperty("open", true);

  await summary.getByRole("button", { name: /^\d+ locais offline · mostrar/ }).click();
  const offline = page.getByRole("button", { name: /Mostrar somente locais offline/ });
  await expect(offline).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#ready-routes")).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("resumo da Central fica visível e sem overflow em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const summary = page.getByRole("group", { name: "Resumo da Central" });
  await expect(summary).toBeVisible();
  await expect(summary.getByText("serviços oficiais", { exact: true })).toBeVisible();
  await expect(summary.getByText("categorias", { exact: true })).toBeVisible();
  await expect(summary.getByText("rotas prontas", { exact: true })).toBeVisible();
  await expect(summary.getByText("locais offline", { exact: true })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("descoberta inicial fica compacta sem esconder assuntos em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const topicsDisclosure = page.locator("details").filter({
    has: page.getByText(/Ver todos os assuntos/),
  });
  const allTopics = topicsDisclosure.getByText(/Ver todos os assuntos/);
  const transparencyCategory = topicsDisclosure.getByRole("button", {
    name: /Transparência e participação/,
  });
  await expect(allTopics).toBeVisible();
  await expect(transparencyCategory).not.toBeVisible();
  await allTopics.click();
  await expect(transparencyCategory).toBeVisible();

  const needsDisclosure = page.locator("details").filter({
    has: page.getByText(/Ver todas as situações/),
  });
  await needsDisclosure.getByText(/Ver todas as situações/).click();
  await expect(
    needsDisclosure.getByRole("button", { name: /Juventude e primeiro emprego/ })
  ).toBeVisible();

  const moreShortcuts = page.getByText(/Mais atalhos úteis/);
  await expect(moreShortcuts).toBeVisible();
  await moreShortcuts.click();
  await expect(page.getByRole("button", { name: /Transparência e SIC/ })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("categorias usam grade sem rolagem horizontal em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });
  await page.locator("#service-filters summary").click();
  const categories = page.getByRole("group", { name: "Categorias de serviços" });
  await expect(categories).toBeVisible();
  expect(await categories.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const sportCategory = categories.getByRole("button", { name: "Esporte e lazer", exact: true });
  await sportCategory.scrollIntoViewIfNeeded();
  await expect(sportCategory).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("modo do Organic Maps fica junto da área de mapa e funciona em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });

  const mapSection = page.locator("section").filter({ hasText: "Mapa e navegação offline" });
  const mode = mapSection.getByRole("combobox", { name: "Modo de navegação no Organic Maps" });
  await expect(mode).toBeVisible();
  await mode.selectOption("walk");
  await expect(mode).toHaveValue("walk");

  const filters = page.locator("#service-filters");
  await filters.locator("summary").click();
  await expect(
    filters.getByRole("combobox", { name: "Modo de navegação no Organic Maps" })
  ).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("card de serviço prioriza planejar e contato e mantém Organic Maps em mais opções", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?q=agricultura", { waitUntil: "domcontentloaded" });

  const card = page.locator("article").filter({
    hasText: "Secretaria Municipal de Agricultura e Abastecimento",
  });
  await expect(card.getByRole("button", { name: "Planejar rota" })).toBeVisible();
  await expect(card.getByRole("link", { name: /.*ligar para Secretaria Municipal de Agricultura/i })).toBeVisible();
  await expect(
    card.getByRole("button", { name: /Organic Maps .* abrir Secretaria Municipal de Agricultura e Abastecimento/i })
  ).toHaveCount(0);

  await card.getByText("Mais opções · navegar e compartilhar").click();
  await expect(
    card.getByRole("button", { name: /Organic Maps .* abrir Secretaria Municipal de Agricultura e Abastecimento/i })
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("categoria de óbitos fica utilizável e sem overflow em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/servicos?categoria=obitos", { waitUntil: "domcontentloaded" });

  await expect(
    page.getByRole("heading", { name: "Auxílio funeral · assistência social" })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Controle de óbitos e sepultamentos" })
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("central de serviços abre offline e filtra saúde", async ({ page }) => {
  await page.goto("/servicos", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Como podemos ajudar/i })).toBeVisible();
  await page.locator("#service-filters summary").click();
  await expect(page.getByRole("button", { name: "Saúde", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Saúde", exact: true }).click();
  await expect(page.getByRole("heading", { name: /UPA Mansões Odisseia/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Hospital Municipal Bom Jesus/i })).toBeVisible();
});

test("busca local oferece categorias prontas", async ({ page }) => {
  await page.goto("/buscar", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Encontre e vá\./i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Saúde", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Segurança", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Mais opções: postos, comércio e outras categorias" }).click();
  await expect(page.getByRole("button", { name: "Postos", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Segurança", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Educação", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Saúde", exact: true }).click();
  await expect(page).toHaveURL(/\/servicos\?categoria=saude/);
});

test("atalho público leva da home para serviços municipais", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("summary").filter({ hasText: "Explore a cidade" }).click();
  await page.getByRole("button", { name: "Saúde", exact: true }).click();
  await expect(page).toHaveURL(/\/servicos\?categoria=saude/);
  await expect(page.getByRole("heading", { name: /UPA Mansões Odisseia/i })).toBeVisible();
});
