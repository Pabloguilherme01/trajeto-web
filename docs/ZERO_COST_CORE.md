# Trajeto — política de núcleo sem custo obrigatório

O Trajeto deve permanecer útil ao cidadão sem exigir conta, assinatura, servidor pago ou API comercial.

## Regras do núcleo

1. O build público do GitHub Pages deve funcionar sem segredos.
2. Rotas essenciais devem preferir processamento local, snapshots públicos versionados e serviços abertos.
3. Toda integração comercial deve ser opcional e possuir fallback gratuito/local.
4. Nenhuma chave de API paga pode ser necessária para abrir o app, consultar dados locais, usar favoritos, calculadoras ou obter uma rota/estimativa básica.
5. Recursos offline devem continuar disponíveis quando backend, mapas ou rede falharem.
6. Localização precisa não deve ser persistida ou enviada para telemetria.
7. Uma mudança que introduza custo obrigatório no núcleo deve falhar no CI até ser redesenhada.

## Arquitetura atual do modo gratuito

- GitHub Pages: hospedagem do cliente estático.
- PWA/service worker: app shell e recursos offline.
- Snapshots versionados: dados públicos essenciais.
- OpenStreetMap/Nominatim + OSRM: melhoria online sem chave comercial.
- Estimativa local: fallback quando roteamento público não responde.
- localStorage/sessionStorage: preferências, favoritos e cache no aparelho.
- Navegadores externos: navegação atualizada sem o Trajeto pagar pela sessão.

Integrações de backend, banco, OAuth, Google Maps/Places ou equivalentes podem existir como enriquecimento opcional, mas não podem ser requisito do modo público gratuito.


## Mapas e tiles públicos

O mapa de ruas usa tiles públicos apenas para a área que o usuário está visualizando. O Trajeto não deve baixar, pré-carregar ou empacotar tiles do OpenStreetMap para uso offline. A ação de salvar no aparelho guarda somente pontos/coordenadas e dados locais dos postos, nunca o mapa-base. O provedor de tiles deve permanecer configurável por `VITE_PUBLIC_TILE_URL`, com atribuição visível e Referer limitado ao origin do site. O cache dos tiles externos fica a cargo do cache HTTP normal do navegador; o service worker do Trajeto não deve interceptar nem armazenar esses tiles.

### Base vetorial offline local

O pacote PWA inclui `aguas-lindas-offline-map.json`, uma base de 4.938 trechos de vias da área urbana de Águas Lindas, derivada de dados abertos do OpenStreetMap e distribuída com atribuição e ODbL (arquivo de licença adjacente). Esses vetores são preparados uma vez, publicados junto com o app e servidos pela mesma origem, sem consultas com coordenadas pessoais. Não são tiles baixados do servidor público. A verificação e a recuperação do pacote offline incluem esse arquivo.

Cidade, postos e prévias de rotas compartilham o mapa local. Gestos, zoom, enquadramento, temas e pontos continuam disponíveis sem conexão; falha ou corrupção da base não remove os marcadores nem a geometria da viagem. Rotas reais já salvas mantêm sua geometria; estimativas ficam tracejadas e identificadas. A base urbana não oferece recálculo viário offline, trânsito ao vivo ou cobertura nacional.


## Mapbox opcional

O Mapbox pode enriquecer rotas online quando `VITE_MAPBOX_PUBLIC_TOKEN` estiver configurado com um token público `pk` dedicado ao projeto. Ele não faz parte do núcleo obrigatório:

- carro usa `driving-traffic`; caminhada e bicicleta usam seus perfis próprios;
- alternativas válidas são comparadas e a de menor duração é escolhida;
- falha, timeout ou ausência do token cai para OSRM e estimativa local no carro; caminhada e bicicleta usam estimativa local;
- falhas ativam um cooldown curto para evitar repetição de requisições;
- requisições idênticas simultâneas são deduplicadas;
- modo Offline nunca depende do Mapbox;
- origem GPS privada continua fora dos provedores de rota do Trajeto;
- nunca usar token secreto `sk` no cliente.

Para produção, use um token público específico do Trajeto, com o menor conjunto de permissões e restrições de URL compatíveis com o GitHub Pages. A integração comercial continua opcional porque o Directions API é medido por requisições.

## Ficha de posto e navegação — 14/12/2026

A ficha usa o CNPJ com 14 dígitos para cruzar o catálogo local, o cadastro
ANP e o levantamento de preços. A pontuação original permanece visível.
A comparação anterior em `client/src/pages/Local.tsx` ignorava todas as
correspondências por comparar formatos diferentes.

Nos arquivos da base 643984b, dos 41 postos locais, 33 correspondem ao
cadastro após normalizar e agrupar as linhas da ANP. Há 27 pares de
coordenadas válidos. Sem um par válido, `client/src/lib/stationEntity.ts`
mantém a navegação por endereço. O levantamento de 27/09 a 03/10/2026 tem
referências para oito CNPJs do catálogo. Essa amostra histórica não garante
o preço atual nem o funcionamento do posto.

Para reproduzir, executar o cenário “ficha associa CNPJ” de
`e2e-pages/stations-mobile.spec.ts` no build Pages. Em 320 px, a busca por
CNPJ deve abrir a ficha, permitir salvar e preservar o favorito após recarga.
O teste compara o destino do Google Maps com o arquivo oficial sem abrir
o aplicativo externo e verifica o estado sem preço em uma resposta vazia.
