// Derive the period from the selected file, never from an unrelated page heading.
export function selectWeeklyPriceSource(html, pageUrl) {
  const candidates = [];
  for (const match of String(html).matchAll(/href=["']([^"']+)["']/gi)) {
    let url;
    try { url = new URL(match[1].replace(/&amp;/g, "&"), pageUrl); }
    catch { continue; }
    if (url.protocol !== "https:" || url.hostname !== "www.gov.br") continue;
    let filename;
    try { filename = decodeURIComponent(url.pathname).split("/").find(part => /\.(xlsx?|xlsm)$/i.test(part)) ?? ""; }
    catch { continue; }
    if (!/\.(xlsx?|xlsm)$/i.test(filename) || !/posto|revend/i.test(filename)) continue;
    const dates = filename.match(/(\d{4}[-_]\d{2}[-_]\d{2})[-_](\d{4}[-_]\d{2}[-_]\d{2})/);
    if (!dates) continue;
    const start = dates[1].replace(/_/g, "-");
    const end = dates[2].replace(/_/g, "-");
    if ([start, end].some(date => !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) || start > end) continue;
    const format = date => date.split("-").reverse().join("/");
    candidates.push({ sourceUrl: url.href, referencePeriod: format(start) + " a " + format(end), end, start });
  }
  candidates.sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start));
  if (!candidates.length) throw new Error("Planilha semanal da ANP com período verificável não localizada na página.");
  const { sourceUrl, referencePeriod } = candidates[0];
  return { sourceUrl, referencePeriod };
}

export function isAguasLindasPriceRow(uf, municipality) {
  const normalized = String(municipality ?? "").trim().toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const state = String(uf ?? "").trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return (state === "go" || state === "goias") && normalized === "aguas lindas de goias";
}

export function findWeeklyPriceHeader(rows) {
  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const index = rows.findIndex(row => {
    const columns = row.map(normalize);
    return ["cnpj", "municipio", "estado", "produto", "preco de revenda"].every(column => columns.includes(column));
  });
  if (index < 0) throw new Error("Cabeçalho da planilha de revendas ANP não reconhecido; snapshot preservado.");
  return index;
}

export function normalizeAnpCnpj(value) {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value <= 0) return "";
    const text = String(value);
    return text.length <= 14 ? text.padStart(14, "0") : "";
  }
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length === 14 && /[1-9]/.test(digits) ? digits : "";
}

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_SOCKET_CLOSED",
]);

export function isTransientGovFetchError(error) {
  const seen = new Set();
  const pending = [error];
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (typeof current.code === "string" && TRANSIENT_NETWORK_CODES.has(current.code)) return true;
    if (current.name === "TimeoutError" || current.name === "AbortError") return true;
    if (current.cause) pending.push(current.cause);
    if (Array.isArray(current.errors)) pending.push(...current.errors);
  }
  return error instanceof TypeError && /fetch failed/i.test(String(error.message ?? ""));
}
