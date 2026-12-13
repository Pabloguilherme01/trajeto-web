import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as XLSX from "xlsx";
import { selectWeeklyPriceSource, isAguasLindasPriceRow, findWeeklyPriceHeader, normalizeAnpCnpj, isTransientGovFetchError } from "./anp-price-source.mjs";

const PAGE_URL = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/arquivos-precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas";
const OUTPUT = new URL("../client/public/data/aguas-lindas-anp-precos.json", import.meta.url);
const FETCH_ATTEMPTS = 3;
const FETCH_TIMEOUT_MS = 20_000;

const norm = value => String(value ?? "").trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function normalizeProduct(value) {
  const key = norm(value);
  if (key.includes("gasolina comum") || key === "gasolina") return "gasolina-comum";
  if (key.includes("gasolina aditivada")) return "gasolina-aditivada";
  if (key.includes("etanol")) return "etanol";
  if (key.includes("diesel s10")) return "diesel-s10";
  if (key.includes("diesel s500")) return "diesel-s500";
  if (key.includes("glp") || key.includes("13 kg") || key.includes("p13")) return "glp-p13";
  if (key.includes("gnv") || key.includes("gas natural")) return "gnv";
  return "outro";
}

function unitFor(productKey) {
  if (productKey === "glp-p13") return "13kg";
  if (productKey === "gnv") return "m3";
  return "L";
}

function parseNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
  const text = String(value ?? "").trim().replace(/R\$\s*/gi, "").replace(/\./g, "").replace(",", ".");
  const number = Number(text);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function pick(row, aliases) {
  const keys = Object.keys(row);
  const wanted = aliases.map(norm);
  const key = keys.find(candidate => {
    const normalized = norm(candidate);
    return wanted.some(alias => normalized === alias || normalized.includes(alias));
  });
  return key ? row[key] : null;
}

function dateToIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  const br = text.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})$/);
  return br ? br[3] + "-" + br[2] + "-" + br[1] : text || null;
}

function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function describeFetchError(error) {
  const code = error?.cause?.code ?? error?.code;
  const text = String(error);
  return code && !text.includes(String(code)) ? text + " " + code : text;
}

async function fetchGov(url, headers, label, options) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const wait = options.sleep ?? sleep;
  const attempts = options.attempts ?? FETCH_ATTEMPTS;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(label + " HTTP " + response.status);
      return response;
    } catch (error) {
      lastError = error;
      if (!isTransientGovFetchError(error) || attempt === attempts) throw error;
      await wait(400 * attempt);
    }
  }
  throw lastError;
}

async function preservePreviousSnapshot(error, options) {
  const readFileImpl = options.readFileImpl ?? readFile;
  const output = options.output ?? OUTPUT;
  const logger = options.logger ?? console;
  let previous;
  try {
    previous = JSON.parse(await readFileImpl(output, "utf8"));
  } catch {
    throw error;
  }
  if (previous?.source !== "ANP" || !Array.isArray(previous.data)) throw error;
  const described = describeFetchError(error);
  logger.warn(JSON.stringify({
    warning: "Fonte de preços da ANP indisponível; snapshot anterior preservado.",
    error: described,
    previousRows: previous.data.length,
    referencePeriod: previous.referencePeriod ?? null,
    output: output.pathname,
  }));
  logger.log("::warning::Fonte de preços da ANP indisponível; snapshot anterior preservado (" + (previous.referencePeriod ?? "sem período") + ", " + previous.data.length + " linhas).");
}

export async function syncAguasLindasAnpPrices(options = {}) {
  const output = options.output ?? OUTPUT;
  const pageUrl = options.pageUrl ?? PAGE_URL;
  const mkdirImpl = options.mkdirImpl ?? mkdir;
  const writeFileImpl = options.writeFileImpl ?? writeFile;
  const readFileImpl = options.readFileImpl ?? readFile;
  const logger = options.logger ?? console;

  let referencePeriod;
  let sourceUrl;
  let workbookBytes;
  try {
    const pageResponse = await fetchGov(pageUrl, { "user-agent": "Trajeto-ANP-Price-Sync/1.0", accept: "text/html" }, "ANP preços", options);
    const html = await pageResponse.text();
    ({ referencePeriod, sourceUrl } = selectWeeklyPriceSource(html, pageResponse.url || pageUrl));
    const workbookResponse = await fetchGov(sourceUrl, { "user-agent": "Trajeto-ANP-Price-Sync/1.0", accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" }, "Planilha ANP", options);
    workbookBytes = new Uint8Array(await workbookResponse.arrayBuffer());
  } catch (error) {
    if (!isTransientGovFetchError(error)) throw error;
    await preservePreviousSnapshot(error, { ...options, readFileImpl, output, logger });
    return { preserved: true };
  }

  const workbook = XLSX.read(workbookBytes, { type: "array", cellDates: true });

  const outputRows = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
    const headerRow = findWeeklyPriceHeader(matrix);
    const rows = XLSX.utils.sheet_to_json(sheet, { range: headerRow, defval: null, raw: true });
    for (const row of rows) {
      const cnpj = normalizeAnpCnpj(pick(row, ["cnpj"]));
      const uf = String(pick(row, ["uf", "estado"]) ?? "").trim().toUpperCase();
      const municipality = String(pick(row, ["municipio", "município", "municipio do posto"]) ?? "").trim();
      if (cnpj.length !== 14 || !isAguasLindasPriceRow(uf, municipality)) continue;

      const product = String(pick(row, ["produto", "combustivel", "combustível"]) ?? "").trim();
      const price = parseNumber(pick(row, ["preco de revenda", "preco revenda", "preço de revenda", "valor de venda", "preco"]));
      if (!product || price == null) continue;

      const productKey = normalizeProduct(product);
      const collectionDate = dateToIso(pick(row, ["data da coleta", "data coleta", "data coleta preço"]));
      outputRows.push({
        cnpj,
        razaoSocial: String(pick(row, ["razao social", "razão social", "razão"]) ?? "").trim() || null,
        endereco: String(pick(row, ["endereco", "endereço", "logradouro"]) ?? "").trim() || null,
        bairro: String(pick(row, ["bairro"]) ?? "").trim() || null,
        municipio: municipality || null,
        uf: "GO",
        produto: product,
        productKey,
        salePrice: price,
        unit: unitFor(productKey),
        collectionDate,
        referencePeriod,
        source: "ANP",
      });
    }
  }

  const deduped = new Map();
  for (const record of outputRows) {
    const key = [record.cnpj, record.productKey, record.collectionDate ?? referencePeriod].join("|");
    if (!deduped.has(key)) deduped.set(key, record);
  }
  const data = [...deduped.values()];

  if (!data.length) {
    await mkdirImpl(new URL("./", output), { recursive: true });
    const emptySnapshot = {
      source: "ANP",
      sourceUrl,
      retrievedAt: new Date().toISOString(),
      referencePeriod,
      totalRows: 0,
      totalStations: 0,
      data: [],
      warning: "A fonte semanal foi acessada, mas nenhum registro municipal foi reconhecido. Não exibir preço como atual."
    };

    try {
      const previous = JSON.parse(await readFileImpl(output, "utf8"));
      const sameEmptySnapshot =
        previous?.source === "ANP" &&
        previous?.sourceUrl === sourceUrl &&
        previous?.referencePeriod === referencePeriod &&
        previous?.totalRows === 0 &&
        previous?.totalStations === 0 &&
        Array.isArray(previous?.data) &&
        previous.data.length === 0;

      if (sameEmptySnapshot) {
        logger.warn(JSON.stringify({
          warning: "Nenhum preço individual ANP reconhecido; snapshot vazio já está atualizado.",
          referencePeriod
        }));
        return { empty: true, unchanged: true };
      }
    } catch {}

    await writeFileImpl(output, JSON.stringify(emptySnapshot, null, 2) + "\n", "utf8");
    logger.warn(JSON.stringify({
      warning: "Nenhum preço individual ANP reconhecido; snapshot vazio materializado para impedir preço antigo como atual.",
      referencePeriod
    }));
    return { empty: true };
  }

  const snapshot = {
    source: "ANP",
    sourceUrl,
    retrievedAt: new Date().toISOString(),
    referencePeriod,
    totalRows: data.length,
    totalStations: new Set(data.map(item => item.cnpj)).size,
    data,
  };

  await mkdirImpl(new URL("./", output), { recursive: true });
  await writeFileImpl(output, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  logger.log(JSON.stringify({ referencePeriod, totalRows: data.length, totalStations: snapshot.totalStations, sourceUrl }));
  return { preserved: false, referencePeriod, totalRows: data.length, totalStations: snapshot.totalStations, sourceUrl };
}

export const ANP_WEEKLY_PRICE_PAGE_URL = PAGE_URL;

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await syncAguasLindasAnpPrices();
}
