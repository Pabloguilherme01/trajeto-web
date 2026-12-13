import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as XLSX from "xlsx";
import { ANP_WEEKLY_PRICE_PAGE_URL, syncAguasLindasAnpPrices } from "./sync-anp-prices-aguas-lindas.mjs";

const PAGE = ANP_WEEKLY_PRICE_PAGE_URL;
const OLDER = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/arquivos-precos/arquivos-lpc/2026/revendas_lpc_2026-10-04_2026-10-10.xlsx";
const CURRENT = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/arquivos-precos/arquivos-lpc/2026/revendas_lpc_2026_11_22-2026_11_28.xlsx";
const HTML = `<a href="${OLDER}">old</a><a href="https://www.gov.br/anp/resumo_semanal_lpc_2026_11_22-2026_11_28.xlsx">summary</a><a href="${CURRENT}">new</a>`;

function connectionReset() {
  const cause = new Error("read ECONNRESET");
  cause.code = "ECONNRESET";
  cause.errno = -104;
  cause.syscall = "read";
  const error = new TypeError("fetch failed");
  error.cause = cause;
  return error;
}

function workbookBytes() {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["CNPJ", "RAZÃO SOCIAL", "MUNICÍPIO", "ESTADO", "PRODUTO", "PREÇO DE REVENDA", "DATA DA COLETA"],
    ["02316635000128", "AUTO POSTO", "ÁGUAS LINDAS DE GOIÁS", "GO", "GASOLINA COMUM", 6.79, "28/11/2026"],
    ["02316635000128", "AUTO POSTO", "GOIÂNIA", "GO", "GASOLINA COMUM", 6.1, "28/11/2026"],
    ["00000000000000", "AUTO POSTO", "ÁGUAS LINDAS DE GOIÁS", "GO", "ETANOL", 4.5, "28/11/2026"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "revendas");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" });
}

async function withSnapshot(previous) {
  const dir = await mkdtemp(path.join(tmpdir(), "anp-prices-"));
  const file = path.join(dir, "aguas-lindas-anp-precos.json");
  const output = pathToFileURL(file);
  if (previous !== undefined) await writeFile(file, JSON.stringify(previous));
  const warnings = [];
  const logs = [];
  const logger = {
    warn: message => warnings.push(String(message)),
    log: message => logs.push(String(message)),
  };
  return {
    dir,
    file,
    output,
    warnings,
    logs,
    logger,
    async cleanup() { await rm(dir, { recursive: true, force: true }); },
  };
}

const quietNetwork = { attempts: 3, timeoutMs: 50, sleep: async () => {} };

test("uses the current ANP weekly prices page", () => {
  assert.equal(PAGE, "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/arquivos-precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas");
});

test("preserves the previous snapshot when gov.br resets the connection", async () => {
  const previous = {
    source: "ANP",
    referencePeriod: "27/09/2026 a 03/10/2026",
    data: [{ cnpj: "02316635000128", salePrice: 6.79 }],
  };
  const fixture = await withSnapshot(previous);
  try {
    const result = await syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async () => { throw connectionReset(); },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    });
    assert.deepEqual(result, { preserved: true });
    assert.equal(await readFile(fixture.file, "utf8"), JSON.stringify(previous));
    const warning = JSON.parse(fixture.warnings[0]);
    assert.equal(warning.warning, "Fonte de preços da ANP indisponível; snapshot anterior preservado.");
    assert.match(warning.error, /TypeError: fetch failed ECONNRESET/);
    assert.equal(warning.previousRows, 1);
    assert.equal(warning.referencePeriod, "27/09/2026 a 03/10/2026");
    assert.match(fixture.logs[0], /^::warning::Fonte de preços da ANP indisponível; snapshot anterior preservado \(27\/09\/2026 a 03\/10\/2026, 1 linhas\)\.$/);
  } finally {
    await fixture.cleanup();
  }
});

test("retries a reset and publishes the newest underscore-dated week", async () => {
  const fixture = await withSnapshot({ source: "ANP", referencePeriod: "antigo", data: [{ cnpj: "1" }] });
  const bytes = workbookBytes();
  const calls = [];
  try {
    const result = await syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async url => {
        calls.push(String(url));
        if (calls.length === 1) throw connectionReset();
        if (calls.length === 2) return { ok: true, status: 200, url: PAGE, text: async () => HTML };
        assert.equal(String(url), CURRENT);
        return { ok: true, status: 200, url: CURRENT, arrayBuffer: async () => bytes };
      },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    });
    assert.equal(result.preserved, false);
    assert.equal(result.referencePeriod, "22/11/2026 a 28/11/2026");
    assert.equal(result.totalRows, 1);
    assert.equal(result.totalStations, 1);
    assert.equal(result.sourceUrl, CURRENT);
    const snapshot = JSON.parse(await readFile(fixture.file, "utf8"));
    assert.equal(snapshot.data[0].cnpj, "02316635000128");
    assert.equal(snapshot.data[0].productKey, "gasolina-comum");
    assert.equal(snapshot.data[0].municipio, "ÁGUAS LINDAS DE GOIÁS");
    assert.equal(fixture.warnings.length, 0);
    assert.equal(calls.length, 3);
  } finally {
    await fixture.cleanup();
  }
});

test("fails on an unexpected HTTP status without replacing or retrying the snapshot", async () => {
  const previous = { source: "ANP", referencePeriod: "27/09/2026 a 03/10/2026", data: [{ cnpj: "02316635000128" }] };
  const fixture = await withSnapshot(previous);
  let calls = 0;
  try {
    await assert.rejects(() => syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async () => {
        calls += 1;
        return { ok: false, status: 404, url: PAGE };
      },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    }), /ANP preços HTTP 404/);
    assert.equal(calls, 1);
    assert.deepEqual(fixture.warnings, []);
    assert.equal(await readFile(fixture.file, "utf8"), JSON.stringify(previous));
  } finally {
    await fixture.cleanup();
  }
});

test("fails when the workbook status is unexpected after the page loads", async () => {
  const previous = { source: "ANP", data: [{ cnpj: "02316635000128" }], referencePeriod: "27/09/2026 a 03/10/2026" };
  const fixture = await withSnapshot(previous);
  const calls = [];
  try {
    await assert.rejects(() => syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async url => {
        calls.push(String(url));
        if (calls.length === 1) return { ok: true, status: 200, url: PAGE, text: async () => HTML };
        return { ok: false, status: 503, url: CURRENT };
      },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    }), /Planilha ANP HTTP 503/);
    assert.deepEqual(calls, [PAGE, CURRENT]);
    assert.deepEqual(fixture.warnings, []);
    assert.equal(await readFile(fixture.file, "utf8"), JSON.stringify(previous));
  } finally {
    await fixture.cleanup();
  }
});

test("fails when the page has no verifiable workbook", async () => {
  const fixture = await withSnapshot({ source: "ANP", data: [], referencePeriod: null });
  try {
    await assert.rejects(() => syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async () => ({ ok: true, status: 200, url: PAGE, text: async () => "<p>sem planilha</p>" }),
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    }), /período verificável/);
    assert.deepEqual(fixture.warnings, []);
  } finally {
    await fixture.cleanup();
  }
});

test("fails when the workbook header is not the reseller layout", async () => {
  const previous = { source: "ANP", referencePeriod: "27/09/2026 a 03/10/2026", data: [{ cnpj: "02316635000128" }] };
  const fixture = await withSnapshot(previous);
  const sheet = XLSX.utils.aoa_to_sheet([["MUNICÍPIO", "ESTADO", "PRODUTO", "PREÇO MÉDIO"]]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "resumo");
  const bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  try {
    await assert.rejects(() => syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async url => String(url) === PAGE
        ? { ok: true, status: 200, url: PAGE, text: async () => HTML }
        : { ok: true, status: 200, url: CURRENT, arrayBuffer: async () => bytes },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    }), /snapshot preservado/);
    assert.equal(await readFile(fixture.file, "utf8"), JSON.stringify(previous));
    assert.deepEqual(fixture.warnings, []);
  } finally {
    await fixture.cleanup();
  }
});

test("fails when the network drops and there is no previous snapshot", async () => {
  const fixture = await withSnapshot(undefined);
  try {
    await assert.rejects(() => syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async () => { throw connectionReset(); },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    }), error => error instanceof TypeError && /fetch failed/.test(error.message));
    assert.deepEqual(fixture.warnings, []);
  } finally {
    await fixture.cleanup();
  }
});

test("preserves a snapshot when the workbook download resets after the page loads", async () => {
  const previous = { source: "ANP", referencePeriod: "04/10/2026 a 10/10/2026", data: [{ cnpj: "02316635000128" }] };
  const fixture = await withSnapshot(previous);
  let workbookAttempts = 0;
  try {
    const result = await syncAguasLindasAnpPrices({
      ...quietNetwork,
      fetchImpl: async url => {
        if (String(url) === PAGE) return { ok: true, status: 200, url: PAGE, text: async () => HTML };
        workbookAttempts += 1;
        throw connectionReset();
      },
      output: fixture.output,
      pageUrl: PAGE,
      logger: fixture.logger,
    });
    assert.deepEqual(result, { preserved: true });
    assert.equal(workbookAttempts, 3);
    assert.equal(await readFile(fixture.file, "utf8"), JSON.stringify(previous));
    assert.match(fixture.warnings[0], /snapshot anterior preservado/);
  } finally {
    await fixture.cleanup();
  }
});
