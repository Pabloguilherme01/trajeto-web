import { describe, expect, it } from "vitest";
import { phoneHref } from "./contactActions";
import {
  PUBLIC_SERVICES,
  PUBLIC_SERVICE_SHORTCUTS,
  searchPublicServices,
} from "./publicServices";

describe("public services catalog", () => {
  it.each([
    ["pé de meia", "pe-de-meia", "estudante.pedemeia.mec.gov.br"],
    ["financiamento estudantil", "fies", "www.gov.br"],
  ])("finds %s offline and routes personal queries to the official channel", (query, id, hostname) => {
    const service = searchPublicServices(query).find(item => item.id === id);
    expect(service).toBeDefined();
    expect(new URL(service!.actionUrl!).hostname).toBe(hostname);
    expect(service!.sourceLabel).toBe("Ministério da Educação");
    expect(service!.mapQuery).toBeUndefined();
    expect(service!.phone).toBeUndefined();
  });
  it("finds financial needs locally and keeps banking data in official external services", () => {
    expect(searchPublicServices("dinheiro esquecido").map(service => service.id)).toContain("valores-a-receber-bc");
    expect(searchPublicServices("conta desconhecida").map(service => service.id)).toContain("registrato-contas-ccs");
    expect(searchPublicServices("dividas banco").map(service => service.id)).toContain("registrato-emprestimos-scr");
    const services = searchPublicServices("", "financas");
    expect(services).toHaveLength(4);
    for (const service of services) {
      expect(service.sourceLabel).toBe("Banco Central do Brasil");
      expect(new URL(service.actionUrl!).hostname).toMatch(/(^|\.)bcb\.gov\.br$/);
      expect(service.mapQuery).toBeUndefined();
      expect(service.address).toBeUndefined();
    }
  });
  it.each([
    ["Receita Federal", "receita-federal-pav"],
    ["CPF", "receita-federal-pav"],
    ["imposto de renda", "receita-federal-pav"],
    ["Defesa Civil", "defesa-civil"],
    ["alagamento", "defesa-civil"],
    ["enchente", "defesa-civil"],
    ["desabamento", "defesa-civil"],
    ["risco estrutural", "defesa-civil"],
  ])("finds %s without adding a route to its service", (query, id) => {
    const results = searchPublicServices(query);
    expect(results.map(item => item.id)).toEqual([id]);
    expect(results[0].mapQuery).toBeUndefined();
    expect(results[0].address).toBeUndefined();
  });
  it("keeps short acronym searches focused on explicit service metadata", () => {
    expect(searchPublicServices("CPF").map(item => item.id)).toEqual(["receita-federal-pav"]);
    expect(searchPublicServices("CPF").some(item => item.id === "id-jovem")).toBe(false);
    expect(searchPublicServices("MEI").map(item => item.id)).toEqual(
      expect.arrayContaining(["sala-empreendedor", "portal-empreendedor-mei"])
    );
    expect(searchPublicServices("linha no cpf").map(item => item.id)).toContain("cadastro-pre-pago");
    expect(phoneHref("1331")).toBe("tel:1331");
  });

  it("finds both Receita Federal and REDESIM for CNPJ without inventing a local route", () => {
    const results = searchPublicServices("CNPJ");
    expect(results.map(item => item.id)).toEqual(
      expect.arrayContaining(["receita-federal-pav", "abrir-cnpj-redesim"])
    );
    expect(results.every(item => item.mapQuery === undefined && item.address === undefined)).toBe(true);
  });
  it("finds serviços without accents and retains category filtering", () => {
    expect(
      searchPublicServices("informacao cidadao", "transparencia").map(
        service => service.id
      )
    ).toContain("sic");
    expect(searchPublicServices("informacao cidadao", "cidadania")).toEqual([]);
    expect(searchPublicServices("informacao cidadao", "saude")).toEqual([]);
  });
  it("finds everyday needs and all shortcut queries locally", () => {
    expect(
      searchPublicServices("segunda via da conta de agua").map(item => item.id)
    ).toEqual(["saneago"]);
    expect(searchPublicServices("falta de luz").map(item => item.id)).toEqual([
      "energia",
    ]);
    expect(
      searchPublicServices("atualizar cad unico").map(item => item.id)
    ).toEqual(["cadunico"]);
    expect(
      searchPublicServices("bolsa familia", "assistencia").map(item => item.id)
    ).toContain("cadunico");
    expect(searchPublicServices("bolsa familia", "saude")).toEqual([]);
    expect(searchPublicServices("saude mental").map(item => item.id)).toEqual([
      "caps",
    ]);
    expect(searchPublicServices("cras").map(item => item.id)).toEqual([
      "cras-1",
      "cras-2",
      "cras-3",
    ]);
    for (const shortcut of PUBLIC_SERVICE_SHORTCUTS)
      expect(searchPublicServices(shortcut.query).length).toBeGreaterThan(0);
  });
  it.each([
    ["vacina", "unidades-saude"],
    ["matricula", "secretaria-educacao"],
    ["emprego", "vapt-vupt"],
    ["sine", "vapt-vupt"],
    ["cnh", "detran"],
    ["licenciamento", "detran"],
  ])("maps citizen intent %s to an existing official service", (query, id) => {
    expect(searchPublicServices(query).map(item => item.id)).toContain(id);
  });

  it("keeps every call action a single number and includes official support channels", () => {
    for (const service of PUBLIC_SERVICES) {
      if (service.phone)
        expect(phoneHref(service.phone)).toMatch(/^tel:(?:\d{3,4}|\d{8}|\d{10,11})$/);
      expect(service.sourceUrl.startsWith("https://")).toBe(true);
    }
    expect(phoneHref("190 / 193")).toBe("tel:190");
    expect(phoneHref("00000-0000")).toBeNull();
    const health = PUBLIC_SERVICES.find(
      service => service.id === "secretaria-saude"
    )!;
    expect(health.phone).toBe("(61) 3618-4096 / (61) 99227-7937");
    expect(health.verifiedAt).toBe("01/10/2026");
    const vapt = PUBLIC_SERVICES.find(service => service.id === "vapt-vupt")!;
    expect(vapt.address).toContain("Rua Um, 2210");
    expect(vapt.actionLabel).toBe("Agendar atendimento");
    expect(
      PUBLIC_SERVICES.find(service => service.id === "ouvidoria-municipal")
        ?.email
    ).toBe("ouvidoria@aguaslindasdegoias.go.gov.br");
  });
  it("keeps essential Águas Lindas services locally available", () => {
    expect(
      PUBLIC_SERVICES.some(item => item.id === "upa-mansoes-odisseia")
    ).toBe(true);
    expect(PUBLIC_SERVICES.some(item => item.id === "hospital-bom-jesus")).toBe(
      true
    );
    const bomJesus = PUBLIC_SERVICES.find(
      item => item.id === "hospital-bom-jesus"
    )!;
    expect(bomJesus.sourceLabel).toBe("CNES/DATASUS");
    expect(bomJesus.verifiedAt).toBe("01/10/2026");
    expect(bomJesus.hours).toMatch(/confirmar/i);
    expect(bomJesus.guidance).toMatch(/temporariamente por reforma/i);
    const caps = PUBLIC_SERVICES.find(item => item.id === "caps");
    expect(caps?.phone).toBe("(61) 3618-1559");
    expect(caps?.verifiedAt).toBe("01/10/2026");
    expect(caps?.sourceUrl).toContain("caps-centro-de-atencao-psicossocial");
    expect(PUBLIC_SERVICES.some(item => item.id === "prefeitura")).toBe(true);
    expect(PUBLIC_SERVICES.some(item => item.id === "policia-civil-1")).toBe(
      true
    );
    const regional = PUBLIC_SERVICES.find(item => item.id === "pcgo-17-drp")!;
    expect(regional.address).toContain("Quadra 55, Lote 08");
    expect(regional.address).toContain("Jardim Pérola II");
    expect(regional.phone).toBe("(62) 99506-5190");
    expect(regional.verifiedAt).toBe("01/10/2026");
    expect(regional.sourceUrl).toContain("2026/06/Lista-Telefonica-2026.pdf");
    expect(regional.verificationNote).toMatch(/confirme o local/i);
    const firstDp = PUBLIC_SERVICES.find(
      item => item.id === "policia-civil-1"
    )!;
    expect(firstDp.address).toContain("Rua Adélia");
  });
  it("includes verified national protection and utility channels without fictitious routes", () => {
    for (const [id, number] of [
      ["ligue-180", "180"],
      ["disque-100", "100"],
      ["energia", "0800 062 0196"],
      ["saneago", "0800 645 0115"],
    ]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.phone).toBe(number);
      expect(service.verifiedAt).toBe("01/10/2026");
      expect(service.mapQuery).toBeUndefined();
      expect(service.actionUrl).toMatch(/^https:\/\//);
    }
    expect(new Set(PUBLIC_SERVICES.map(item => item.id)).size).toBe(
      PUBLIC_SERVICES.length
    );
  });

  it("filters by category and text without case sensitivity", () => {
    expect(
      searchPublicServices("cora coralina", "educacao").map(item => item.id)
    ).toContain("coralina");
    expect(
      searchPublicServices("upa", "saude").some(
        item => item.id === "upa-mansoes-odisseia"
      )
    ).toBe(true);
    expect(searchPublicServices("zzzzsemresultado", "todos")).toEqual([]);
  });
  it("covers verified federal tax help and emergency intent without inventing local details", () => {
    const receita = searchPublicServices("receita federal")[0];
    expect(receita.id).toBe("receita-federal-pav");
    expect(receita.sourceLabel).toBe("Receita Federal");
    expect(receita.sourceUrl).toContain("gov.br/receitafederal");
    expect(receita.verifiedAt).toBe("01/10/2026");
    expect(receita.address).toBeUndefined();
    expect(receita.phone).toBeUndefined();
    expect(receita.mapQuery).toBeUndefined();
    expect(searchPublicServices("defesa civil").map(item => item.id)).toContain(
      "defesa-civil"
    );
  });

  it("offers official work and pension channels without a fictitious local route", () => {
    const work = searchPublicServices("ctps")[0];
    expect(work.phone).toBe("158");
    expect(work.sourceUrl).toContain(
      "gov.br/pt-br/servicos/obter-a-carteira-de-trabalho"
    );
    const inss = searchPublicServices("cnis")[0];
    expect(inss.phone).toBe("135");
    expect(inss.actionUrl).toBe("https://meu.inss.gov.br/");
    for (const item of [
      work,
      inss,
      PUBLIC_SERVICES.find(item => item.id === "defesa-civil")!,
    ])
      expect(item.mapQuery).toBeUndefined();
  });
  it.each([
    ["meu sus", "meu-sus-digital", "06/10/2026"],
    ["ciptea", "carteira-autista-goias", "06/10/2026"],
    ["carteira idoso", "carteira-pessoa-idosa", "06/10/2026"],
    ["eleitoral", "autoatendimento-eleitoral", "07/10/2026"],
    ["reclamacao empresa", "consumidor-gov", "06/10/2026"],
    ["boletim ocorrencia", "delegacia-virtual-goias", "06/10/2026"],
    ["seguro desemprego", "seguro-desemprego", "06/10/2026"],
    ["expresso goias", "expresso-goias", "06/10/2026"],
    ["regulacao saude", "saude-digital-goias", "06/10/2026"],
    ["alistamento militar", "alistamento-militar", "06/10/2026"],
  ])(
    "finds the new official need %s without inventing a local route",
    (query, id, verifiedAt) => {
      const service = searchPublicServices(query).find(item => item.id === id)!;
      expect(service).toBeDefined();
      expect(service.verifiedAt).toBe(verifiedAt);
      expect(service.sourceUrl).toMatch(/^https:\/\//);
      expect(service.actionUrl).toMatch(/^https:\/\//);
      expect(service.mapQuery).toBeUndefined();
      expect(service.address).toBeUndefined();
    }
  );

  it("adds richer official digital channels without inventing local addresses", () => {
    for (const id of [
      "delegacia-virtual-goias",
      "seguro-desemprego",
      "expresso-goias",
      "saude-digital-goias",
      "alistamento-militar",
    ]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service).toBeDefined();
      expect(service.verifiedAt).toBe("06/10/2026");
      expect(service.actionUrl).toMatch(/^https:\/\//);
      expect(service.sourceUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    const detran = PUBLIC_SERVICES.find(item => item.id === "detran")!;
    expect(detran.actionUrl).toBe("https://www.detran.go.gov.br/");
    expect(detran.verifiedAt).toBe("06/10/2026");
    expect(detran.phone).toBeUndefined();
    expect(detran.email).toBe("aguaslindasdegoiasciretran@detran.go.gov.br");
    expect(detran.verificationNote).toContain("sem telefone");
  });

  it("organizes the expanded premium utility categories without duplicate records", () => {
    for (const [query, id, category] of [
      ["celular seguro", "celular-seguro", "seguranca"],
      ["tarifa social", "tarifa-social-energia", "agua-energia"],
      ["nota fiscal iss", "nota-fiscal-iss", "tributos"],
      ["itbi", "itbi-municipal", "tributos"],
      ["pcd", "secretaria-pcd-igualdade", "inclusao"],
      ["apreensao animais", "apreensao-animais", "animais"],
      ["iptu", "emitir-taxas-municipais", "tributos"],
      ["castracao", "bem-estar-animal-castracao", "animais"],
      ["biblioteca", "biblioteca-municipal", "educacao"],
      ["medicamentos sus", "medicamentos-sus-municipal", "saude"],
      ["alto custo", "medicamentos-alto-custo-municipal", "saude"],
      ["estoque farmacias", "estoque-farmacias-publicas", "saude"],
      ["regulacao municipal", "regulacao-municipal-lista-espera", "saude"],
      ["creche", "creches-lista-espera", "educacao"],
    ] as const) {
      const service = searchPublicServices(query).find(item => item.id === id)!;
      expect(service).toBeDefined();
      expect(service.category).toBe(category);
      expect(service.verifiedAt).toBe("06/10/2026");
      expect(service.sourceUrl).toMatch(/^https:\/\//);
    }
    expect(PUBLIC_SERVICES.find(item => item.id === "procon")?.category).toBe("consumidor");
    expect(PUBLIC_SERVICES.find(item => item.id === "consumidor-gov")?.category).toBe("consumidor");
    expect(PUBLIC_SERVICES.find(item => item.id === "secretaria-meio-ambiente")?.category).toBe("ambiente");
    expect(PUBLIC_SERVICES.find(item => item.id === "carteira-autista-goias")?.category).toBe("inclusao");
    expect(PUBLIC_SERVICES.find(item => item.id === "passe-livre-pcd-goias")?.category).toBe("inclusao");
    expect(new Set(PUBLIC_SERVICES.map(item => item.id)).size).toBe(PUBLIC_SERVICES.length);
  });

  it("finds the new public-utility services by practical intent", () => {
    expect(searchPublicServices("farmacia popular").some(service => service.id === "farmacia-popular")).toBe(true);
    expect(searchPublicServices("ouvsus").some(service => service.id === "ouvsus-136")).toBe(true);
    expect(searchPublicServices("deam").some(service => service.id === "deam-depai-dpca")).toBe(true);
    expect(searchPublicServices("2 delegacia").some(service => service.id === "policia-civil-2")).toBe(true);
  });

  it("keeps detailed water queries specific while allowing short category discovery", () => {
    expect(searchPublicServices("segunda via da conta de agua").map(item => item.id)).toEqual(["saneago"]);
    expect(searchPublicServices("agua energia").map(item => item.id)).toEqual(
      expect.arrayContaining(["saneago", "energia", "tarifa-social-energia", "reclamar-distribuidora-aneel"])
    );
  });

  it("groups documents and certificates without inventing local routes", () => {
    expect(searchPublicServices("", "documentos").map(item => item.id)).toEqual(
      expect.arrayContaining(["cin-goias", "cnh-digital", "antecedentes-criminais-goias", "carteira-trabalho-digital", "autoatendimento-eleitoral"])
    );
    expect(searchPublicServices("CIN").map(item => item.id)).toContain("cin-goias");
    expect(searchPublicServices("cnh digital").map(item => item.id)).toContain("cnh-digital");
    for (const id of ["cin-goias", "cnh-digital", "antecedentes-criminais-goias", "carteira-trabalho-digital", "autoatendimento-eleitoral"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("documentos");
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
  });

  it("keeps document guidance current for CNH and the 2026 electoral calendar", () => {
    const cnh = PUBLIC_SERVICES.find(item => item.id === "cnh-digital")!;
    expect(cnh.sourceLabel).toBe("Senatran");
    expect(cnh.actionUrl).toContain("carteira-nacional-de-habilitacao-digital");
    const electoral = PUBLIC_SERVICES.find(item => item.id === "autoatendimento-eleitoral")!;
    expect(electoral.guidance).toContain("reaberto em 03/11/2026");
    expect(electoral.verifiedAt).toBe("07/10/2026");
  });

  it("groups TJGO digital services under Justiça without inventing routes", () => {
    expect(searchPublicServices("", "justica").map(item => item.id)).toEqual(
      expect.arrayContaining(["defensoria-aguas-lindas", "tjgo-balcao-virtual", "tjgo-consulta-processual"])
    );
    for (const id of ["tjgo-balcao-virtual", "tjgo-consulta-processual"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("justica");
      expect(service.sourceLabel).toBe("Tribunal de Justiça de Goiás");
      expect(service.actionUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    expect(searchPublicServices("balcao virtual").map(item => item.id)).toContain("tjgo-balcao-virtual");
    expect(searchPublicServices("consulta processual").map(item => item.id)).toContain("tjgo-consulta-processual");
  });

  it("groups INSS benefits without inventing local routes", () => {
    expect(searchPublicServices("", "previdencia").map(item => item.id)).toEqual(
      expect.arrayContaining([
        "meu-inss",
        "bpc-idoso",
        "bpc-pessoa-deficiencia",
        "auxilio-incapacidade-temporaria",
        "salario-maternidade-inss",
      ])
    );
    expect(searchPublicServices("BPC").map(item => item.id)).toEqual(
      expect.arrayContaining(["bpc-idoso", "bpc-pessoa-deficiencia"])
    );
    for (const id of [
      "meu-inss",
      "bpc-idoso",
      "bpc-pessoa-deficiencia",
      "auxilio-incapacidade-temporaria",
      "salario-maternidade-inss",
    ]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("previdencia");
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
      expect(service.sourceLabel).toBe("INSS");
    }
  });

  it("groups internet and telephony services without inventing local routes", () => {
    expect(searchPublicServices("", "telecom").map(item => item.id)).toEqual(
      expect.arrayContaining(["anatel-consumidor", "cadastro-pre-pago", "nao-me-perturbe"])
    );
    const anatel = PUBLIC_SERVICES.find(item => item.id === "anatel-consumidor")!;
    expect(anatel.phone).toBe("1331");
    expect(anatel.hours).toBe("Dias úteis, 8h às 20h");
    for (const id of ["anatel-consumidor", "cadastro-pre-pago", "nao-me-perturbe"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("telecom");
      expect(service.actionUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
  });

  it("groups water and energy services without inventing local routes", () => {
    expect(searchPublicServices("", "agua-energia").map(item => item.id)).toEqual(
      expect.arrayContaining(["saneago", "energia", "tarifa-social-energia", "reclamar-distribuidora-aneel"])
    );
    for (const id of ["saneago", "energia", "tarifa-social-energia", "reclamar-distribuidora-aneel"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("agua-energia");
      expect(service.mapQuery).toBeUndefined();
      expect(service.address).toBeUndefined();
    }
    const aneel = PUBLIC_SERVICES.find(item => item.id === "reclamar-distribuidora-aneel")!;
    expect(aneel.phone).toBe("167");
    expect(aneel.actionUrl).toContain("/reclame-da-distribuidora");
  });

  it("groups transparency services and keeps purely digital portals route-free", () => {
    expect(searchPublicServices("", "transparencia").map(item => item.id)).toEqual(
      expect.arrayContaining(["sic", "ouvidoria-municipal", "portal-transparencia-municipal", "portal-sei-processos", "legislacao-municipal"])
    );
    for (const id of ["portal-transparencia-municipal", "legislacao-municipal"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("transparencia");
      expect(service.actionUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    const sei = PUBLIC_SERVICES.find(item => item.id === "portal-sei-processos")!;
    expect(sei.category).toBe("transparencia");
    expect(sei.actionUrl).toMatch(/^https:\/\//);
    expect(sei.address).toContain("Quadra 15");
    expect(sei.mapQuery).toContain("Departamento de Informática da Administração Geral CPD");
    expect(PUBLIC_SERVICES.find(item => item.id === "sic")?.category).toBe("transparencia");
    expect(PUBLIC_SERVICES.find(item => item.id === "ouvidoria-municipal")?.category).toBe("transparencia");
  });

  it("groups youth services without inventing local routes or vacancies", () => {
    expect(searchPublicServices("", "juventude").map(item => item.id)).toEqual(
      expect.arrayContaining(["atendimento-juventude", "id-jovem", "aprendizagem-profissional-jovem"])
    );
    const idJovem = PUBLIC_SERVICES.find(item => item.id === "id-jovem")!;
    expect(idJovem.actionUrl).toContain("idjovem.juventude.gov.br");
    expect(idJovem.mapQuery).toBeUndefined();
    expect(idJovem.address).toBeUndefined();
    const aprendizagem = PUBLIC_SERVICES.find(item => item.id === "aprendizagem-profissional-jovem")!;
    expect(aprendizagem.guidance).toMatch(/não representa vaga aberta garantida/i);
    expect(aprendizagem.mapQuery).toBeUndefined();
    const municipal = PUBLIC_SERVICES.find(item => item.id === "atendimento-juventude")!;
    expect(municipal.phone).toBe("(61) 99291-2169");
    expect(municipal.mapQuery).toBeUndefined();
  });

  it("groups agriculture and rural support in a dedicated verified category", () => {
    const service = PUBLIC_SERVICES.find(
      item => item.id === "secretaria-agricultura-abastecimento"
    )!;
    expect(service).toBeDefined();
    expect(service.category).toBe("agricultura");
    expect(service.phone).toBe("(61) 99310-6862");
    expect(service.email).toBe("agricultura@aguaslindasdegoias.go.gov.br");
    expect(service.verifiedAt).toBe("07/10/2026");
    expect(service.mapQuery).toContain("Condomínio Embaixador");
    expect(searchPublicServices("agricultura familiar", "agricultura").map(item => item.id)).toContain(
      "secretaria-agricultura-abastecimento"
    );
    expect(searchPublicServices("produtor rural").map(item => item.id)).toContain(
      "secretaria-agricultura-abastecimento"
    );
  });

  it("keeps the 2026 municipal health-surveillance structure discoverable without inventing contact or route", () => {
    const service = PUBLIC_SERVICES.find(
      item => item.id === "vigilancia-saude-municipal"
    )!;
    expect(service).toBeDefined();
    expect(service.category).toBe("saude");
    expect(service.verifiedAt).toBe("07/10/2026");
    expect(service.sourceUrl).toContain("/leis/1606");
    expect(service.address).toBeUndefined();
    expect(service.mapQuery).toBeUndefined();
    for (const query of [
      "vigilancia sanitaria",
      "vigilancia epidemiologica",
      "saude do trabalhador",
      "surto",
      "risco sanitario",
    ])
      expect(searchPublicServices(query).map(item => item.id)).toContain(
        "vigilancia-saude-municipal"
      );
  });

  it("groups municipal licenses and permits without inventing local routes", () => {
    const ids = [
      "alvara-funcionamento-municipal",
      "alvara-construcao-loteamento",
      "licenciamento-sanitario-municipal",
    ];
    for (const id of ids) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service).toBeDefined();
      expect(service.category).toBe("licenciamento");
      expect(service.verifiedAt).toBe("07/10/2026");
      expect(service.sourceUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    expect(
      searchPublicServices("alvara funcionamento", "licenciamento").map(item => item.id)
    ).toContain("alvara-funcionamento-municipal");
    expect(
      searchPublicServices("alvara construcao", "licenciamento").map(item => item.id)
    ).toContain("alvara-construcao-loteamento");
    expect(
      searchPublicServices("licenciamento sanitario", "licenciamento").map(item => item.id)
    ).toContain("licenciamento-sanitario-municipal");
    const funcionamento = PUBLIC_SERVICES.find(
      item => item.id === "alvara-funcionamento-municipal"
    )!;
    expect(funcionamento.actionUrl).toContain("portaldoempreendedorgoiano.go.gov.br");
  });

  it("finds municipal school transport without inventing route data", () => {
    const service = PUBLIC_SERVICES.find(
      item => item.id === "transporte-escolar-municipal"
    )!;
    expect(service).toBeDefined();
    expect(service.phone).toBe("(61) 92002-3791");
    expect(service.extraPhone).toContain("92002-3483");
    expect(service.verifiedAt).toBe("07/10/2026");
    expect(service.mapQuery).toBeUndefined();
    expect(service.address).toBeUndefined();
    expect(searchPublicServices("onibus escolar").map(item => item.id)).toContain(
      "transporte-escolar-municipal"
    );
    expect(searchPublicServices("rota escolar").map(item => item.id)).toContain(
      "transporte-escolar-municipal"
    );
  });

  it("finds protection channels from common situation language", () => {
    expect(searchPublicServices("violencia domestica").map(item => item.id)).toContain(
      "ligue-180"
    );
    expect(searchPublicServices("feminicidio").map(item => item.id)).toContain(
      "ligue-180"
    );
    expect(searchPublicServices("racismo").map(item => item.id)).toContain(
      "disque-100"
    );
    expect(searchPublicServices("homofobia").map(item => item.id)).toContain(
      "disque-100"
    );
    expect(searchPublicServices("abuso infantil").map(item => item.id)).toContain(
      "disque-100"
    );
  });

  it("keeps Portal SEI actionable for external users and physical support", () => {
    const sei = PUBLIC_SERVICES.find(item => item.id === "portal-sei-processos")!;
    expect(sei.phone).toBe("(61) 99303-5012");
    expect(sei.email).toBe("cpd@aguaslindasdegoias.go.gov.br");
    expect(sei.address).toContain("Quadra 15");
    expect(sei.mapQuery).toContain("Departamento de Informática da Administração Geral CPD");
    const registrationUrl = new URL(sei.actionUrl!);
    expect(registrationUrl.hostname).toBe("sei.aguaslindasdegoias.go.gov.br");
    expect(registrationUrl.searchParams.get("acao")).toBe("usuario_externo_avisar_cadastro");
    expect(sei.whatsappOnly).toContain(sei.phone);
    expect(sei.verifiedAt).toBe("07/10/2026");
    expect(searchPublicServices("acompanhar processo").map(item => item.id)).toContain(
      "portal-sei-processos"
    );
    expect(searchPublicServices("gov.br").map(item => item.id)).toContain(
      "portal-sei-processos"
    );
  });

  it("adds current municipal governance contacts without inventing locations", () => {
    const ids = [
      "gestao-estrategica-municipal",
      "alternativas-penais-egresso",
      "procuradoria-geral-municipio",
      "controladoria-geral-interna",
    ];
    for (const id of ids) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service).toBeDefined();
      expect(service.phone).toMatch(/^\(61\)/);
      expect(service.verifiedAt).toBe("07/10/2026");
      expect(service.sourceUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    expect(searchPublicServices("apoio ao egresso").map(item => item.id)).toContain(
      "alternativas-penais-egresso"
    );
    expect(searchPublicServices("controle interno").map(item => item.id)).toContain(
      "controladoria-geral-interna"
    );
    expect(searchPublicServices("juridico prefeitura").map(item => item.id)).toContain(
      "procuradoria-geral-municipio"
    );
  });

  it("groups death, burial and funeral-assistance guidance without inventing routes", () => {
    const aid = PUBLIC_SERVICES.find(item => item.id === "auxilio-funeral-municipal")!;
    const control = PUBLIC_SERVICES.find(item => item.id === "controle-obitos-sepultamentos")!;
    for (const service of [aid, control]) {
      expect(service).toBeDefined();
      expect(service.category).toBe("obitos");
      expect(service.verifiedAt).toBe("07/10/2026");
      expect(service.sourceUrl).toMatch(/^https:\/\//);
      expect(service.address).toBeUndefined();
      expect(service.mapQuery).toBeUndefined();
    }
    expect(searchPublicServices("auxilio funeral", "obitos").map(item => item.id)).toContain(
      "auxilio-funeral-municipal"
    );
    expect(searchPublicServices("sepultamento", "obitos").map(item => item.id)).toContain(
      "controle-obitos-sepultamentos"
    );
    expect(searchPublicServices("falecimento").map(item => item.id)).toEqual(
      expect.arrayContaining([
        "auxilio-funeral-municipal",
        "controle-obitos-sepultamentos",
      ])
    );
  });

  it("keeps current Conselho Tutelar contacts and child-protection searches discoverable", () => {
    const service = PUBLIC_SERVICES.find(item => item.id === "conselho-tutelar")!;
    expect(service.phone).toBe("(61) 99303-8040");
    expect(service.extraPhone).toBeUndefined();
    expect(service.email).toBe("conselhotutelar@aguaslindasdegoias.go.gov.br");
    expect(service.address).toContain("Quadra 11, Lote 13");
    expect(service.verifiedAt).toBe("07/10/2026");
    for (const query of ["maus tratos", "abandono", "violencia infantil", "violencia sexual"])
      expect(searchPublicServices(query).map(item => item.id)).toContain("conselho-tutelar");
  });

  it("groups current sport services without assuming open enrollment or inventing locations", () => {
    expect(searchPublicServices("", "esporte").map(item => item.id)).toEqual(
      expect.arrayContaining(["secretaria-esporte-lazer", "projeto-multiesportes"])
    );
    const secretaria = PUBLIC_SERVICES.find(item => item.id === "secretaria-esporte-lazer")!;
    expect(secretaria.phone).toBe("(61) 99310-2157");
    expect(secretaria.email).toBe("esporteelazer@aguaslindasdegoias.go.gov.br");
    expect(secretaria.mapQuery).toBeUndefined();
    const projeto = PUBLIC_SERVICES.find(item => item.id === "projeto-multiesportes")!;
    expect(projeto.category).toBe("esporte");
    expect(projeto.guidance).toMatch(/não implica turma ou vaga aberta hoje/i);
    expect(projeto.address).toBeUndefined();
    expect(projeto.mapQuery).toBeUndefined();
  });

  it("groups official culture services without inventing routes for digital modules", () => {
    expect(searchPublicServices("", "cultura").map(item => item.id)).toEqual(
      expect.arrayContaining(["secretaria-cultura-turismo", "cadastro-agente-cultural", "editais-cultura", "mapa-cultural", "calendario-cultural"])
    );
    const sede = PUBLIC_SERVICES.find(item => item.id === "secretaria-cultura-turismo")!;
    expect(sede.whatsappOnly).toContain("(61) 99310-0497");
    expect(sede.mapQuery).toContain("Instituto Marques Paiva");
    for (const id of ["cadastro-agente-cultural", "editais-cultura", "mapa-cultural", "calendario-cultural"]) {
      const service = PUBLIC_SERVICES.find(item => item.id === id)!;
      expect(service.category).toBe("cultura");
      expect(service.actionUrl).toMatch(/^https:\/\/cultura\.aguaslindasdegoias\.go\.gov\.br\//);
      expect(service.mapQuery).toBeUndefined();
      expect(service.address).toBeUndefined();
    }
  });

  it("groups entrepreneurship and business services in a dedicated category", () => {
    expect(searchPublicServices("", "empreendedor").map(item => item.id)).toEqual(
      expect.arrayContaining(["desenvolvimento-economico", "sala-empreendedor", "portal-empreendedor-mei", "abrir-cnpj-redesim"])
    );
    for (const id of ["desenvolvimento-economico", "sala-empreendedor", "portal-empreendedor-mei", "abrir-cnpj-redesim"])
      expect(PUBLIC_SERVICES.find(item => item.id === id)?.category).toBe("empreendedor");
    const sala = PUBLIC_SERVICES.find(item => item.id === "sala-empreendedor")!;
    expect(sala.whatsappOnly).toContain("(61) 99248-6697");
    expect(sala.mapQuery).toContain("Parque da Barragem");
    expect(sala.sourceUrl).toContain("/servico/sala-do-empreendedor/");
  });

  it("groups services for older adults in a dedicated utility category", () => {
    expect(searchPublicServices("idoso", "idoso").map(item => item.id)).toEqual(
      expect.arrayContaining(["cmdi", "cci-idoso", "carteira-pessoa-idosa"])
    );
    for (const id of ["cmdi", "cci-idoso", "carteira-pessoa-idosa"])
      expect(PUBLIC_SERVICES.find(item => item.id === id)?.category).toBe("idoso");
    const cmdi = PUBLIC_SERVICES.find(item => item.id === "cmdi")!;
    expect(cmdi.phone).toBe("(61) 99302-7803");
    expect(cmdi.mapQuery).toContain("Quadra 53");
    expect(cmdi.sourceUrl).toContain("conselho-municipal-do-direito-do-idoso-cmdi");
  });

  it("groups animal care and zoonoses in a dedicated utility category", () => {
    expect(searchPublicServices("zoonoses", "animais").map(item => item.id)).toEqual(
      expect.arrayContaining(["bem-estar-animal-castracao", "vigilancia-saude-zoonoses"])
    );
    for (const id of ["apreensao-animais", "bem-estar-animal-castracao", "vigilancia-saude-zoonoses"])
      expect(PUBLIC_SERVICES.find(item => item.id === id)?.category).toBe("animais");
    const vigilancia = PUBLIC_SERVICES.find(item => item.id === "vigilancia-saude-zoonoses")!;
    expect(vigilancia.phone).toBe("(61) 3618-1409");
    expect(vigilancia.mapQuery).toContain("Avenida Brasília");
    expect(vigilancia.sourceUrl).toMatch(/^https:\/\/legislacao\.aguaslindasdegoias\.go\.gov\.br/);
  });

  it("groups women protection services in a dedicated utility category", () => {
    expect(searchPublicServices("mulher", "mulher").map(item => item.id)).toEqual(expect.arrayContaining(["secretaria-mulher", "ligue-180", "deam-depai-dpca"]));
    for (const id of ["secretaria-mulher", "ligue-180", "deam-depai-dpca"])
      expect(PUBLIC_SERVICES.find(item => item.id === id)?.category).toBe("mulher");
  });

});

it("validates every catalog identity, source URL and recorded review date without inventing dates", () => {
  const identities = new Set<string>();
  for (const service of PUBLIC_SERVICES) {
    expect(identities.has(service.id), service.id).toBe(false);
    identities.add(service.id);
    for (const value of [service.sourceUrl, service.actionUrl].filter(Boolean) as string[]) {
      const url = new URL(value);
      expect(url.protocol, service.id).toBe("https:");
      expect(url.username + url.password, service.id).toBe("");
    }
    for (const field of ["verifiedAt", "sourceCheckedAt"] as const) {
      const value = service[field];
      if (!value) continue;
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
      expect(match, `${service.id}.${field}`).not.toBeNull();
      const iso = match![3] + "-" + match![2] + "-" + match![1];
      expect(new Date(iso).toISOString().slice(0, 10), `${service.id}.${field}`).toBe(iso);
    }
  }
});

it("mantém as fontes de saúde bloqueadas sem data de consulta concluída", () => {
  for (const id of [
    "medicamentos-sus-municipal",
    "medicamentos-alto-custo-municipal",
    "estoque-farmacias-publicas",
    "regulacao-municipal-lista-espera",
  ]) {
    const service = PUBLIC_SERVICES.find(item => item.id === id)!;
    expect(service.sourceCheckedAt, id).toBeUndefined();
    expect(service.verificationNote, id).toMatch(/não p[ôu]/i);
  }
});

it("distinguishes source consultation from verification and discloses conflicting official contacts", () => {
  for (const id of ["secretaria-mulher", "secretaria-meio-ambiente", "funpreval", "prefeitura"]) {
    const service = PUBLIC_SERVICES.find(item => item.id === id)!;
    expect(service.sourceCheckedAt).toBe("09/10/2026");
    expect(service.verificationNote).toMatch(/Confirme/);
  }
  expect(PUBLIC_SERVICES.find(item => item.id === "secretaria-mulher")!.verificationNote).toContain("99695-8255");
});

it("não apresenta horários de visitas ou da ouvidoria como atendimento geral do HEAL", () => {
  const hospital = PUBLIC_SERVICES.find(service => service.id === "heal")!;
  expect(hospital.hours).toBeUndefined();
  expect(hospital.description).not.toMatch(/pronto atendimento/i);
  expect(hospital.verificationNote).toMatch(/recepção/);
  expect(hospital.phone).toBe("(61) 3774-2660");
  expect(hospital.sourceCheckedAt).toBe("14/12/2026");
});
