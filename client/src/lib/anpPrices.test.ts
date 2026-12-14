import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idbGet, idbPut } from "./offlineDb";
import { loadAguasLindasAnpPrices, type AnpPriceSnapshot } from "./anpPrices";

vi.mock("./offlineDb", () => ({ idbGet: vi.fn(), idbPut: vi.fn() }));

const cached: AnpPriceSnapshot = {
  source: "ANP",
  sourceUrl: "https://www.gov.br/anp",
  retrievedAt: "2026-10-09T14:05:24.657Z",
  referencePeriod: "27/09/2026 a 03/10/2026",
  totalRows: 1,
  totalStations: 1,
  data: [{
    cnpj: "00000000000000", razaoSocial: null, endereco: null,
    bairro: null, municipio: null, uf: null, produto: "Gasolina comum",
    productKey: "gasolina-comum", salePrice: 6.25, unit: "L",
    collectionDate: "2026-09-28", referencePeriod: "27/09/2026 a 03/10/2026", source: "ANP",
  }],
};

describe("ANP price snapshot fallback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(idbGet).mockResolvedValue(cached);
    vi.mocked(idbPut).mockResolvedValue(true);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("preserves the previous snapshot on an HTTP failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    expect(await loadAguasLindasAnpPrices()).toEqual(cached);
    expect(idbPut).not.toHaveBeenCalled();
  });

  it("preserves the previous snapshot on invalid JSON or data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ ...cached, data: [{ ...cached.data[0], salePrice: -1 }] }),
    }));
    expect(await loadAguasLindasAnpPrices()).toEqual(cached);
    expect(idbPut).not.toHaveBeenCalled();
  });

  it("preserves the previous snapshot after a network rejection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    expect(await loadAguasLindasAnpPrices()).toEqual(cached);
  });

  it("returns null rather than invalid cached data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    vi.mocked(idbGet).mockResolvedValue({ source: "ANP", data: [] });
    expect(await loadAguasLindasAnpPrices()).toBeNull();
  });

  it("uses a valid fetched snapshot without reading the cache", async () => {
    const fresh = { ...cached, retrievedAt: "2026-12-14T00:00:00.000Z" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => fresh }));
    expect(await loadAguasLindasAnpPrices()).toEqual(fresh);
    expect(idbPut).toHaveBeenCalledWith("data", expect.any(String), fresh);
    expect(idbGet).not.toHaveBeenCalled();
  });

  it("does not return stale results for an aborted request", async () => {
    const controller = new AbortController();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new Error("aborted");
    }));
    expect(await loadAguasLindasAnpPrices(controller.signal)).toBeNull();
    expect(idbGet).not.toHaveBeenCalled();
    expect(idbPut).not.toHaveBeenCalled();
  });
});
