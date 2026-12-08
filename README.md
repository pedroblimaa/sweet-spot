# Sweet Spot

Ranking de promoções de jogos de PC e PS5. Combina **qualidade, popularidade e desconto**.
Configuração da coleta de PS5, Turso e testes: [docs/ps5.md](docs/ps5.md).
As notas do Metacritic e da Steam valem 25% cada, a popularidade vale 15%, o desconto 25% e a recência 10%.

## Rodar

```powershell
npm run setup   # primeira vez: instala raiz, api e web
npm run dev     # API em :3000 e site em http://localhost:4200
```

A primeira busca leva de 10 a 40 s (puxa ~800 ofertas do CheapShark); depois fica em cache por 30 min.

## Como o ranking funciona

| Etapa | Regra | Onde |
|---|---|---|
| Pesos | Mapa único: Metacritic 25%, Steam 25%, popularidade 15%, desconto 25%, recência 10% | `api/src/ranking/ranking-policy.ts` |
| Qualidade | Metacritic e Steam têm 25% cada; Steam usa Wilson e exige pelo menos 200 avaliações. Nota ausente rende zero no respectivo critério, sem transferir peso. O filtro de nota mínima usa a média das avaliações disponíveis, antes dessa penalização | `api/src/ranking/quality.ts` |
| Popularidade | Escala logarítmica: 100 avaliações = 20; 1 mil = 40; 10 mil = 60; 100 mil = 80; 1 milhão ou mais = 100. Até 10 = 0 | `api/src/ranking/popularity.ts` |
| Recência | `100 × 0,5^(idade/5)`, pelo ano atual em São Paulo. Lançamento = 100; 5 anos = 50; 10 anos = 25. Ano ausente ou inválido recebe 0 (perde todo o bônus de recência); ano futuro não ganha bônus extra | `api/src/ranking/recency.ts` |
| Posição | Soma ponderada dos cinco fatores, de 0 a 100, arredondada a uma casa. O filtro de nota mínima considera só a qualidade | `api/src/ranking/rank-score.ts` |
| Histórico | Mantém o selo; desempata pontuações iguais pela proximidade do menor preço. Histórico conhecido vem antes do desconhecido; id resolve os empates restantes | `api/src/ranking/rank-score.ts` |
| Limpeza | Sem DLC/trilha sonora/expansão, uma entrada por jogo (edições GOTY/Deluxe juntas), "Não me interessa" some de vez (lista salva no navegador) | `titles.ts`, `game-candidates.ts`, `hidden-games.store.ts` |

## Fontes

| Fonte | Chave | O que traz |
|---|---|---|
| CheapShark | não precisa | Ofertas de 12 lojas (USD), Metacritic, reviews Steam, menor preço histórico |
| Loja Steam | não precisa | Preço da Steam em reais |
| Frankfurter | não precisa | Cotação do dólar (estimativa ≈ R$) |
| IsThereAnyDeal | `ITAD_API_KEY` | Preços em reais em todas as lojas, Nuuvem e Humble, menor preço histórico no Brasil |
| GG.deals | `GGDEALS_API_KEY` | Menor preço em key shop (Instant Gaming etc.), mostrado à parte com selo |

Chaves vão em `api/.env` (modelo em `api/.env.example`). Sem elas o site funciona só com as três primeiras.
O cliente da GG.deals segue a descrição pública do endpoint, mas ainda não foi testado com uma resposta real.

## Estrutura

```
api/  NestJS 12: sources/ (um cliente por API, com cache), ranking/ (funções puras + testes), deals/
web/  Angular 22 zoneless: core/ (API, filtros, ocultos, dinheiro), ranking/ (página, cartão, filtros, ocultos)
```

`npm test` roda os testes do ranking.

## Deploy na Vercel

Um projeto com dois services (`web` e `api`) atrás de login. Variáveis, comandos e o porquê do bundle da API: [docs/deploy-vercel.md](docs/deploy-vercel.md).
