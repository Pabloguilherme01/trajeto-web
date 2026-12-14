import { describe, expect, it } from "vitest";
import {
  AGUAS_LINDAS_ACTIVE_CNAE_REFERENCE,
  AGUAS_LINDAS_ANP_VERIFIED_COUNT,
  AGUAS_LINDAS_PRICE_REFERENCE,
  AGUAS_LINDAS_STATION_STATS,
  AGUAS_LINDAS_STATIONS,
  AGUAS_LINDAS_STATIONS_COUNT,
  searchAguasLindasStations,
  stationMapsSearchUrl,
} from "./aguasLindasStations";

describe("diretório de postos de Águas Lindas", () => {
  it("mantém os 41 cadastros da coleta e referências externas separadas", () => {
    expect(AGUAS_LINDAS_ACTIVE_CNAE_REFERENCE.count).toBe(31);
    expect(AGUAS_LINDAS_ANP_VERIFIED_COUNT).toBe(33);
    expect(AGUAS_LINDAS_PRICE_REFERENCE.gasolineCommon.average).toBe(6.78);
    expect(AGUAS_LINDAS_STATION_STATS.total).toBe(41);
    expect(AGUAS_LINDAS_STATIONS_COUNT).toBe(41);
    expect(AGUAS_LINDAS_STATIONS).toHaveLength(41);
    expect(new Set(AGUAS_LINDAS_STATIONS.map(item => item.cnpj)).size).toBe(41);
  });

  it("retorna a base completa para buscas genéricas e variações da cidade", () => {
    expect(searchAguasLindasStations("postos")).toHaveLength(41);
    expect(searchAguasLindasStations("combustíveis")).toHaveLength(41);
    expect(searchAguasLindasStations("Águas Lindas de Goiás, GO")).toHaveLength(41);
    expect(searchAguasLindasStations("postos em Águas Lindas de Goiás")).toHaveLength(41);
  });

  it("permite localizar por nome, alias, CNPJ e texto sem acento", () => {
    expect(searchAguasLindasStations("ponteio")[0]?.displayName).toContain("Ponteio");
    expect(searchAguasLindasStations("00.375.386/0002-05")[0]?.displayName).toContain("Mizuno");
    expect(searchAguasLindasStations("Jardim Querência").length).toBeGreaterThan(0);
    expect(searchAguasLindasStations("perola")[0]?.displayName).toContain("Pérola");
  });

  it("mantém referências de mapas separadas da confirmação ANP", () => {
    expect(AGUAS_LINDAS_STATION_STATS.mapEnriched).toBeGreaterThan(0);
    expect(AGUAS_LINDAS_STATIONS.some(item => item.dataOrigin === "cross-check")).toBe(true);
    expect(AGUAS_LINDAS_STATIONS.some(item => item.dataOrigin === "ANP")).toBe(false);
    expect(AGUAS_LINDAS_STATIONS.filter(item => item.dataOrigin === "cross-check").length).toBe(
      AGUAS_LINDAS_STATION_STATS.mapEnriched,
    );
    expect(AGUAS_LINDAS_STATIONS.find(item => item.id === "jardim-brasilia")?.mapData?.operationalStatus).toBe("closed");
  });

  it("gera um link seguro para consulta do posto no Google Maps", () => {
    const station = AGUAS_LINDAS_STATIONS[0];
    expect(stationMapsSearchUrl(station)).toContain("https://www.google.com/maps/search/?api=1&query=");
    expect(stationMapsSearchUrl(station)).toContain(encodeURIComponent(station.displayName));
  });
});

it("encontra a mesma rodovia com ou sem separador, sem confundir identificadores", () => {
  const road = searchAguasLindasStations("BR-070");
  expect(road.length).toBeGreaterThan(0);
  for (const query of ["BR070", "br 070", "BR – 070", "postos na BR-070"]) {
    expect(searchAguasLindasStations(query)).toEqual(road);
  }
  expect(searchAguasLindasStations("BR0701")).toEqual([]);
});

it("aceita CNPJ completo sem pontuação e evita listar tudo para pontuação isolada", () => {
  expect(searchAguasLindasStations("00375386000205")).toEqual(searchAguasLindasStations("00.375.386/0002-05"));
  expect(searchAguasLindasStations("...")).toEqual([]);
  expect(searchAguasLindasStations(" ")).toHaveLength(41);
});
