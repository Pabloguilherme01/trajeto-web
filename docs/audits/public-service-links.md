# Auditoria de links da Central de Serviços

O catálogo de serviços públicos utiliza URLs e datas declaradas em `client/src/lib/publicServices.ts`. Essa auditoria **não corrige os cadastros automaticamente** e não deve transformar falhas de conexão temporárias em remoções de serviços.

## Verificação estática (CI, sem rede)

```sh
npm run audit:service-links
```

Verifica IDs duplicados, esquemas inseguros, URLs inválidas e endereços locais. Contabiliza links compartilhados entre várias fichas sem tratá-los como duplicações de serviços. Mostra quantas fichas não possuem `sourceCheckedAt`, sem inventar datas. É executada no CI sem consultar URLs externas.

## Conferência HTTP explicitamente solicitada

```sh
npm run audit:service-links -- --live --limit=30 --json > service-links-review.json
```

Consulta **somente** os primeiros 30 links públicos únicos com HEAD e fallback GET quando necessário, sequencialmente, timeout de 8 segundos por URL.

Redirecionamentos são resolvidos manualmente, com máximo de cinco saltos e validação HTTPS de cada destino. A auditoria recusa destinos locais, IP literais, URLs com credenciais e qualquer redirecionamento que tente deixar o protocolo HTTPS; nesses casos o resultado é **não verificado**, nunca um link automaticamente removido. Para conferir mais, aumente `--limit`; nenhuma consulta HTTP acontece sem `--live`.

O relatório JSON inclui horário da checagem, links, órgãos declarados, IDs de fichas, status HTTP, hostname final e classificação. `not-found` significa HTTP 404/410 e requer confirmação; `restricted` cobre bloqueios de acesso ou limitação (401, 403, 429); `unverified` cobre falhas e indisponibilidade de rede. Um redirecionamento não comprova que o conteúdo final continua correto.

Não altere telefones, nomes, endereços ou links por um único resultado HTTP. Confira a página oficial e registre origem e data no catálogo antes de propor correção. Não envie localização de usuários, dados pessoais ou consultas privadas a esse processo.

## 14/12/2026 — Datas compartilhadas (#369)

Em `client/src/lib/publicServiceLinkAudit.ts`, o inventário guardava a última
data lida para uma URL compartilhada. Agora `lastDeclaredCheck` representa a
data válida mais recente entre as fontes em DD/MM/AAAA. Fica nula se nenhuma
for válida. Essa data não comprova a revisão de todas as fichas da URL.

A regressão em `client/src/lib/publicServiceLinkAudit.test.ts` inverte a ordem
das fichas e inclui 31/02/2026. Com `npm test -- publicServiceLinkAudit.test.ts`,
a base 643984b aceitou essa data impossível (1 falha em 14). Após a correção,
14 passaram. As 44 datas declaradas no catálogo permanecem inalteradas.

Em `npm run audit:service-links -- --live --limit=3`, foram inventariadas
157 fichas, 130 URLs distintas e 10 fontes compartilhadas, sem erro estrutural.
113 fichas não tinham data declarada. As consultas a acesso.gov.br e às páginas
municipais de estoque de medicamentos e fila de regulação ficaram inconclusivas.
Repetir com `--json` e conferir o conteúdo oficial antes de datar as fichas.
