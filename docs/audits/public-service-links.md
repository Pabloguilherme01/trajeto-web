# Auditoria de links da Central de Serviços

O catálogo de serviços públicos utiliza URLs e datas declaradas em `client/src/lib/publicServices.ts`. Essa auditoria **não corrige os cadastros automaticamente** e não deve transformar falhas de conexão temporárias em remoções de serviços.

## Consulta de conteúdo em 14/12/2026

Quatorze páginas oficiais responderam HTTP 200 em consultas HTTPS individuais.
A revisão comparou o conteúdo publicado com as fichas, sem ligar para os
canais ou simular atendimento. A data de consulta fica em `sourceCheckedAt`.
A data de conferência anterior em `verifiedAt` foi preservada. O cartão mostra
as duas datas quando distintas.

| Ficha e fonte | Evidência consultada |
| --- | --- |
| [heal](https://goias.gov.br/saude/heal/) | A SES-GO informa endereço, recepção e especialidades. Horários de visita e ouvidoria não confirmam atendimento geral contínuo. Retiradas as afirmações de abertura permanente e pronto atendimento. |
| [vapt-vupt](https://www.vaptvupt.goias.gov.br/unidade/aguas-lindas-de-goias) | Rua Um, 2210, órgãos atendidos, dias e horários da unidade e acesso ao agendamento. |
| [ligue-180](https://www.gov.br/mulheres/pt-br/ligue180) | Ligação gratuita, atendimento diário 24 horas e orientação para emergências policiais. |
| [disque-100](https://www.gov.br/pt-br/servicos/denunciar-violacao-de-direitos-humanos) | Atendimento diário 24 horas, chat e videochamada em Libras. |
| [ouvsus-136](https://www.gov.br/saude/pt-br/canais-de-atendimento/ouvsus) | Teleatendimento 136 de segunda a sexta das 8h às 20h e sábado das 8h às 18h. |
| [farmacia-popular](https://www.gov.br/saude/pt-br/composicao/sectics/farmacia-popular/publicacoes/farmacias-participante-do-programa-farmacia-popular/view) | Página da lista de participantes com referência em 30/11/2026. Estoques e unidades individuais não foram validados. |
| [meu-sus-digital](https://www.gov.br/saude/pt-br/composicao/seidigi/meususdigital/perguntas-e-respostas/cidadao/2-quais-os-servicos-que) | Carteira de vacinação, histórico e número do CNS. Nenhum acesso a dados pessoais. |
| [carteira-autista-goias](https://goias.gov.br/social/carteira-de-identificacao-do-autista/) | WhatsApp estadual e procedimento para identificar o órgão cadastrado no município. |
| [tarifa-social-energia](https://www.gov.br/aneel/pt-br/assuntos/tarifas/tarifa-social) | Critérios do Cadastro Único e BPC, titularidade e concessão automática para famílias elegíveis. |
| [upa-mansoes-odisseia](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-saude-2/upa/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [caps](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-saude-2/caps-centro-de-atencao-psicossocial/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [conselho-tutelar](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/conselho-tutelar/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [cras-1](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/centro-de-referencia-da-assistencia-social-cras-i-jardim-brasilia/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [cadunico](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [cras-2](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [cras-3](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/) | Telefone, horário e endereço da unidade na ficha municipal. |
| [creas](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-assistencia-social-cidadania-e-juventude/) | Telefone, horário e endereço da unidade na ficha municipal. |

Em `npm run audit:service-links`, as fichas sem data de consulta passaram de
113 para 96 entre 157 fichas. As 130 URLs distintas passaram na validação
estrutural. Prosseguir com a leitura das fontes pendentes, mantendo as datas
originais até haver evidência específica.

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
