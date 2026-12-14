# Auditoria de links da Central de Serviços

O catálogo de serviços públicos utiliza URLs e datas declaradas em `client/src/lib/publicServices.ts`. Essa auditoria **não corrige os cadastros automaticamente** e não deve transformar falhas de conexão temporárias em remoções de serviços.

## Revisão das 96 pendências em 14/12/2026

A segunda rodada leu as fontes correspondentes às 96 fichas que continuavam
sem data de consulta na PR #586. Foi possível registrar `sourceCheckedAt` em
92 delas. O catálogo agora possui **153 de 157 fichas com data de consulta**;
as quatro restantes permanecem sem data porque o conteúdo específico não pôde
ser lido. Não foram alteradas as datas de conferência anteriores em `verifiedAt`.

O [registro por ficha](public-service-source-review-2026-12-14.json) reúne as
URLs consultadas, os campos sustentados, as alterações e as limitações. Das
96 fichas desta rodada, 72 têm conteúdo suficiente para os campos indicados,
20 têm consulta parcial ou fontes divergentes e quatro estão bloqueadas.
Esses estados descrevem a revisão documental, sem certificar atendimento
efetivo. Uma consulta parcial recebe data somente quando houve leitura do
conteúdo pertinente, com a limitação registrada.

Foram corrigidos conteúdos de 36 fichas, além das datas. Entre os ajustes:

- A [lista da PCGO de junho de 2026](https://goias.gov.br/policiacivil/wp-content/uploads/sites/71/2026/06/Lista-Telefonica-2026.pdf), páginas 3 e 11, sustenta o endereço e o celular da 17ª DRP. O catálogo e o atalho de rota usam o mesmo endereço. A divergência com a página de regionais permanece avisada.
- O [diretório do Detran](https://goias.gov.br/detran/telefones-enderecos-e-horarios-de-atendimento/) informa endereço, e-mail e horário da Ciretran de Águas Lindas, mas a lista como sem telefone. O número antigo deixou de ser oferecido na ficha, sem afirmar que foi desativado.
- A ficha do SEI passa a apresentar cadastro e suporte ao usuário externo. O link de ação aponta ao sistema SEI, e os contatos vêm da [página municipal do CPD](https://aguaslindasdegoias.go.gov.br/estrutura/secretaria-de-administracao/assessoria-de-gestao-de-informacao-transparencia-e-processamento-de-dados/). O WhatsApp é identificado como exclusivo desse canal.
- A orientação sobre óbitos passou a citar a [Lei 1.889/2026](https://legislacao.aguaslindasdegoias.go.gov.br/leis/1693), art. 24, após identificar a revogação da referência anterior. A norma confirma a estrutura administrativa, sem fornecer endereço, contato direto ou plantão.
- O aviso eleitoral foi atualizado para a [reabertura do cadastro em 03/11/2026](https://www.tse.jus.br/comunicacao/noticias/2026/Novembro/justica-eleitoral-reabre-o-cadastro-eleitoral-nesta-terca-feira-3). Foram revisados também os canais da Anatel e de Desenvolvimento Econômico e substituídas fontes que não expunham conteúdo legível.

### Fontes que continuam pendentes

| Ficha | Resultado da tentativa | Condição para concluir |
| --- | --- | --- |
| `medicamentos-sus-municipal` | Acesso ao conteúdo específico bloqueado. | Ler a lista vigente e identificar sua publicação. |
| `medicamentos-alto-custo-municipal` | Acesso ao conteúdo específico bloqueado. | Conferir o fluxo municipal e os canais responsáveis. |
| `estoque-farmacias-publicas` | Conteúdo não obtido, inclusive por timeout. | Ler o estoque publicado e sua data de atualização. |
| `regulacao-municipal-lista-espera` | Acesso ao conteúdo específico bloqueado. | Confirmar a publicação e a atualização, sem coletar dados de pacientes. |

Menus, resultados de busca e listas históricas não foram usados como prova de
consulta dessas quatro páginas. Cada ficha recebeu uma nota específica; a
data da tentativa está no registro de evidências, sem preencher `sourceCheckedAt`.

A auditoria estática passou com **157 fichas, 139 URLs distintas, nove fontes
compartilhadas, quatro datas ausentes e nenhum erro estrutural**. Ela não
substitui a leitura das fontes. Não houve telefonema, solicitação de serviço,
cadastro, pagamento, consulta pessoal ou visita às unidades.

O [roteiro de validação em aparelho](../android-connectivity-validation-389.md)
agora inclui cinco casos específicos para os dados desta PR. Todos permanecem
**não executados em aparelho físico**. Os testes automatizados devem ser
reportados separadamente e não encerram essa pendência.

## Primeira rodada de conteúdo em 14/12/2026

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

Na primeira rodada de `npm run audit:service-links`, as fichas sem data de consulta passaram de
113 para 96 entre 157 fichas. As 130 URLs distintas passaram na validação
estrutural. Esses números registram o estado anterior à revisão das 96
pendências descrita acima.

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

## Histórico de 14/12/2026: datas compartilhadas (#369)

Em `client/src/lib/publicServiceLinkAudit.ts`, o inventário guardava a última
data lida para uma URL compartilhada. Agora `lastDeclaredCheck` representa a
data válida mais recente entre as fontes em DD/MM/AAAA. Fica nula se nenhuma
for válida. Essa data não comprova a revisão de todas as fichas da URL.

A regressão em `client/src/lib/publicServiceLinkAudit.test.ts` inverte a ordem
das fichas e inclui 31/02/2026. Com `npm test -- publicServiceLinkAudit.test.ts`,
a base 643984b aceitou essa data impossível (1 falha em 14). Após a correção,
14 passaram. Naquela rodada, as 44 datas declaradas no catálogo permaneceram inalteradas.

Em `npm run audit:service-links -- --live --limit=3`, foram inventariadas
157 fichas, 130 URLs distintas e 10 fontes compartilhadas, sem erro estrutural.
113 fichas não tinham data declarada. As consultas a acesso.gov.br e às páginas
municipais de estoque de medicamentos e fila de regulação ficaram inconclusivas.
Repetir com `--json` e conferir o conteúdo oficial antes de datar as fichas.
