import type { AnpPriceRecord, AnpPriceSnapshot } from "@shared/anpPrices";
import { idbGet, idbPut } from "@/lib/offlineDb";

const PRICE_URL = import.meta.env.BASE_URL + "data/aguas-lindas-anp-precos.json";
const PRICE_KEY = "trajeto-aguas-lindas-anp-precos-v1";

export type { AnpPriceRecord, AnpPriceSnapshot };

function isAnpPriceSnapshot(value: unknown): value is AnpPriceSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<AnpPriceSnapshot>;
  return snapshot.source === "ANP"
    && typeof snapshot.sourceUrl === "string"
    && typeof snapshot.retrievedAt === "string"
    && Number.isFinite(Date.parse(snapshot.retrievedAt))
    && typeof snapshot.referencePeriod === "string"
    && snapshot.referencePeriod.trim().length > 0
    && Array.isArray(snapshot.data)
    && snapshot.data.every(record => record && record.source === "ANP"
      && typeof record.cnpj === "string"
      && typeof record.produto === "string"
      && typeof record.productKey === "string"
      && typeof record.unit === "string"
      && typeof record.referencePeriod === "string"
      && Number.isFinite(record.salePrice) && record.salePrice > 0);
}

export async function loadAguasLindasAnpPrices(signal?: AbortSignal): Promise<AnpPriceSnapshot | null> {
  if (signal?.aborted) return null;
  try {
    const response = await fetch(PRICE_URL, { signal, cache: "no-store" });
    if (response.ok) {
      const snapshot: unknown = await response.json();
      if (signal?.aborted) return null;
      if (isAnpPriceSnapshot(snapshot)) {
        void idbPut("data", PRICE_KEY, snapshot);
        return snapshot;
      }
    }
  } catch {
    // Network and decoding failures share the same last-known-good fallback.
  }
  if (signal?.aborted) return null;
  const cached = await idbGet<unknown>("data", PRICE_KEY);
  return !signal?.aborted && isAnpPriceSnapshot(cached) ? cached : null;
}

export function indexAnpPricesByCnpj(records: AnpPriceRecord[]) {
  const map = new Map<string, AnpPriceRecord[]>();
  for (const record of records) {
    const current = map.get(record.cnpj) ?? [];
    current.push(record);
    map.set(record.cnpj, current);
  }
  for (const [cnpj, values] of map) {
    values.sort((a, b) => {
      const productOrder = ["gasolina-comum", "etanol", "diesel-s10", "diesel-s500", "gasolina-aditivada", "glp-p13", "gnv"];
      const aOrder = productOrder.indexOf(a.productKey);
      const bOrder = productOrder.indexOf(b.productKey);
      return (aOrder < 0 ? 99 : aOrder) - (bOrder < 0 ? 99 : bOrder) || a.produto.localeCompare(b.produto, "pt-BR");
    });
    map.set(cnpj, values);
  }
  return map;
}

export function latestPrice(records: AnpPriceRecord[] | undefined, productKey: AnpPriceRecord["productKey"] = "gasolina-comum") {
  return records?.find(record => record.productKey === productKey) ?? records?.[0] ?? null;
}

export function formatAnpPrice(record?: AnpPriceRecord | null) {
  if (!record) return null;
  return record.salePrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) + "/" + record.unit;
}
