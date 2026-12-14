import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Planner from "./Planner";
import { localDataEvent } from "@/lib/localData";
import { clearPrivateLocationHandoff, setPrivateLocationHandoff } from "@/lib/locationPrivacy";

const state = vi.hoisted(() => ({
  path: "/planejar", search: "origem=Casa&destino=Trabalho", staticRuntime: false,
  navigate: vi.fn(), mutate: vi.fn(), lookup: vi.fn(), publicRoute: vi.fn(), privateRoute: vi.fn(), offlineRoute: vi.fn(),
  saveOffline: vi.fn(), listOffline: vi.fn(),
}));
vi.mock("wouter", () => ({
  useLocation: () => [state.path, state.navigate],
  useSearch: () => state.search,
  Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/trpc", () => ({ trpc: { routes: { plan: { useMutation: () => ({ mutateAsync: state.mutate, isPending: false }) } } } }));
vi.mock("@/hooks/useProductEvents", () => ({ useProductEvents: () => vi.fn() }));
vi.mock("@/lib/runtimeCapabilities", () => ({ isGitHubPagesRuntime: () => state.staticRuntime, supportsLiveRouting: () => !state.staticRuntime }));
vi.mock("@/lib/mobilePreferences", () => ({ getLastTrip: () => null, rememberTrip: vi.fn() }));
vi.mock("@/lib/publicRouting", () => ({ calculatePublicRoute: state.publicRoute, calculatePrivateLocationRoute: state.privateRoute, calculateOfflineRoute: state.offlineRoute, buildPublicRoutePayload: vi.fn(result => ({ route: { origin: result.origin, destination: result.destination, distanceMeters: result.distanceMeters, durationSeconds: result.durationSeconds, polyline: result.polyline, source: result.source, mode: result.mode }, stops: [], anpReferences: [], recommendation: null, traffic: { label: "Trânsito ao vivo não disponível", detail: "teste" } })) }));
vi.mock("@/lib/mobileStationStore", () => ({ listMobileStationFavorites: () => [], toggleMobileStationFavorite: vi.fn() }));
vi.mock("@/lib/offlineStore", async importOriginal => { const actual = await importOriginal<typeof import("@/lib/offlineStore")>(); return { ...actual, listOfflineRoutes: state.listOffline, getOfflineRoute: state.lookup, offlineRouteId: vi.fn(() => "route-id"), saveOfflineRoute: state.saveOffline, removeOfflineRoute: vi.fn(), isOfflineRouteStale: vi.fn(() => false) }; });
vi.mock("@/components/RouteMap", () => ({ RouteMap: () => <div data-testid="route-map" /> }));

const payload = { route: { origin: "Casa", destination: "Trabalho", distanceMeters: 12000, durationSeconds: 600 }, stops: [], recommendation: null };
const changeDestination = (value: string) => fireEvent.change(screen.getByPlaceholderText("Para onde você vai"), { target: { value } });
const submit = () => fireEvent.click(screen.getByTestId("planner-primary-action"));

beforeEach(() => {
  vi.stubGlobal("React", React);
  clearPrivateLocationHandoff();
  state.path = "/planejar";
  state.search = "origem=Casa&destino=Trabalho";
  state.staticRuntime = false;
  state.mutate.mockReset().mockResolvedValue(payload);
  const routeResult = { origin: { lat: -15.76, lng: -48.28 }, destination: { lat: -15.79, lng: -47.88 }, distanceMeters: 12000, durationSeconds: 900, polyline: "encoded" };
  state.publicRoute.mockReset().mockResolvedValue(routeResult);
  state.privateRoute.mockReset().mockResolvedValue(routeResult);
  state.offlineRoute.mockReset().mockResolvedValue({ ...routeResult, source: "local-estimate", mode: "driving" });
  state.saveOffline.mockReset().mockResolvedValue(undefined);
  state.listOffline.mockReset().mockResolvedValue([]);
  state.lookup.mockReset();
  state.navigate.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function selectAvailableDestination() {
  fireEvent.click(screen.getByRole("button", { name: /Destinos disponíveis/ }));
  const filter = screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" });
  fireEvent.change(filter, { target: { value: "HEAL" } });
  fireEvent.click(within(screen.getByRole("region", { name: "Lista de destinos disponíveis" })).getAllByRole("button")[0]);
}

it("keeps focused and selected destination categories visible without moving the page", () => {
  state.search = "destinos=1";
  const originalScrollBy = HTMLElement.prototype.scrollBy;
  const railScroll = vi.fn();
  const pageScroll = vi.fn();
  HTMLElement.prototype.scrollBy = railScroll;
  vi.stubGlobal("scrollBy", pageScroll);
  const bounds = (left: number, right: number) =>
    ({ x: left, y: 0, top: 0, bottom: 44, left, right, width: right - left, height: 44, toJSON() {} }) as DOMRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "BUTTON" && this.textContent === "Centro") return bounds(510, 650);
    if (this.getAttribute("aria-label") === "Categorias dos destinos") return bounds(0, 320);
    return bounds(0, 100);
  });
  try {
    render(<Planner />);
    const rail = screen.getByRole("group", { name: "Categorias dos destinos" });
    const selected = within(rail).getByRole("button", { name: "Todos" });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    const last = within(rail).getByRole("button", { name: "Centro" });
    fireEvent.focus(last);
    expect(railScroll).toHaveBeenCalledWith({ left: 338, behavior: "auto" });
    expect(pageScroll).not.toHaveBeenCalled();
    railScroll.mockClear();
    fireEvent.click(last);
    expect(last.getAttribute("aria-pressed")).toBe("true");
    expect(selected.getAttribute("aria-pressed")).toBe("false");
    expect(railScroll).toHaveBeenCalledWith({ left: 338, behavior: "auto" });
    expect(pageScroll).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" })).toBeTruthy();
  } finally {
    HTMLElement.prototype.scrollBy = originalScrollBy;
    vi.restoreAllMocks();
  }
}, 15000);

it("renders planner destination cards progressively and searches every destination", async () => {
  state.search = "destinos=1";
  render(<Planner />);
  const region = screen.getByRole("region", { name: "Lista de destinos disponíveis" });
  expect((region.closest("details") as HTMLDetailsElement).open).toBe(true);
  const cards = () => within(region).queryAllByRole("button");
  expect(cards()).toHaveLength(24);
  const showMore = screen.getByRole("button", { name: /Mostrar mais destinos/ });
  fireEvent.click(showMore);
  expect(cards()).toHaveLength(48);
  const search = screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" }) as HTMLInputElement;
  fireEvent.change(search, { target: { value: "zzzx-destino-inexistente-2026" } });
  expect(search.value).toBe("zzzx-destino-inexistente-2026");
  await waitFor(() => expect(cards()).toHaveLength(0));
  expect(screen.getByText("Nenhum destino corresponde ao filtro.")).toBeTruthy();
  fireEvent.change(search, { target: { value: "HEAL" } });
  await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  expect(cards().length).toBeLessThanOrEqual(24);
  expect(search.value).toBe("HEAL");
  expect(screen.queryByRole("button", { name: /Mostrar mais destinos/ })).toBeNull();
  expect(state.navigate).not.toHaveBeenCalled();
  expect(state.publicRoute).not.toHaveBeenCalled();
}, 15000);

it.each([
  ["CAPS", /^Fonte: Prefeitura de Águas Lindas · conferido em 01\/10\/2026 · fonte consultada em 14\/12\/2026$/i],
  ["ESF Barragem V", /^Fonte: Prefeitura de Águas Lindas · fonte consultada em 09\/10\/2026$/i],
  ["Agricultura e Abastecimento", /^Fonte: Prefeitura de Águas Lindas · conferido em 07\/10\/2026 · fonte consultada em 14\/12\/2026$/i],
  ["Vapt Vupt", /^Fonte: SEAD Goiás · conferido em 01\/10\/2026 · fonte consultada em 14\/12\/2026$/i],
  ["Conselho Tutelar", /^Fonte: Prefeitura de Águas Lindas · conferido em 07\/10\/2026 · fonte consultada em 14\/12\/2026$/i],
  ["HEAL", /^Fonte: SES-GO · fonte consultada em 14\/12\/2026$/i],
  ["UPA", /^Fonte: Prefeitura de Águas Lindas · fonte consultada em 14\/12\/2026$/i],
  ["Região central da cidade", /^Fonte: Cadastro local; fonte individual não informada$/i],
])("identifica as datas da fonte no destino %s sem promover consulta a conferência", (query, sourceText) => {
  state.search = "destinos=1";
  render(<Planner />);
  fireEvent.change(screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" }), { target: { value: query } });
  const destinations = within(screen.getByRole("region", { name: "Lista de destinos disponíveis" }));
  expect(destinations.getAllByText(sourceText).length).toBeGreaterThan(0);
});

it("keeps Enter in the available-destination filter from calculating the current trip", () => {
  render(<Planner />);
  fireEvent.click(screen.getByRole("button", { name: /Destinos disponíveis/ }));
  const filter = screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" });
  fireEvent.change(filter, { target: { value: "HEAL" } });
  expect(fireEvent.keyDown(filter, { key: "Enter", code: "Enter" })).toBe(false);
  expect(state.mutate).not.toHaveBeenCalled();
});

it("updates an available destination without replacing the edited origin or travel mode", () => {
  render(<Planner />);
  fireEvent.change(screen.getByPlaceholderText("De onde você sai"), { target: { value: "Rodoviária" } });
  fireEvent.click(screen.getByRole("button", { name: "Bicicleta" }));
  selectAvailableDestination();
  expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Rodoviária");
  expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toMatch(/HEAL/);
  expect(screen.getByRole("button", { name: "Bicicleta" }).getAttribute("aria-pressed")).toBe("true");
  expect(state.navigate).not.toHaveBeenCalled();
  expect(state.publicRoute).not.toHaveBeenCalled();
});

it("retains a private GPS origin in memory when selecting an available destination", async () => {
  state.search = "local=1&destino=Trabalho";
  setPrivateLocationHandoff({ lat: -15.76123, lng: -48.28123 });
  render(<Planner />);
  selectAvailableDestination();
  expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Minha localização");
  expect(state.navigate).not.toHaveBeenCalled();
  submit();
  await waitFor(() => expect(state.privateRoute).toHaveBeenCalledWith("-15.76123, -48.28123", expect.stringMatching(/HEAL/), "driving"));
  expect(state.publicRoute).not.toHaveBeenCalled();
});

it("focuses the calculation action after selecting the first destination of an empty trip", async () => {
  state.search = "";
  render(<Planner />);
  expect(screen.getByTestId("planner-primary-action").hasAttribute("disabled")).toBe(true);
  selectAvailableDestination();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("planner-primary-action")));
  expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toMatch(/HEAL/);
  expect(state.navigate).not.toHaveBeenCalled();
});

describe("Planner travel state", () => {
  it("shows whether the exact trip is prepared offline and how fresh it is", async () => {
    state.listOffline.mockResolvedValueOnce([
      {
        id: "prepared",
        origin: "Casa",
        destination: "Trabalho",
        savedAt: new Date().toISOString(),
        payload: { ...payload, route: { ...payload.route, mode: "driving" } },
      },
    ]);
    render(<Planner />);
    await waitFor(() => expect(state.listOffline).toHaveBeenCalled());
    expect(await screen.findByText("Pronta · recente")).toBeTruthy();
    expect(screen.getByText(/Esta viagem pode ser recuperada no aparelho/i)).toBeTruthy();
  });

  it("hides car-only navigation providers when walking is selected", async () => {
    state.search = "origem=Casa&destino=Trabalho&modo=walking";
    state.staticRuntime = true;
    render(<Planner />);
    expect(screen.getByRole("button", { name: "Abrir Google Maps agora" }).textContent).toContain("a pé");
    expect(screen.queryByRole("button", { name: "Abrir Waze agora" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Abrir Apple Maps agora" })).toBeNull();

    submit();
    await screen.findByTestId("route-map");
    const calculatedGoogle = screen.getByRole("button", { name: "Google Maps" });
    expect(calculatedGoogle.textContent).toContain("a pé");
    expect(screen.queryByRole("button", { name: "Waze" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Apple Maps" })).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir no Organic Maps" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Instalar ou atualizar Organic Maps/i }).getAttribute("href")).toBe("https://get.omaps.org/");
  });

  it("hides Organic Maps when public transit is selected", async () => {
    state.search = "origem=Casa&destino=Trabalho&modo=transit";
    state.staticRuntime = true;
    render(<Planner />);
    submit();
    await screen.findByTestId("route-map");
    expect(screen.getByRole("button", { name: "Google Maps" }).textContent).toContain("transporte");
    expect(screen.queryByRole("button", { name: "Abrir no Organic Maps" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Instalar ou atualizar Organic Maps/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Waze" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Apple Maps" })).toBeNull();
  });

  it("changes the main action when explicit offline mode is selected", () => {
    state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
    render(<Planner />);
    expect(screen.getByRole("button", { name: "Usar rota offline" }).textContent).toContain("Usar rota offline");
    expect(screen.queryByRole("button", { name: "Abrir Google Maps agora" })).toBeNull();
  });

  it("does not reopen a saved route whose read finishes after deletion", async () => {
    state.search = "rota=old-route";
    let finish!: (value: unknown) => void;
    state.lookup.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<Planner />);
    act(() => window.dispatchEvent(new Event(localDataEvent)));
    await act(async () => finish({ id: "old-route", origin: "Casa antiga", destination: "Trabalho antigo", payload }));
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("route-map")).toBeNull();
  });

  it("keeps external navigation hidden after an offline result is calculated", async () => {
    state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
    render(<Planner />);
    submit();
    await screen.findByTestId("route-map");
    for (const name of ["Google Maps", "Waze", "Apple Maps"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Compartilhar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preparar para offline" })).toBeTruthy();
  });
  it("blocks planning until a pending GPS origin finishes", async () => {
    state.search = "destino=Hospital";
    let gps!: PositionCallback;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
      getCurrentPosition: (callback: PositionCallback) => { gps = callback; },
    } });
    render(<Planner />);
    fireEvent.click(screen.getByRole("button", { name: "Usar localização atual" }));
    const action = screen.getByTestId("planner-primary-action") as HTMLButtonElement;
    expect(action.disabled).toBe(true);
    expect(action.getAttribute("aria-busy")).toBe("true");
    fireEvent.submit(action.closest("form")!);
    expect(state.mutate).not.toHaveBeenCalled();
    expect(state.publicRoute).not.toHaveBeenCalled();
    expect(state.privateRoute).not.toHaveBeenCalled();

    act(() => gps({ coords: { latitude: -15.76123, longitude: -48.28123 } } as GeolocationPosition));
    expect(action.disabled).toBe(false);
    submit();
    await waitFor(() => expect(state.privateRoute).toHaveBeenCalledWith(
      "-15.76123, -48.28123",
      "Hospital",
      "driving"
    ));
  });

  it("keeps a manually edited origin when an earlier GPS request finishes", () => {
    let gps!: PositionCallback;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
      getCurrentPosition: (callback: PositionCallback) => { gps = callback; },
    } });
    render(<Planner />);
    fireEvent.click(screen.getByRole("button", { name: "Usar localização atual" }));
    fireEvent.change(screen.getByPlaceholderText("De onde você sai"), { target: { value: "Origem manual" } });
    act(() => gps({ coords: { latitude: -15.76123, longitude: -48.28123 } } as GeolocationPosition));
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Origem manual");
  });

  it("clears visible route data and rejects a GPS response received after deletion", async () => {
    let gps!: PositionCallback;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
      getCurrentPosition: (callback: PositionCallback) => { gps = callback; },
    } });
    render(<Planner />);
    submit();
    await screen.findByTestId("route-map");
    fireEvent.click(screen.getByRole("button", { name: "Usar localização atual" }));
    act(() => window.dispatchEvent(new Event(localDataEvent)));
    act(() => gps({ coords: { latitude: -15.76123, longitude: -48.28123 } } as GeolocationPosition));
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("");
    expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("route-map")).toBeNull();
    expect(screen.getByRole("button", { name: "Usar localização atual" }).hasAttribute("disabled")).toBe(false);
  });
  it("rejects a route response received after deletion", async () => {
    let resolve!: (value: typeof payload) => void;
    state.mutate.mockReturnValue(new Promise(done => { resolve = done; }));
    render(<Planner />);
    submit();
    act(() => window.dispatchEvent(new Event(localDataEvent)));
    await act(async () => resolve(payload));
    expect(screen.queryByTestId("route-map")).toBeNull();
    expect(state.saveOffline).not.toHaveBeenCalled();
  });

  it.each([false, true])("opens the map automatically after calculation (static=%s)", async staticRuntime => {
    state.staticRuntime = staticRuntime;
    render(<Planner />);
    submit();
    expect(await screen.findByTestId("route-map")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ocultar mapa/ }));
    expect(screen.queryByTestId("route-map")).toBeNull();
    changeDestination("Hospital");
    submit();
    expect(await screen.findByTestId("route-map")).toBeTruthy();
  });

  it("updates the destination when a favorite changes only the query string", () => {
    const view = render(<Planner />);
    state.search = "destino=Hospital";
    view.rerender(<Planner />);
    expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("Hospital");
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("");
  });

  it("removes external navigation after editing or clearing a static route", async () => {
    state.staticRuntime = true;
    render(<Planner />);
    submit();
    await screen.findByRole("button", { name: "Google Maps" });
    changeDestination("Hospital");
    expect(screen.queryByRole("button", { name: "Google Maps" })).toBeNull();
    submit();
    await screen.findByRole("button", { name: "Google Maps" });
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.queryByRole("button", { name: "Abrir Google Maps" })).toBeNull();
  });

  it.each([false, true])("offers external navigation with the current position as an optional origin (static=%s)", async staticRuntime => {
    state.staticRuntime = staticRuntime;
    state.search = "destino=Hospital";
    render(<Planner />);
    submit();
    await screen.findByRole("heading", { name: /Navegação pronta/i });
    await screen.findByRole("button", { name: "Abrir Google Maps" });
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it("consumes mobile GPS handoff without putting coordinates in the query string", async () => {
    state.search = "local=1&destino=Hospital";
    setPrivateLocationHandoff({ lat: -15.76123, lng: -48.28123 });

    render(<Planner />);

    expect(
      (screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value
    ).toBe("Minha localização");
    expect(
      (screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value
    ).toBe("Hospital");
    expect(state.search).not.toContain("-15.76123");
    expect(state.search).not.toContain("-48.28123");

    submit();
    await waitFor(() =>
      expect(state.privateRoute).toHaveBeenCalledWith(
        "-15.76123, -48.28123",
        "Hospital",
        "driving"
      )
    );
  });

  it("does not auto-save a route created from the device location", async () => {
    state.search = "local=1&destino=Hospital";
    setPrivateLocationHandoff({ lat: -15.76123, lng: -48.28123 });

    render(<Planner />);
    submit();

    await waitFor(() => expect(state.privateRoute).toHaveBeenCalled());
    expect(state.saveOffline).not.toHaveBeenCalled();
    expect(screen.getByText(/não foi salva automaticamente para proteger sua localização/i)).toBeTruthy();
  });

  it("keeps device GPS private while manual coordinate routing stays available", async () => {
    state.search = "destino=Hospital";
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({
        coords: {
          latitude: -15.76123,
          longitude: -48.28123,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition)
    );
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(<Planner />);
    fireEvent.click(screen.getByRole("button", { name: "Usar localização atual" }));
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Minha localização");

    submit();
    await waitFor(() =>
      expect(state.privateRoute).toHaveBeenCalledWith(
        "-15.76123, -48.28123",
        "Hospital",
        "driving"
      )
    );
    expect(state.mutate).not.toHaveBeenCalled();
    expect(state.publicRoute).not.toHaveBeenCalled();
  });

  it("ignores a calculation that returns after the destination changed", async () => {
    let resolve!: (value: typeof payload) => void;
    state.mutate.mockImplementation(() => new Promise(done => { resolve = done; }));
    render(<Planner />);
    submit();
    changeDestination("Hospital");
    await act(async () => { resolve(payload); });
    expect(screen.queryByRole("button", { name: "Preparar para offline" })).toBeNull();
  });

  it("discards the previous result before recalculating, including on failure", async () => {
    render(<Planner />);
    submit();
    await screen.findByRole("button", { name: "Preparar para offline" });
    state.mutate.mockRejectedValueOnce(new Error("Unavailable"));
    state.publicRoute.mockRejectedValueOnce(new Error("Unavailable"));
    submit();
    await screen.findByRole("button", { name: "Abrir Google Maps" });
    expect(screen.queryByRole("button", { name: "Preparar para offline" })).toBeNull();
  });

  it("reuses an exact saved route automatically in offline planner mode", async () => {
    state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
    state.listOffline.mockResolvedValue([
      {
        id: "saved-trip",
        origin: "Casa",
        destination: "Trabalho",
        savedAt: "2026-10-02T12:00:00.000Z",
        payload: {
          ...payload,
          route: { ...payload.route, mode: "driving", source: "osrm" },
          anpReferences: [],
        },
      },
    ]);

    render(<Planner />);
    await waitFor(() => expect(state.listOffline).toHaveBeenCalled());
    submit();

    expect(await screen.findByTestId("route-map")).toBeTruthy();
    expect(state.offlineRoute).not.toHaveBeenCalled();
    expect(state.publicRoute).not.toHaveBeenCalled();
    expect(state.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(/usando a melhor rota já salva/i)).toBeTruthy();
  });

  it("identifies a restored estimate without promising street directions", async () => {
    state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
    state.listOffline.mockResolvedValue([{
      id: "saved-estimate", origin: "Casa", destination: "Trabalho", savedAt: new Date().toISOString(),
      payload: { ...payload, route: { ...payload.route, mode: "driving", source: "local-estimate", steps: [] }, anpReferences: [] },
    }]);
    render(<Planner />);
    await waitFor(() => expect(state.listOffline).toHaveBeenCalled());
    submit();
    expect(await screen.findByText(/Estimativa salva recuperada neste aparelho/)).toBeTruthy();
    expect(screen.queryByText(/Distância e instruções são da cópia local/)).toBeNull();
  });

  it("uses local-only routing in offline planner mode when no exact saved route exists", async () => {
    state.search = "experiencia=offline&origem=Casa&destino=Hospital";
    render(<Planner />);
    submit();

    await waitFor(() =>
      expect(state.offlineRoute).toHaveBeenCalledWith(
        "Casa",
        "Hospital",
        "driving"
      )
    );
    expect(state.publicRoute).not.toHaveBeenCalled();
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it("recalculates locally instead of reopening a saved car trip for walking", async () => {
    state.search = "experiencia=offline&origem=Casa&destino=Trabalho&modo=walking";
    state.listOffline.mockResolvedValue([{ id: "car", origin: "Casa", destination: "Trabalho", savedAt: new Date().toISOString(), payload: { ...payload, route: { ...payload.route, mode: "driving", source: "osrm" } } }]);
    render(<Planner />);
    await waitFor(() => expect(state.listOffline).toHaveBeenCalled());
    submit();
    await waitFor(() => expect(state.offlineRoute).toHaveBeenCalledWith("Casa", "Trabalho", "walking"));
    expect(screen.queryByText(/usando a melhor rota já salva/i)).toBeNull();
  });

  it("opens a saved route by id and reports a missing route", async () => {
    state.search = "rota=saved-1";
    state.lookup.mockResolvedValueOnce({ origin: "Origem salva", destination: "Destino salvo", payload });
    const view = render(<Planner />);
    await screen.findByRole("button", { name: "Preparar para offline" });
    expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("Destino salvo");
    state.lookup.mockResolvedValueOnce(null);
    state.search = "rota=missing";
    view.rerender(<Planner />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("não está salva"));
    expect(screen.queryByRole("button", { name: "Preparar para offline" })).toBeNull();
  });
});


it("falls back to public routing and saves the result when the server fails", async () => {
  state.mutate.mockRejectedValueOnce(new Error("Unavailable"));
  render(<Planner />);
  submit();
  await screen.findByTestId("route-map");
  expect(state.publicRoute).toHaveBeenCalledWith("Casa", "Trabalho", "driving");
  await screen.findByText(/Servidor indisponível/);
  expect(state.saveOffline).toHaveBeenCalled();
});

it("discards a fallback route that finishes after the destination changed", async () => {
  state.mutate.mockRejectedValueOnce(new Error("Unavailable"));
  let finish!: (value: unknown) => void;
  state.publicRoute.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  render(<Planner />);
  submit();
  await waitFor(() => expect(state.publicRoute).toHaveBeenCalled());
  changeDestination("Hospital");
  await act(async () => finish({ origin: { lat: -15.76, lng: -48.28 }, destination: { lat: -15.79, lng: -48.29 }, distanceMeters: 12000, durationSeconds: 900, polyline: "encoded" }));
  expect(screen.queryByTestId("route-map")).toBeNull();
  expect(state.saveOffline).not.toHaveBeenCalled();
});


it("recovers a saved trip when server and public providers fail online", async () => {
  state.mutate.mockRejectedValueOnce(new Error("Unavailable"));
  state.publicRoute.mockRejectedValueOnce(new Error("Unavailable"));
  state.listOffline.mockResolvedValue([{ id: "saved", origin: "Casa", destination: "Trabalho", savedAt: new Date().toISOString(), payload: { ...payload, route: { ...payload.route, mode: "driving" } } }]);
  render(<Planner />);
  submit();
  await screen.findByTestId("route-map");
  expect(screen.getByText(/trânsito e horários podem estar desatualizados/)).toBeTruthy();
});

it("waits for saved route storage before falling back to offline calculation", async () => {
  state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
  let finish!: (value: unknown[]) => void;
  state.listOffline.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<Planner />);
  submit();
  expect(state.offlineRoute).not.toHaveBeenCalled();
  await act(async () => finish([{ id: "saved", origin: "Casa", destination: "Trabalho", savedAt: new Date().toISOString(), payload: { ...payload, route: { ...payload.route, mode: "driving" } } }]));
  await screen.findByTestId("route-map");
  expect(state.offlineRoute).not.toHaveBeenCalled();
});


it("does not reopen a recovered trip after local data is deleted", async () => {
  state.mutate.mockRejectedValueOnce(new Error("Unavailable"));
  state.publicRoute.mockRejectedValueOnce(new Error("Unavailable"));
  let finish!: (value: unknown[]) => void;
  state.listOffline.mockResolvedValueOnce([]).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  render(<Planner />);
  submit();
  await waitFor(() => expect(state.listOffline).toHaveBeenCalledTimes(2));
  act(() => window.dispatchEvent(new Event(localDataEvent)));
  await act(async () => finish([{ id: "saved", origin: "Casa", destination: "Trabalho", savedAt: new Date().toISOString(), payload: { ...payload, route: { ...payload.route, mode: "driving" } } }]));
  expect(screen.queryByTestId("route-map")).toBeNull();
});

it("unlocks calculation after editing while a public request is pending", async () => {
  state.staticRuntime = true;
  state.publicRoute.mockReturnValueOnce(new Promise(() => {}));
  render(<Planner />);
  submit();
  await waitFor(() => expect(screen.getByTestId("planner-primary-action").hasAttribute("disabled")).toBe(true));
  changeDestination("Hospital");
  expect(screen.getByTestId("planner-primary-action").hasAttribute("disabled")).toBe(false);
});

it("continues local routing when saved route storage does not answer", async () => {
  state.search = "experiencia=offline&origem=Casa&destino=Trabalho";
  state.listOffline.mockReturnValue(new Promise(() => {}));
  render(<Planner />);
  submit();
  await waitFor(() => expect(state.offlineRoute).toHaveBeenCalledWith("Casa", "Trabalho", "driving"), { timeout: 2500 });
  await screen.findByTestId("route-map");
});

it("keeps edited trip fields when entering and leaving driving preferences", () => {
  render(<Planner />);
  fireEvent.change(screen.getByPlaceholderText("De onde você sai"), { target: { value: "Prefeitura" } });
  changeDestination("HEAL");
  fireEvent.click(screen.getByText("Preferências da viagem", { exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "Condução" }));
  expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Prefeitura");
  expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("HEAL");
  fireEvent.click(screen.getByRole("button", { name: "Inteligente" }));
  expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("HEAL");
  expect(state.mutate).not.toHaveBeenCalled();
});

it("keeps the private location handoff in memory when changing preferences", () => {
  state.search = "local=1&destino=HEAL";
  setPrivateLocationHandoff({ lat: -15.76123, lng: -48.28123 });
  render(<Planner />);
  fireEvent.click(screen.getByText("Preferências da viagem", { exact: true }));
  for (const preference of ["Condução", "Inteligente"]) {
    fireEvent.click(screen.getByRole("button", { name: preference }));
    expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Minha localização");
    expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("HEAL");
  }
  expect(state.search).not.toContain("-15.76123");
});

it("combines municipal sector refinements with local prepared-route mode without claiming an estimate is navigable", async () => {
  state.search = "destinos=1";
  render(<Planner />);
  const selector = screen.getByRole("combobox", { name: "Filtrar destinos por bairro ou setor" }) as HTMLSelectElement;
  fireEvent.change(selector, { target: { value: "bairro-jardim-brasilia" } });
  expect(selector.value).toBe("bairro-jardim-brasilia");
  expect(screen.getByText(/Região mencionada no registro: Jardim Brasília/)).toBeTruthy();
  const modes = within(screen.getByRole("group", { name: "Recursos dos destinos" }));
  fireEvent.click(modes.getByRole("button", { name: /^Rota offline salva/ }));
  expect(screen.getByText(/Informe a origem para encontrar rotas/)).toBeTruthy();
  expect(modes.getByRole("button", { name: /^Rota offline salva/ }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Ver todas as regiões" }));
  expect(selector.value).toBe("");
});

it("shows sourced neighborhood names in the planner without presenting them as verified street endpoints", () => {
  state.search = "destinos=1";
  render(<Planner />);
  const modes = within(screen.getByRole("group", { name: "Recursos dos destinos" }));
  fireEvent.click(modes.getByRole("button", { name: /^Bairros e setores/ }));
  const picker = screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" });
  fireEvent.change(picker, { target: { value: "Jardim Brasília" } });
  const region = within(screen.getByRole("region", { name: "Lista de destinos disponíveis" }));
  expect(region.getByText("Jardim Brasília")).toBeTruthy();
  expect(region.getByText(/sem ponto de chegada verificado/)).toBeTruthy();
});

it("opens the catalog with one button and clears only catalog refinements, keeping the planned trip", () => {
  state.search = "origem=Casa&destino=Trabalho";
  render(<Planner />);
  const toggle = screen.getByRole("button", { name: /Destinos disponíveis/ });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  const picker = screen.getByRole("combobox", { name: "Filtrar destinos por bairro ou setor" });
  fireEvent.change(picker, { target: { value: "bairro-jardim-brasilia" } });
  const modes = within(screen.getByRole("group", { name: "Recursos dos destinos" }));
  fireEvent.click(modes.getByRole("button", { name: /^Bairros e setores/ }));
  const textbox = screen.getByRole("textbox", { name: "Filtrar todos os destinos disponíveis" });
  fireEvent.change(textbox, { target: { value: "BuscaTeste" } });
  const filters = within(screen.getByRole("group", { name: "Filtros ativos dos destinos" }));
  expect(filters.getByText("3 filtros ativos")).toBeTruthy();
  fireEvent.click(filters.getByRole("button", { name: "Remover filtro: Bairro: Jardim Brasília" }));
  expect((picker as HTMLSelectElement).value).toBe("");
  expect((textbox as HTMLInputElement).value).toBe("BuscaTeste");
  fireEvent.click(filters.getByRole("button", { name: "Limpar todos os refinamentos" }));
  expect((textbox as HTMLInputElement).value).toBe("");
  expect(modes.getByRole("button", { name: /^Todos os destinos/ }).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByPlaceholderText("De onde você sai") as HTMLInputElement).value).toBe("Casa");
  expect((screen.getByPlaceholderText("Para onde você vai") as HTMLInputElement).value).toBe("Trabalho");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("group", { name: "Filtros ativos dos destinos" })).toBeNull();
});
