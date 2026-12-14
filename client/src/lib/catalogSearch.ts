export function normalizeCatalogText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim().replace(/\s+/g, " ");
}

export function createCatalogSearchIndex(values: Array<string | undefined>) {
  const text = normalizeCatalogText(values.filter(Boolean).join(" ")).replace(/[ºª]/g, "");
  const tokens = new Set(text.split(/[^a-z0-9]+/i).filter(Boolean));
  return { text, tokens };
}

export function matchesCatalogTerms(
  terms: string[],
  { text, tokens }: ReturnType<typeof createCatalogSearchIndex>,
) {
  return terms.every(term => {
    const requireWholeToken = term.length <= 3 || /^\d+$/.test(term);
    return requireWholeToken ? tokens.has(term) : text.includes(term);
  });
}

function catalogTerms(query: string) {
  return normalizeCatalogText(query).replace(/[ºª]/g, "").split(" ").filter(Boolean);
}

// Only for immutable bundled records. No query strings or result arrays are retained.
export function createCatalogMatcher<T extends object>(fields: (item: T) => Array<string | undefined>) {
  const indexes = new WeakMap<T, ReturnType<typeof createCatalogSearchIndex>>();
  return (query: string) => {
    const terms = catalogTerms(query);
    return (item: T) => {
      if (!terms.length) return true;
      let index = indexes.get(item);
      if (!index) {
        index = createCatalogSearchIndex(fields(item));
        indexes.set(item, index);
      }
      return matchesCatalogTerms(terms, index);
    };
  };
}

export function matchesCatalogText(query: string, values: Array<string | undefined>) {
  const terms = catalogTerms(query);
  if (!terms.length) return true;
  return matchesCatalogTerms(terms, createCatalogSearchIndex(values));
}
