import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Compass,
  Fuel,
  HeartPulse,
  Landmark,
  MapPin,
  Route,
  Search as SearchIcon,
  ShieldAlert,
  Siren,
  Store,
  X,
  BusFront,
  CloudRain,
  Radio,
  ShoppingCart,
  Utensils,
  ShoppingBag,
  WifiOff,
  Bookmark,
  ExternalLink,
  Database,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { appUrl } from "@/lib/appUrl";
import { AGUAS_LINDAS_STATIONS_COUNT } from "@/lib/aguasLindasStations";
import {
  getRecentSearches,
  rememberSearch,
  mobilePreferenceEvent,
} from "@/lib/mobilePreferences";
import {
  ALL_LOCAL_ROUTE_DESTINATIONS,
  getLocalRoutePresets,
} from "@/lib/localRoutePresets";
import { localDataEvent } from "@/lib/localData";
import { useBusinessCatalog } from "@/hooks/useBusinessCatalog";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { searchBusinesses } from "@/lib/businessSearch";
import { hasBusinessName } from "@/lib/businessCatalogState";
import { getUniversalSearchResults } from "@/lib/universalSearch";

const quickActions = [
  {
    label: "Serviços públicos",
    hint: "Contatos e atendimento",
    icon: Landmark,
    kind: "services",
    query: "",
  },
  {
    label: "Saúde",
    hint: "UPA, hospital e UBS",
    icon: HeartPulse,
    kind: "services",
    query: "saude",
  },
  {
    label: "Emergência",
    hint: "190, 192 e 193",
    icon: Siren,
    kind: "services",
    query: "emergencia",
  },
  {
    label: "Rotas rápidas",
    hint: "Escolha o destino",
    icon: Route,
    kind: "routes",
    query: "",
  },
  {
    label: "Postos",
    hint: AGUAS_LINDAS_STATIONS_COUNT + " cadastros locais",
    icon: Fuel,
    kind: "internal",
    query: "postos",
  },
  {
    label: "Perto de mim",
    hint: "Postos pela localização",
    icon: Compass,
    kind: "nearby",
    query: "",
  },
  {
    label: "Comer",
    hint: "Restaurantes e lanches",
    icon: Utensils,
    kind: "places",
    query: "alimentacao",
  },
  {
    label: "Compras",
    hint: "Lojas e mercados",
    icon: ShoppingBag,
    kind: "places",
    query: "compras",
  },
  {
    label: "Segurança",
    hint: "Delegacias e apoio",
    icon: ShieldAlert,
    kind: "services",
    query: "seguranca",
  },
  {
    label: "Educação",
    hint: "Escolas e rede pública",
    icon: BookOpen,
    kind: "services",
    query: "educacao",
  },
  {
    label: "Trânsito",
    hint: "Mobilidade e atendimento",
    icon: BusFront,
    kind: "services",
    query: "transito",
  },
  {
    label: "Ônibus Entorno",
    hint: "Tarifas ANTT e corredores",
    icon: BusFront,
    kind: "data",
    query: "transporte",
  },
  {
    label: "Dados oficiais",
    hint: "ANTT, CNES, Inep, PRF e IBGE",
    icon: Database,
    kind: "data",
    query: "",
  },
  {
    label: "Alertas oficiais",
    hint: "INMET e Defesa Civil",
    icon: CloudRain,
    kind: "data",
    query: "alerta",
    resourceId: "inmet-alertas",
  },
  {
    label: "Cobertura 4G/5G",
    hint: "Anatel · prepare o offline",
    icon: Radio,
    kind: "data",
    query: "4g",
    resourceId: "anatel-cobertura",
  },
  {
    label: "Banco e pagamentos",
    hint: "Correspondentes por município",
    icon: Landmark,
    kind: "data",
    query: "banco",
    resourceId: "bcb-correspondentes",
  },
  {
    label: "Farmácias",
    hint: "Catálogo local · funciona offline",
    icon: Store,
    kind: "places",
    query: "farmácia",
  },
  {
    label: "Mercados",
    hint: "Catálogo local · funciona offline",
    icon: ShoppingCart,
    kind: "places",
    query: "mercado",
  },
  { label: "Roupas", hint: "Vestuário no catálogo local", icon: Store, kind: "places", query: "roupas" },
  { label: "Beleza", hint: "Cabeleireiros e cuidados pessoais", icon: Store, kind: "places", query: "beleza" },
  { label: "Materiais", hint: "Construção, ferragens e pintura", icon: Store, kind: "places", query: "materiais" },
] as const;

function ResultCard({
  icon: Icon,
  title,
  detail,
  source,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  source?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="premium-card flex min-h-20 min-w-0 items-center gap-3 rounded-2xl p-3 text-left active:scale-[.99]"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-bold">{title}</span>
        <span className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-foreground/75">
          {detail}
        </span>
        {source && (
          <span className="mt-1 block break-words text-xs text-foreground/70">
            {source}
          </span>
        )}
      </span>
      <ArrowRight className="size-4 shrink-0 text-foreground/70" />
    </button>
  );
}

const searchTypes = [
  { value: "todos", label: "Tudo" },
  { value: "services", label: "Serviços" },
  { value: "businesses", label: "Empresas" },
  { value: "stations", label: "Postos" },
  { value: "places", label: "Lugares" },
  { value: "routes", label: "Rotas" },
  { value: "data", label: "Dados e transporte" },
] as const;
type SearchType = typeof searchTypes[number]["value"];
function readSearchType(value: string | null): SearchType {
  return searchTypes.find(item => item.value === value)?.value ?? "todos";
}

export default function SearchPage() {
  const [, setLocation] = useLocation();
  const rawSearch = useSearch();
  const params = useMemo(() => new URLSearchParams(rawSearch), [rawSearch]);
  const [searchType, setSearchType] = useState<SearchType>(() => readSearchType(params.get("tipo")));
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState(() => params.get("q") || "");
  const [query, setQuery] = useState(() => (params.get("q") || "").trim());
  const [recents, setRecents] = useState(getRecentSearches);
  const [expanded, setExpanded] = useState(false);
  const [resultLimit, setResultLimit] = useState(6);
  const online = useOnlineStatus();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === inputRef.current)
        inputRef.current?.blur();
    };
    const refreshRecents = () => setRecents(getRecentSearches());
    window.addEventListener("keydown", onKey);
    window.addEventListener(mobilePreferenceEvent, refreshRecents);
    window.addEventListener(localDataEvent, refreshRecents);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(mobilePreferenceEvent, refreshRecents);
      window.removeEventListener(localDataEvent, refreshRecents);
    };
  }, []);

  useEffect(() => {
    const next = params.get("q") || "";
    setSearchType(readSearchType(params.get("tipo")));
    setInput(next);
    setQuery(next.trim());
    setResultLimit(6);
  }, [params]);

  // Only the general and company tabs need the optional 21k-record catalog.
  // Service, fuel, route and public-data tabs stay light even for deep-linked
  // queries; switching back to All/Companies restores complete offline search.
  const showBusinesses = searchType === "todos" || searchType === "businesses";
  const companies = useBusinessCatalog(showBusinesses && query.trim().length >= 2);
  const allBusinesses = useMemo(
    () => searchBusinesses(companies.items, query),
    [companies.items, query],
  );
  const allResults = useMemo(() => getUniversalSearchResults(query), [query]);
  const businessResults = showBusinesses ? allBusinesses : [];
  const businessCountKnown = companies.items.length > 0;
  const results = {
    services: searchType === "todos" || searchType === "services" ? allResults.services : [],
    stations: searchType === "todos" || searchType === "stations" ? allResults.stations : [],
    places: searchType === "todos" || searchType === "places" ? allResults.places : [],
    routes: searchType === "todos" || searchType === "routes" ? allResults.routes : [],
    dataResources: searchType === "todos" || searchType === "data" ? allResults.dataResources : [],
    transitFares: searchType === "todos" || searchType === "data" ? allResults.transitFares : [],
    total: searchType === "todos" ? allResults.total : searchType === "businesses" ? 0
      : searchType === "data" ? allResults.dataResources.length + allResults.transitFares.length
      : allResults[searchType].length,
  };
  const typeCounts = { todos: businessCountKnown ? allResults.total + allBusinesses.length : allResults.total + "+",
    businesses: businessCountKnown ? allBusinesses.length : "…",
    services: allResults.services.length, stations: allResults.stations.length, places: allResults.places.length,
    routes: allResults.routes.length, data: allResults.dataResources.length + allResults.transitFares.length };
  const selectType = (type: SearchType) => {
    setSearchType(type);
    setResultLimit(6);
    const nextParams = new URLSearchParams();
    if (query) nextParams.set("q", query);
    if (type !== "todos") nextParams.set("tipo", type);
    setLocation(appUrl("/buscar") + (nextParams.size ? "?" + nextParams.toString() : ""));
  };
  const defaultRoutes = useMemo(() => getLocalRoutePresets().slice(0, 4), []);
  const search = (value: string) => {
    const next = value.trim();
    setInput(next);
    setQuery(next);
    setSearchType("todos");
    setResultLimit(6);
    if (next) rememberSearch(next);
    setLocation(
      appUrl("/buscar") + (next ? "?q=" + encodeURIComponent(next) : "")
    );
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Repeating a filtered search must not opt into the full business catalog.
    if (query && input.trim() === query && searchType !== "todos") {
      setInput(query);
      rememberSearch(query);
      return;
    }
    search(input);
  };
  const openGoogleMapsSearch = (value: string) => {
    if (!online) return;
    window.open(
      "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(value),
      "_blank",
      "noopener,noreferrer"
    );
  };

  const openQuick = (action: (typeof quickActions)[number]) => {
    if (action.kind === "internal") {
      setLocation(appUrl("/postos") + "?q=postos");
      return;
    }
    if (action.kind === "routes") {
      setLocation(appUrl("/planejar"));
      return;
    }
    if (action.kind === "services" && action.query === "emergencia") {
      setLocation(appUrl("/servicos") + "?emergencia=1#emergency-strip-title");
      return;
    }
    if (action.kind === "services") {
      setLocation(
        appUrl("/servicos") +
          (action.query ? "?categoria=" + encodeURIComponent(action.query) : "")
      );
      return;
    }
    if (action.kind === "places") {
      search(action.query);
      return;
    }
    if (action.kind === "data") {
      const resourceId = "resourceId" in action ? action.resourceId : undefined;
      setLocation(
        appUrl("/dados") +
          (resourceId
            ? "?recurso=" + encodeURIComponent(resourceId)
            : action.query === "transporte"
              ? "#transporte"
              : "")
      );
      return;
    }
    if (action.kind === "nearby") {
      // Pass only the user's intent in the URL. Stations asks for location
      // locally and keeps the GPS fix out of browser history/shareable links.
      setLocation(appUrl("/postos") + "?q=postos&perto=1");
      return;
    }
  };
  const openRoute = (destination: string) => {
    rememberSearch(destination);
    setLocation(
      appUrl("/planejar") +
        "?destino=" +
        encodeURIComponent(destination) +
        "&auto=1"
    );
  };
  const renderQuick = (action: (typeof quickActions)[number]) => {
    const Icon = action.icon;
    return (
      <button
        key={action.label}
        type="button"
        aria-label={action.label}
        onClick={() => openQuick(action)}
        className="premium-card flex min-h-20 min-w-0 items-center gap-2 rounded-2xl p-3 text-left"
      >
        <Icon className="size-5 shrink-0 text-primary" />
        <span className="min-w-0">
          <span className="block break-words text-sm font-bold">
            {action.label}
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-foreground/75">
            {action.hint}
          </span>
        </span>
      </button>
    );
  };

  return (
    <main className="premium-surface visual-shell min-h-[100dvh] w-full min-w-0 bg-background pb-28 text-foreground md:pb-12">
      <div className="mx-auto w-full min-w-0 max-w-5xl px-4 pt-5 sm:px-8 sm:pt-8">
        <header>
          <p className="text-xs font-bold uppercase tracking-[.12em] text-primary">
            Águas Lindas de Goiás
            <span className="hidden sm:inline"> · Ctrl/⌘ K</span>
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-.06em] sm:text-4xl">
            Encontre e vá.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-foreground/75">
            Busque pelo nome, bairro ou pelo que precisa resolver.
          </p>
        </header>
        <form
          onSubmit={submit}
          className="premium-search mt-4 flex min-h-14 w-full min-w-0 items-center gap-2 rounded-2xl border border-primary/25 bg-card px-3"
        >
          <SearchIcon className="size-5 shrink-0 text-primary" />
          <input
            ref={inputRef}
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder="Ex.: CRAS, falta de luz, bairro"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-foreground/70"
            autoComplete="off"
            enterKeyHint="search"
            aria-label="Buscar locais e serviços"
            aria-keyshortcuts="Control+K Meta+K"
          />
          {input && (
            <button
              type="button"
              onClick={() => {
                search("");
                inputRef.current?.focus();
              }}
              className="grid size-11 shrink-0 place-items-center rounded-xl text-foreground/75"
              aria-label="Limpar busca"
            >
              <X className="size-4" />
            </button>
          )}
          <button
            type="submit"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"
            aria-label="Pesquisar"
          >
            <ArrowRight className="size-5" />
          </button>
        </form>
        {!online && (
          <p
            role="status"
            className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-primary"
          >
            <WifiOff className="mt-0.5 size-4 shrink-0" />
            Você está offline. A busca usa os dados salvos neste aparelho.
          </p>
        )}

        {query ? (
          <div className="mt-3 space-y-2" aria-label="Resultados da busca">
            <div role="group" aria-label="Tipos de resultado" className="mobile-scroll-x flex max-w-full gap-2 overflow-x-auto overscroll-x-contain pb-1">
              {searchTypes.map(type => <button key={type.value} type="button" aria-pressed={searchType === type.value}
                onClick={() => selectType(type.value)}
                className={"min-h-11 shrink-0 rounded-xl border px-3 text-sm font-bold " + (searchType === type.value ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-foreground")}>
                {type.label} <span className="text-xs">({typeCounts[type.value]})</span>
              </button>)}
            </div>
            <p
              role="status"
              aria-live="polite"
              className="break-words text-sm text-foreground/80"
            >
              {showBusinesses && companies.loading && !results.total
                ? "Buscando no catálogo de empresas…"
                : (results.total + businessResults.length)
                ? (results.total + businessResults.length) + " resultado(s)" +
                  (showBusinesses && !businessCountKnown ? " · empresas pendentes." : " para “" + query + "”")
                : "Nenhum resultado local para “" + query + "”."}
            </p>
            {results.services.length > 0 && (
              <section aria-labelledby="search-services-title">
                <h2 id="search-services-title" className="text-lg font-bold">
                  Serviços públicos{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.services.length})
                  </span>
                </h2>
                {results.services.length > resultLimit && (
                  <button
                    type="button"
                    onClick={() =>
                      setLocation(
                        appUrl("/servicos") + "?q=" + encodeURIComponent(query)
                      )
                    }
                    className="mt-3 min-h-11 w-full rounded-xl border border-primary/30 px-3 py-2 text-sm font-bold"
                  >
                    Ver todos os {results.services.length} serviços encontrados
                  </button>
                )}
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.services.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={Landmark}
                      title={item.name}
                      detail={item.description}
                      source={item.sourceLabel}
                      onClick={() =>
                        setLocation(
                          appUrl("/servicos") +
                            "?servico=" +
                            encodeURIComponent(item.id)
                        )
                      }
                    />
                  ))}
                </div>
              </section>
            )}
            {showBusinesses && query.trim().length >= 2 && (
              <section aria-labelledby="search-businesses-title">
                <h2 id="search-businesses-title" className="text-lg font-bold">Empresas do catálogo <span className="text-sm font-normal text-foreground/75">({businessCountKnown ? businessResults.length : "…"})</span></h2>
                {!businessCountKnown && <p className="mt-1 text-xs text-muted-foreground">Empresas ainda não contabilizadas.</p>}
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Arquivo importado · situação informada no cadastro, sem confirmação de funcionamento atual. Consulte a ficha e confirme o endereço.</p>
                {companies.loading && <p role="status" className="mt-2 text-sm">Carregando empresas sem interromper a busca…</p>}
                {companies.error && <button type="button" onClick={companies.retry} className="mt-2 min-h-11 rounded-xl border border-border px-3 text-sm">Tentar carregar empresas novamente</button>}
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {businessResults.slice(0, resultLimit).map(item => <ResultCard key={item.id} icon={item.category === "alimentacao" ? Utensils : Store} title={item.name} detail={item.business?.sector + " · " + (item.address ?? "Endereço não informado")} source={"CNPJ " + item.business?.cnpj} onClick={() => setLocation(appUrl("/mapa") + "?q=" + encodeURIComponent(item.business?.cnpj ?? item.name) + (hasBusinessName(item.name) ? "" : "&empresas=cnpj"))} />)}
                </div>
                {!companies.loading && !companies.error && !businessResults.length && <p className="mt-2 text-sm text-muted-foreground">Nenhuma empresa correspondente no arquivo. Os demais resultados continuam disponíveis.</p>}
              </section>
            )}
            {results.transitFares.length > 0 && (
              <section aria-labelledby="search-transit-title">
                <h2 id="search-transit-title" className="text-lg font-bold">
                  Transporte do Entorno{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.transitFares.length})
                  </span>
                </h2>
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.transitFares.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={BusFront}
                      title={item.origin + " → " + item.destination}
                      detail={
                        item.operator +
                        " · tarifa " +
                        item.fare.toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        }) +
                        " · desde " +
                        item.effectiveFrom
                      }
                      source={item.sourceLabel}
                      onClick={() =>
                        setLocation(appUrl("/dados") + "#transporte")
                      }
                    />
                  ))}
                </div>
              </section>
            )}
            {results.stations.length > 0 && (
              <section aria-labelledby="search-stations-title">
                <h2 id="search-stations-title" className="text-lg font-bold">
                  Postos{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.stations.length})
                  </span>
                </h2>
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.stations.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={Fuel}
                      title={item.displayName}
                      detail={
                        item.address ||
                        item.neighborhood ||
                        "Endereço não consolidado"
                      }
                      source={
                        item.dataOrigin === "ANP"
                          ? "Fonte: ANP"
                          : "Catálogo local"
                      }
                      onClick={() =>
                        setLocation(
                          appUrl("/local/" + encodeURIComponent(item.id))
                        )
                      }
                    />
                  ))}
                </div>
              </section>
            )}
            {results.places.length > 0 && (
              <section aria-labelledby="search-places-title">
                <h2 id="search-places-title" className="text-lg font-bold">
                  Lugares e comércio{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.places.length})
                  </span>
                </h2>
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.places.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={
                        item.category === "alimentacao"
                          ? Utensils
                          : item.category === "compras"
                            ? ShoppingBag
                            : MapPin
                      }
                      title={item.name}
                      detail={item.detail + " · " + item.address}
                      source={item.sourceLabel}
                      onClick={() => openRoute(item.mapQuery)}
                    />
                  ))}
                </div>
              </section>
            )}
            {results.routes.length > 0 && (
              <section aria-labelledby="search-routes-title">
                <h2 id="search-routes-title" className="text-lg font-bold">
                  Outros destinos{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.routes.length})
                  </span>
                </h2>
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.routes.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={Route}
                      title={item.label}
                      detail={item.detail}
                      onClick={() => openRoute(item.destination)}
                    />
                  ))}
                </div>
              </section>
            )}
            {results.dataResources.length > 0 && (
              <section aria-labelledby="search-data-title">
                <h2 id="search-data-title" className="text-lg font-bold">
                  Dados e fontes{" "}
                  <span className="text-sm font-normal text-foreground/75">
                    ({results.dataResources.length})
                  </span>
                </h2>
                <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                  {results.dataResources.slice(0, resultLimit).map(item => (
                    <ResultCard
                      key={item.id}
                      icon={Database}
                      title={item.title}
                      detail={item.description}
                      source={item.sourceLabel}
                      onClick={() =>
                        setLocation(
                          appUrl("/dados") +
                            "?recurso=" +
                            encodeURIComponent(item.id)
                        )
                      }
                    />
                  ))}
                </div>
              </section>
            )}
            {[businessResults, results.stations, results.places, results.routes, results.dataResources, results.transitFares].some(
              items => items.length > resultLimit
            ) && (
              <button
                type="button"
                onClick={() => setResultLimit(limit => limit + 12)}
                className="min-h-12 w-full rounded-xl border border-border/20 px-3 text-sm font-bold"
              >
                Mostrar mais resultados
              </button>
            )}
            <section
              className="premium-card rounded-2xl border border-border/15 bg-card p-4"
              aria-label="Ajuda para encontrar"
            >
              <p className="text-sm leading-relaxed text-foreground/80">
                {results.total + businessResults.length > 0
                  ? "Ainda não encontrou o que precisa?"
                  : "Tente o nome do serviço ou do bairro, ou consulte a central."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={appUrl("/servicos")}
                  className="inline-flex min-h-11 items-center rounded-xl border border-border/20 px-3 text-sm font-bold"
                >
                  Abrir central de serviços
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    openGoogleMapsSearch(query + ", Águas Lindas de Goiás, GO")
                  }
                  disabled={!online}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border/20 px-3 py-2 text-sm font-bold disabled:opacity-60"
                >
                  <ExternalLink className="size-4" />
                  Buscar no Google Maps · online
                </button>
              </div>
            </section>
          </div>
        ) : (
          <>
            <section className="mt-5" aria-labelledby="search-primary-title">
              <h2
                id="search-primary-title"
                className="text-sm font-bold text-foreground/80"
              >
                O que você precisa?
              </h2>
              <div
                className="mt-2 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4"
                aria-label="Ações essenciais"
              >
                {quickActions.slice(0, 4).map(renderQuick)}
              </div>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls="search-more-actions"
                onClick={() => setExpanded(value => !value)}
                className="mt-2 flex min-h-11 w-full items-center justify-between rounded-xl border border-border/15 px-3 text-sm font-bold"
              >
                {expanded
                  ? "Menos opções"
                  : "Mais opções: postos, comércio e outras categorias"}
                <ChevronDown
                  className={
                    "size-4 shrink-0 " + (expanded ? "rotate-180" : "")
                  }
                />
              </button>
              <div id="search-more-actions" hidden={!expanded}>
                <div
                  className="mt-2 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3"
                  aria-label="Ações para explorar"
                >
                  {quickActions.slice(4).map(renderQuick)}
                </div>
              </div>
            </section>
            {recents.length > 0 && (
              <section className="mt-5" aria-labelledby="search-recent-title">
                <h2
                  id="search-recent-title"
                  className="text-sm font-bold text-foreground/80"
                >
                  Pesquisas recentes
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {recents.map(item => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => search(item)}
                      className="min-h-11 max-w-full break-words rounded-2xl border border-border/15 bg-card px-3 py-2 text-left text-sm text-foreground/85"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section
              className="mt-5"
              aria-labelledby="search-default-routes-title"
            >
              <h2
                id="search-default-routes-title"
                className="text-lg font-bold"
              >
                Rotas prontas
              </h2>
              <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                {defaultRoutes.map(item => (
                  <ResultCard
                    key={item.id}
                    icon={Route}
                    title={item.label}
                    detail={item.detail}
                    onClick={() => openRoute(item.destination)}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setLocation(appUrl("/planejar") + "?destinos=1")}
                className="mt-3 min-h-12 w-full rounded-xl border border-accent/25 px-3 py-2 text-sm font-bold text-accent"
              >
                Todos os destinos disponíveis ·{" "}
                {ALL_LOCAL_ROUTE_DESTINATIONS.length} locais
              </button>
            </section>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Link
                href={appUrl("/servicos") + "?salvos=1"}
                className="flex min-h-12 items-center gap-2 rounded-xl border border-border/15 px-3 text-sm font-bold"
              >
                <Bookmark className="size-4 text-primary" />
                Meus serviços salvos
              </Link>
              <Link
                href={appUrl("/ajuda") + "#offline-readiness-title"}
                className="flex min-h-12 items-center gap-2 rounded-xl border border-border/15 px-3 text-sm font-bold"
              >
                <WifiOff className="size-4 text-accent" />
                Preparar acesso offline
              </Link>
            </div>
          </>
        )}
        <footer className="mt-6 pb-4 text-sm leading-relaxed text-foreground/70">
          Contatos e referências podem mudar. Confira a fonte do serviço antes
          de sair.
        </footer>
      </div>
    </main>
  );
}
