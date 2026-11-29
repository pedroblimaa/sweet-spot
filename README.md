# Vale a Promo

Ranking de promoções de jogos de PC. Ordena pelo que importa: **jogo bom × preço bom de verdade**.
Um jogo nota 95 com 5% de desconto fica lá embaixo; um jogo nota 85 no menor preço da história sobe.

## Rodar

```powershell
npm run setup   # primeira vez: instala raiz, api e web
npm run dev     # API em :3000 e site em http://localhost:4200
```

A primeira busca leva uns 20 s (puxa ~800 ofertas do CheapShark); depois fica em cache por 30 min.

## Como o ranking funciona

| Etapa | Regra | Onde |
|---|---|---|
| Nota | Metacritic (60%) + Steam (40%). A % da Steam usa o limite inferior de Wilson (98% de 50 reviews < 94% de 200 mil) e desconta 10 pontos para ficar na escala do Metacritic | `api/src/ranking/quality.ts` |
| Preço | 40% desconto + 60% proximidade do menor preço histórico | `api/src/ranking/rank-score.ts` |
| Posição | `100 × qualidade^0.75 × preço` | `rank-score.ts` |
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

Um projeto só, com dois [services](https://vercel.com/docs/services) (`vercel.json`): `web` (Angular) atende o site e `api` (NestJS) atende `/api/*`.
O `proxy.ts` pede usuário e senha antes de qualquer página ou chamada.

Variáveis de ambiente do projeto na Vercel:

| Variável | Obrigatória | Para quê |
|---|---|---|
| `SITE_USER`, `SITE_PASSWORD` | sim | Login do site. Sem elas o site responde 503 |
| `ITAD_API_KEY` | não | Mesma chave do `api/.env` |
| `GGDEALS_API_KEY` | não | Mesma chave do `api/.env` |
