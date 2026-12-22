import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PUBLIC_SERVICES } from "@/lib/publicServices";
import RoutePublicServiceCard from "./RoutePublicServiceCard";

afterEach(cleanup);

it("keeps service contact and closure guidance available offline without an online source action", () => {
  render(<RoutePublicServiceCard destination="Hospital Municipal Bom Jesus, Águas Lindas de Goiás, GO" online={false} />);
  expect(screen.getByRole("link", { name: /Ligar/ }).getAttribute("href")).toBe("tel:6135487604");
  expect(screen.getByText(/desativada temporariamente por reforma desde fevereiro de 2026, enquanto/)).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Consultar fonte/ })).toBeNull();
});

it("exposes the source online and omits the card for unrelated destinations", () => {
  const view = render(<RoutePublicServiceCard destination="HEAL" online />);
  expect(screen.getByRole("link", { name: /Consultar fonte/ }).getAttribute("href")).toBe("https://goias.gov.br/saude/heal/");
  view.rerender(<RoutePublicServiceCard destination="Avenida JK" online />);
  expect(screen.queryByRole("region", { name: "Informações do serviço no destino" })).toBeNull();
});

it.each([
  ["caps", " · conferido em 01/10/2026 · fonte consultada em 14/12/2026"],
  ["heal", " · fonte consultada em 14/12/2026"],
  ["hospital-bom-jesus", " · conferido em 01/10/2026 · fonte consultada em 14/12/2026"],
  ["educacao-estado", " · fonte consultada em 14/12/2026"],
])("mantém as datas declaradas e o aviso de atendimento na rota para %s", (id, dates) => {
  const service = PUBLIC_SERVICES.find(item => item.id === id)!;
  render(<RoutePublicServiceCard destination={service.mapQuery ?? service.name} online={false} />);
  expect(screen.getByText(/^Fonte:/).textContent).toBe(
    `Fonte: ${service.sourceLabel}${dates}. Confirme o atendimento antes de sair. Informações salvas; a fonte online exige internet.`,
  );
});
