import { describe, expect, it } from "vitest";
import { PUBLIC_SERVICES } from "./publicServices";
import {
  ALL_LOCAL_ROUTE_DESTINATIONS,
  getLocalRoutePresets,
  LOCAL_ROUTE_PRESETS,
} from "./localRoutePresets";

describe("local route presets", () => {
  it.each([
    ["caps", "01/10/2026", "14/12/2026"],
    ["esf-barragem-v", undefined, "09/10/2026"],
    ["secretaria-agricultura-abastecimento", "07/10/2026", "14/12/2026"],
    ["educacao-estado", undefined, "14/12/2026"],
  ])("preserva consulta e conferência separadas para %s", (id, verifiedAt, sourceCheckedAt) => {
    const destination = ALL_LOCAL_ROUTE_DESTINATIONS.find(item => item.id === id);
    expect(destination).toBeDefined();
    expect(destination?.verifiedAt).toBe(verifiedAt);
    expect(destination?.sourceCheckedAt).toBe(sourceCheckedAt);
  });

  it.each([
    {
      id: "vapt-vupt", serviceId: "vapt-vupt", label: "Vapt Vupt", category: "servicos",
      destination: "Vapt Vupt, Rua Um, 2210, Jardim da Barragem IV, Águas Lindas de Goiás, GO",
      verifiedAt: "01/10/2026", sourceCheckedAt: "14/12/2026",
    },
    {
      id: "conselho-tutelar", serviceId: "conselho-tutelar", label: "Conselho Tutelar", category: "servicos",
      destination: "Conselho Tutelar, Quadra 11, Jardim Querência, Águas Lindas de Goiás, GO",
      verifiedAt: "07/10/2026", sourceCheckedAt: "14/12/2026",
    },
    {
      id: "heal", serviceId: "heal", label: "HEAL", category: "saude",
      destination: "HEAL Hospital Estadual de Águas Lindas Ronaldo Ramos Caiado Filho, Rua 19, 792, Parque da Barragem 9, Águas Lindas de Goiás, GO",
      verifiedAt: undefined, sourceCheckedAt: "14/12/2026",
    },
    {
      id: "upa", serviceId: "upa-mansoes-odisseia", label: "UPA", category: "saude",
      destination: "UPA Mansões Odisseia, Águas Lindas de Goiás, GO",
      verifiedAt: undefined, sourceCheckedAt: "14/12/2026",
    },
  ])("completa a fonte do atalho $id preservando identidade, endereço e datas", ({ serviceId, ...expected }) => {
    const service = PUBLIC_SERVICES.find(item => item.id === serviceId)!;
    const preset = LOCAL_ROUTE_PRESETS.find(item => item.id === expected.id);
    expect(preset).toMatchObject({ ...expected, sourceLabel: service.sourceLabel, sourceUrl: service.sourceUrl });
    expect(ALL_LOCAL_ROUTE_DESTINATIONS.filter(item => item.id === expected.id)).toEqual([preset]);
    if (serviceId !== expected.id) {
      expect(ALL_LOCAL_ROUTE_DESTINATIONS.some(item => item.id === serviceId)).toBe(false);
    }
  });

  it("mantém Centro como referência local sem atribuir uma fonte de serviço", () => {
    expect(LOCAL_ROUTE_PRESETS.find(item => item.id === "centro")).toEqual({
      id: "centro", label: "Centro", detail: "Região central da cidade",
      destination: "Centro, Águas Lindas de Goiás, GO", category: "centro",
    });
  });

  it("leva o endereço revisado da 17ª DRP ao atalho de rota sem duplicar o destino", () => {
    const service = PUBLIC_SERVICES.find(item => item.id === "pcgo-17-drp")!;
    const preset = LOCAL_ROUTE_PRESETS.find(item => item.id === "drp-17")!;
    expect(preset).toMatchObject({
      id: "drp-17", label: "17ª DRP", category: "servicos",
      destination: service.mapQuery, sourceUrl: service.sourceUrl,
      sourceCheckedAt: service.sourceCheckedAt,
    });
    expect(preset.destination).toContain("Jardim Pérola II, Quadra 55, Lote 08");
    expect(ALL_LOCAL_ROUTE_DESTINATIONS.some(item => item.id === service.id)).toBe(false);
  });

  it("classifies derived health services in their actual destination category", () => {
    expect(getLocalRoutePresets("Barragem V", "saude").some(item => item.id === "esf-barragem-v")).toBe(true);
    expect(getLocalRoutePresets("Barragem V", "servicos").some(item => item.id === "esf-barragem-v")).toBe(false);
  });
  it("does not offer an unverified local Saneago destination in the planner", () => {
    expect(getLocalRoutePresets("Saneago")).toEqual([]);
    expect(
      ALL_LOCAL_ROUTE_DESTINATIONS.some(item => item.id === "saneago")
    ).toBe(false);
  });
  it("derives the Culture Secretariat as a routable public destination", () => {
    expect(getLocalRoutePresets("Cultura e Turismo", "servicos").some(item => item.id === "secretaria-cultura-turismo")).toBe(true);
  });

  it("derives new public-service destinations from the shared catalog", () => {
    expect(getLocalRoutePresets("Sala do Empreendedor", "servicos").some(item => item.id === "sala-empreendedor")).toBe(true);
    expect(getLocalRoutePresets("Desenvolvimento Econômico", "servicos").some(item => item.id === "desenvolvimento-economico")).toBe(true);
    expect(getLocalRoutePresets("CMDI", "servicos").some(item => item.id === "cmdi")).toBe(true);
    expect(getLocalRoutePresets("Centro de Convivência do Idoso", "servicos").some(item => item.id === "cci-idoso")).toBe(true);
    expect(getLocalRoutePresets("zoonoses", "servicos").some(item => item.id === "vigilancia-saude-zoonoses")).toBe(true);
    expect(getLocalRoutePresets("Biblioteca Municipal", "educacao").some(item => item.id === "biblioteca-municipal")).toBe(true);
  });

  it("provides a broad set of reusable city destinations", () => {
    expect(LOCAL_ROUTE_PRESETS.length).toBeGreaterThanOrEqual(20);
    expect(ALL_LOCAL_ROUTE_DESTINATIONS.length).toBeGreaterThanOrEqual(80);
    expect(
      getLocalRoutePresets("Cadastro Único").some(
        item => item.id === "cadunico"
      )
    ).toBe(true);
    expect(
      getLocalRoutePresets("CRAS II Santa Lucia").some(
        item => item.id === "cras-2"
      )
    ).toBe(true);
    expect(
      new Set(ALL_LOCAL_ROUTE_DESTINATIONS.map(item => item.id)).size
    ).toBe(ALL_LOCAL_ROUTE_DESTINATIONS.length);
    const normalizedDestinations = ALL_LOCAL_ROUTE_DESTINATIONS.map(item =>
      item.destination
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR")
        .replace(/\b(goias|go)\b/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    ).filter(Boolean);
    expect(new Set(normalizedDestinations).size).toBe(normalizedDestinations.length);
    expect(
      getLocalRoutePresets("Giraffas").some(
        item => item.id === "place-giraffas-shopping"
      )
    ).toBe(true);
    expect(getLocalRoutePresets("HEAL").some(item => item.id === "heal")).toBe(
      true
    );
    expect(
      getLocalRoutePresets("delegacia").some(
        item => item.id === "policia-civil"
      )
    ).toBe(true);
    expect(
      getLocalRoutePresets("2ª Delegacia").some(
        item => item.id === "policia-civil-2"
      )
    ).toBe(true);
    expect(
      getLocalRoutePresets("DEAM").some(
        item => item.id === "deam-depai-dpca"
      )
    ).toBe(true);
    expect(
      getLocalRoutePresets("UBS").some(item => item.id === "ubs-barragem-ii")
    ).toBe(true);
    expect(getLocalRoutePresets("odisseia", "saude").some(item => item.id === "upa")).toBe(true);
    expect(getLocalRoutePresets("odisseia", "compras").some(item => item.id === "upa")).toBe(false);
  });
});

it("keeps hospital shortcuts consistent with the service attendance warning", () => {
  const hospital = LOCAL_ROUTE_PRESETS.find(item => item.id === "hospital-bom-jesus");
  expect(hospital?.detail).not.toMatch(/24h/i);
  expect(hospital?.detail).toMatch(/confirm/i);
  expect(getLocalRoutePresets("Hospital Bom Jesus").some(item => item.id === hospital?.id)).toBe(true);
});

it("keeps commercial destinations in the correct shopping and food filters", () => {
  expect(getLocalRoutePresets("Atacadão Dia a Dia", "compras").some(item => item.id === "atacadao-dia-a-dia")).toBe(true);
  expect(getLocalRoutePresets("Burger King", "alimentacao").some(item => item.id === "burger-king-shopping")).toBe(true);
  expect(getLocalRoutePresets("O Boticário", "compras").some(item => item.id === "o-boticario-shopping")).toBe(true);
  expect(getLocalRoutePresets("Cacau Show", "compras")).toEqual([]);
  expect(getLocalRoutePresets("Cacau Show", "alimentacao").some(item => item.id === "cacau-show-shopping")).toBe(true);
});

it("surfaces additional nearby shopping, food, service, and health destinations", () => {
  expect(getLocalRoutePresets("Spoleto", "alimentacao").some(item => item.id === "spoleto-shopping")).toBe(true);
  expect(getLocalRoutePresets("Riachuelo", "compras").some(item => item.id === "riachuelo-shopping")).toBe(true);
  expect(getLocalRoutePresets("Lotérica", "servicos").some(item => item.id === "loterica-shopping")).toBe(true);
  expect(getLocalRoutePresets("Oftalmed", "saude").some(item => item.id === "oftalmed-shopping")).toBe(true);
  expect(getLocalRoutePresets("Drogaria Exclusiva", "compras").some(item => item.id === "drogaria-exclusiva")).toBe(true);
});

it("offers education destinations in their own filter instead of general services", () => {
  const education = getLocalRoutePresets("", "educacao");
  expect(education.some(item => item.id === "cora-coralina")).toBe(true);
  expect(education.some(item => item.id === "cepi-jk")).toBe(true);
  expect(education.every(item => item.category === "educacao")).toBe(true);
  expect(getLocalRoutePresets("Cora Coralina", "servicos")).toEqual([]);
});

it("offers neighborhood and area references with an explicit approximate-location note", () => {
  expect(getLocalRoutePresets("Parque da Barragem", "centro").some(item => item.id === "parque-da-barragem")).toBe(true);
  expect(getLocalRoutePresets("Jardim Brasília", "centro").some(item => item.id === "jardim-brasilia")).toBe(true);
  expect(getLocalRoutePresets("Mansões Centro-Oeste", "centro").some(item => item.id === "mansoes-centro-oeste")).toBe(true);
  expect(getLocalRoutePresets("Mansões Centro-Oeste", "saude").some(item => item.id === "oftalmed-shopping")).toBe(true);
  expect(LOCAL_ROUTE_PRESETS.filter(item => item.id === "parque-da-barragem")[0]?.detail).toMatch(/aproximado/i);
});


it("caches named mapped references without leaking mutable points or widening ambiguous matches", async () => {
  const { READY_ROUTE_STREET_POINTS, READY_ROUTE_STATIONS, resolveReadyRouteStreetPoint } =
    await import("./localRoutePresets");
  const street = READY_ROUTE_STREET_POINTS[0];
  const original = resolveReadyRouteStreetPoint(street.destination);
  expect(original).toEqual({ lat: street.lat, lng: street.lng });
  expect(resolveReadyRouteStreetPoint(street.destination)).toEqual(original);
  expect(resolveReadyRouteStreetPoint(street.label)).toBeNull();
  // Returned points are defensive copies: navigation calculations must never
  // change a saved reference for a subsequent user request.
  original!.lat = 0;
  expect(resolveReadyRouteStreetPoint(street.destination)).toEqual({ lat: street.lat, lng: street.lng });
  const station = READY_ROUTE_STATIONS[0];
  if (station) {
    expect(resolveReadyRouteStreetPoint(station.destination)).toEqual({ lat: station.lat, lng: station.lng });
  }
  expect(resolveReadyRouteStreetPoint("Rua desconhecida, casa 123")).toBeNull();
});

it("resolves only explicit mapped references and preserves ambiguous bare streets", async () => {
  const { READY_ROUTE_STREET_POINTS, resolveReadyRouteStreetPoint } = await import("./localRoutePresets");
  const jk = READY_ROUTE_STREET_POINTS.find(point => point.label === "Avenida JK")!;
  expect(resolveReadyRouteStreetPoint(jk.destination)).toEqual({ lat: jk.lat, lng: jk.lng });
  expect(resolveReadyRouteStreetPoint("Avenida JK")).toBeNull();
  expect(resolveReadyRouteStreetPoint("Avenida JK, casa 123")).toBeNull();
});
