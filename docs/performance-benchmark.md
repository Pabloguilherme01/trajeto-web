# Benchmark de validação — Trajeto

**Data:** 18 de agosto de 2026.  
**Escopo:** rodada de velocidade, experiência mobile, recomendação explicável e funil agregado.

| Medida | Resultado | Evidência |
|---|---:|---|
| Checagem de tipos | Aprovada | `pnpm check` |
| Suíte automatizada | 72 testes aprovados; 2 integrações ao vivo ignoradas por exigirem credencial | `pnpm test` |
| Duração da suíte | 1,98 s | execução final local |
| Build de produção | Aprovado em 2,64 s | `pnpm build` |
| Chunk do planejador | 101,42 kB; 15,14 kB gzip | saída do build |
| Chunk do mapa adiado | 2,18 kB; 1,20 kB gzip | saída do build |

O SDK de mapas é solicitado apenas quando o contêiner do mapa se aproxima do viewport, e os detalhes de um posto são deduplicados enquanto estiverem em trânsito. A paginação do Google Places usa backoff curto e limitado para o token de próxima página, em vez de espera fixa. O cache persistente contém exclusivamente `placeId` e expiração máxima de 30 dias; preços, horários, avaliações e resultados do Google não são persistidos.

Foram feitas inspeções visuais em desktop (1280×720) e mobile (375×812) para o planejador e o painel operacional. A tentativa de auditoria Lighthouse não gerou pintura confiável no navegador do ambiente; portanto, não há pontuação Lighthouse declarada neste documento.

## Limites de interpretação

As métricas de build são de artefatos locais, não uma medição de usuário real. A taxa e a velocidade de conversão devem ser acompanhadas no painel pelo funil de eventos agregados, sem dados identificáveis. O cálculo de economia líquida aparece somente quando existe referência oficial de gasolina, desvio calculado em rota real e consumo declarado.

## Transferência na instalação offline — 14/12/2026

O instalador em `client/public/sw.js` usava três listas independentes para
arquivos fixos, HTML e manifesto. Agora resolve os endereços na base da
aplicação e baixa cada recurso compartilhado uma vez por instalação.
A raiz, `index.html` e `404.html` usam a mesma resposta atualizada. Os lotes
continuam limitados a três requisições. A regressão em
`client/src/lib/serviceWorker.test.ts` também exige o arquivo exclusivo do
HTML e os recursos exclusivos do manifesto.

Medição em Chromium local, build Pages de 643984b antes e depois da alteração.
Usar três contextos novos por versão, 360 × 780, um por vez. Abrir
`buscar?q=cras&tipo=services` e aguardar o título dos serviços públicos e o
controle pelo service worker. Medir no servidor de prévia os corpos HTTP
transferidos até esse momento, incluindo o tráfego do worker e sem contar
cabeçalhos. Em seguida abrir Ajuda e preparar o pacote até a confirmação.

| Mediana de três execuções | Antes | Depois |
| --- | ---: | ---: |
| Requisições iniciais | 80 | 65 |
| Bytes iniciais | 1.243.496 | 935.679 |
| Tempo até o controle (ms) | 508 | 493 |
| Partes comerciais na busca de serviços | 0 | 0 |
| Requisições adicionais para preparar | 40 | 40 |
| Bytes adicionais para preparar | 1.850.619 | 1.850.619 |
| Partes comerciais na preparação | 38 | 38 |

Redução local de 307.817 bytes (24,75%) na primeira etapa. A variação de
tempo em localhost é pequena e não estima o desempenho em rede móvel.

As 15 requisições eliminadas correspondem a 1.490.943 bytes brutos no
build local e 305.965 bytes com gzip nível 6. Consultados separadamente no
Pages publicado com `curl --compressed` e `size_download`, os 15 caminhos
retornaram HTTP 200 e transferiram juntos 310.864 bytes. Isso mede o peso
dos recursos da versão pública anterior. A instalação após o deploy ainda
precisa ser medida. Para reproduzir, comparar as listas de requisições por
caminho, desconsiderando o parâmetro de versão do precache.
