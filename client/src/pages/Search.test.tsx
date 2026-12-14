import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SearchPage from "./Search";
import type { CityAtlasItem } from "@/lib/cityAtlas";
import { localDataEvent } from "@/lib/localData";

const businessCatalog = vi.hoisted(() => ({
  useBusinessCatalog: vi.fn((_enabled: boolean) => ({ items: [] as CityAtlasItem[], loading: false, error: false, retry: vi.fn() })),
}));
vi.mock("@/hooks/useBusinessCatalog", () => ({ useBusinessCatalog: businessCatalog.useBusinessCatalog }));

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  localStorage.clear();
  businessCatalog.useBusinessCatalog.mockReset();
  businessCatalog.useBusinessCatalog.mockReturnValue({ items: [], loading: false, error: false, retry: vi.fn() });
  window.history.replaceState(null, "", "/buscar");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("mobile search organization", () => {
  it("starts with four essential shortcuts and expands secondary categories", () => {
    render(<SearchPage />);
    expect(
      screen.getByLabelText("Ações essenciais").querySelectorAll("button")
    ).toHaveLength(4);
    const more = screen.getByRole("button", {
      name: "Mais opções: postos, comércio e outras categorias",
    });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Educação" })).toBeNull();
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: "Educação" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Menos opções" }));
    expect(screen.queryByRole("button", { name: "Educação" })).toBeNull();
  });
  it("puts services immediately after the search and removes empty or repeated sections", () => {
    window.history.replaceState(null, "", "/buscar?q=cras");
    render(<SearchPage />);
    expect(screen.getAllByRole("button", { name: /CRAS/ })).toHaveLength(3);
    expect(
      screen.queryByRole("heading", {
        name: /Postos|Lugares e comércio|Outros destinos|O que você precisa/,
      })
    ).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("3 resultado(s)");
  });
  it("shows the source label for local places instead of presenting a category as a source", () => {
    window.history.replaceState(null, "", "/buscar?q=giraffas");
    render(<SearchPage />);
    expect(screen.getAllByText("Consulta local").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Alimentação/).length).toBeGreaterThan(0);
  });

  it("offers recovery for an unknown query and disables external search offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    window.history.replaceState(null, "", "/buscar?q=nao-existe-xyz");
    const open = vi.spyOn(window, "open");
    render(<SearchPage />);
    expect(screen.getByText(/Nenhum resultado local/)).toBeTruthy();
    const external = screen.getByRole("button", {
      name: "Buscar no Google Maps · online",
    }) as HTMLButtonElement;
    expect(external.disabled).toBe(true);
    fireEvent.click(external);
    expect(open).not.toHaveBeenCalled();
    expect(
      screen.getByRole("link", { name: "Abrir central de serviços" })
    ).toBeTruthy();
  });
  it("passes only nearby intent instead of GPS coordinates in the URL", () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
    render(<SearchPage />);
    fireEvent.click(screen.getByRole("button", {
      name: "Mais opções: postos, comércio e outras categorias",
    }));
    fireEvent.click(screen.getByRole("button", { name: "Perto de mim" }));
    expect(getCurrentPosition).not.toHaveBeenCalled();
    const params = new URLSearchParams(window.location.search);
    expect(params.get("q")).toBe("postos");
    expect(params.get("perto")).toBe("1");
    expect(params.has("lat")).toBe(false);
    expect(params.has("lng")).toBe(false);
  });
  it("clears the query, returns to shortcuts and focuses the input", () => {
    window.history.replaceState(null, "", "/buscar?q=cras");
    render(<SearchPage />);
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(window.location.search).toBe("");
    expect(
      screen.getByRole("heading", { name: "O que você precisa?" })
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Buscar locais e serviços" })
    );
  });
  it("refreshes recent shortcuts when local data is cleared", () => {
    localStorage.setItem(
      "trajeto-recent-searches",
      JSON.stringify(["Teste antigo"])
    );
    render(<SearchPage />);
    expect(screen.getByRole("button", { name: "Teste antigo" })).toBeTruthy();
    act(() => {
      localStorage.clear();
      window.dispatchEvent(new Event(localDataEvent));
    });
    expect(screen.queryByRole("button", { name: "Teste antigo" })).toBeNull();
  });
});

it("filters by result type, preserves the query and restores the selection from the URL", () => {
  window.history.replaceState(null, "", "/buscar?q=cras");
  render(<SearchPage />);
  fireEvent.click(screen.getByRole("button", { name: "Postos (0)" }));
  expect(new URLSearchParams(window.location.search).get("q")).toBe("cras");
  expect(new URLSearchParams(window.location.search).get("tipo")).toBe("stations");
  expect(screen.queryByRole("heading", { name: /Serviços públicos/ })).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Nenhum resultado local");
  cleanup();
  render(<SearchPage />);
  expect(screen.getByRole("button", { name: "Postos (0)" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Tudo (3+)" }));
  expect(screen.getAllByRole("button", { name: /CRAS/ })).toHaveLength(3);
  expect(new URLSearchParams(window.location.search).has("tipo")).toBe(false);
});
it("uses all results for an unsupported type and resets filters on a new search", () => {
  window.history.replaceState(null, "", "/buscar?q=cras&tipo=unknown");
  render(<SearchPage />);
  expect(screen.getByRole("button", { name: "Tudo (3+)" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Postos (0)" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Buscar locais e serviços" }), { target: { value: "upa" } });
  fireEvent.click(screen.getByRole("button", { name: "Pesquisar" }));
  expect(new URLSearchParams(window.location.search).has("tipo")).toBe(false);
  expect(screen.getByRole("button", { name: /^Tudo/ }).getAttribute("aria-pressed")).toBe("true");
});

it("hides the commercial section when a noncommercial result filter is selected", () => {
  window.history.replaceState(null, "", "/buscar?q=cras&tipo=services");
  render(<SearchPage />);
  expect(screen.getAllByRole("button", { name: /CRAS/ })).toHaveLength(3);
  expect(screen.queryByRole("heading", { name: /Empresas do catálogo/ })).toBeNull();
  expect(screen.queryByText(/Nenhuma empresa correspondente no arquivo/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Postos (0)" }));
  expect(screen.queryByRole("heading", { name: /Empresas do catálogo/ })).toBeNull();
  expect(screen.queryByText(/Nenhuma empresa correspondente no arquivo/)).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Nenhum resultado local");
});

it("keeps service and station deep links free of company-chunk loading, then restores the full catalog on demand", () => {
  window.history.replaceState(null, "", "/buscar?q=cras&tipo=services");
  render(<SearchPage />);
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(false);
  expect(screen.getAllByRole("button", { name: /CRAS/ })).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Postos (0)" }));
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByRole("button", { name: "Empresas (…)" }));
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Tudo (3+)" }));
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(true);
});

it("does not start commercial downloads on the empty search page", () => {
  render(<SearchPage />);
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(false);
});


it("keeps loaded company and overall counts stable across result types", () => {
  const items = [{ id: "test-cras", name: "CRAS Consultoria", category: "servicos" }] as CityAtlasItem[];
  businessCatalog.useBusinessCatalog.mockReturnValue({ items, loading: false, error: false, retry: vi.fn() });
  window.history.replaceState(null, "", "/buscar?q=cras");
  render(<SearchPage />);
  for (const label of ["Serviços (3)", "Postos (0)", "Empresas (1)", "Tudo (4)"]) {
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByRole("button", { name: "Empresas (1)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tudo (4)" })).toBeTruthy();
    const business = screen.queryByRole("button", { name: /CRAS Consultoria/ });
    expect(Boolean(business)).toBe(label.startsWith("Empresas") || label.startsWith("Tudo"));
  }
});

it("does not report zero companies before loading the optional catalog", () => {
  window.history.replaceState(null, "", "/buscar?q=cras&tipo=services");
  render(<SearchPage />);
  expect(screen.getByRole("button", { name: "Empresas (…)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Tudo (3+)" })).toBeTruthy();
  expect(businessCatalog.useBusinessCatalog).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByRole("button", { name: "Tudo (3+)" }));
  expect(screen.getByRole("status").textContent).toContain("empresas pendentes");
  expect(screen.getByText("Empresas ainda não contabilizadas.")).toBeTruthy();
});

it("preserva o filtro e evita carregar empresas ao reenviar a mesma consulta", () => {
  window.history.replaceState(null, "", "/buscar?q=cras&tipo=services");
  render(<SearchPage />);
  const input = screen.getByRole("textbox", { name: "Buscar locais e serviços" });
  fireEvent.change(input, { target: { value: " cras " } });
  fireEvent.click(screen.getByRole("button", { name: "Pesquisar" }));
  expect(new URLSearchParams(window.location.search).get("tipo")).toBe("services");
  expect(screen.getByRole("button", { name: "Serviços (3)" }).getAttribute("aria-pressed")).toBe("true");
  expect(businessCatalog.useBusinessCatalog).not.toHaveBeenCalledWith(true);
  expect((input as HTMLInputElement).value).toBe("cras");
});
