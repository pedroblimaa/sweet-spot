# AGENTS.md

Sweet Spot: ranking de promoções de jogos de PC por **qualidade × quão perto o preço está do menor da história**.
Monorepo com `api/` (NestJS 12) e `web/` (Angular 22), publicado na Vercel com senha.
Regras do ranking e fontes de dados: [README.md](README.md).

## Comandos

```bash
npm run setup          # primeira vez: instala raiz, api e web
npm run dev            # API em :3000 + site em http://localhost:4200 (proxy /api → :3000)
npm test               # testes da API: unitários, integração e e2e (Vitest)
npm --prefix web run build
```

Antes de dar uma tarefa por feita: `npm test`, `ng build` sem avisos e o site aberto no navegador na tela afetada.

## Testes

- Cada implementação deve incluir e executar testes unitários, de integração e e2e dos comportamentos afetados.
- Use mocks para serviços externos e recursos que não possam ser reproduzidos localmente.
- Informe testes que falharam, não foram executados ou ficaram pendentes, com o motivo.

## Onde fica cada coisa

| Caminho | O quê |
|---|---|
| `api/src/sources/<fonte>/` | Um cliente por API externa (CheapShark, Steam, ITAD, GG.deals, câmbio), cada um com seu cache |
| `api/src/ranking/` | Funções puras de nota, pontuação e títulos, com testes |
| `api/src/deals/` | Agrupa candidatos, junta as fontes e monta o ranking (`deals.service.ts`, `deal-assembler.ts`) |
| `api/src/deals/deal.contract.ts` | Tipos da resposta da API. O site importa direto como `@contract` |
| `api/src/stores/store-catalog.ts` | Lojas, ids no CheapShark/ITAD e quais vêm ligadas por padrão |
| `api/src/ps5/` | Ranking PS5, coleta agendada (`ps5-sync.service.ts`), CLI e banco Turso (`persistence/`, migrações versionadas) |
| `api/src/config/env.ts` | Variáveis de ambiente validadas com zod |
| `api/src/server.ts` | Sobe o Nest localmente. `main.ts` existe só para a Vercel |
| `web/src/app/core/` | Chamada da API, filtros e lista de ocultos (ambos no `localStorage`), dinheiro |
| `web/src/app/ranking/` | Página, cartão, barra de filtros e painel de ocultos |
| `proxy.ts`, `vercel.json` | Login do site e roteamento na Vercel |

## Convenções

- **Contrato único:** mudou a resposta da API, mude `deal.contract.ts`. Não duplique tipos no `web/`.
- **Fontes externas:** toda chamada passa por `fetchJson` (User-Agent genérico, timeout, retry em 429), por um `TtlCache` e, se faz várias chamadas, por um `createLimiter`. Fonte que falha é logada e marcada como desligada; o ranking sai com o que as outras deram.
- **Dinheiro:** cada valor carrega a moeda (`Money`). Nunca compare BRL com USD sem converter pela cotação.
- **Ranking:** regra nova vira função pura em `ranking/` com teste ao lado (`*.spec.ts`).
- **Termos das APIs:** links do CheapShark vão pelo redirect deles (`dealUrl`). Dados e links do ITAD não podem ser alterados, e o site não pode virar concorrente público do ITAD (por isso a senha).
- **Angular:** componentes standalone, `OnPush`, signals, `httpResource`, locale pt-BR. Tudo que aparece ou some tem animação (`animate.enter` / `animate.leave`).
- **UI/UX:** antes de mexer em tela, leia [docs/ux-guide.md](docs/ux-guide.md) (o mínimo de informação, um destaque por card, ícones convencionais com `aria-label`) e passe pelo checklist dele.
- **API em CommonJS:** imports relativos terminam em `.js`, sem top-level `await`. Não volte para ESM (quebra na Vercel).
- **Segredos:** só em `api/.env` (local) e nas variáveis do projeto na Vercel. Nunca no código nem em commit.
- **Texto:** interface e docs em pt-BR; código e comentários em inglês.

## Deploy

```bash
npx vercel@latest deploy --prod
```

O deploy tem armadilhas de bugs da Vercel: **leia [docs/deploy-vercel.md](docs/deploy-vercel.md) antes de mexer em `vercel.json`, `proxy.ts`, `api/src/main.ts` ou nos scripts de build da API.**

## Git

Commit e push só quando pedirem. Mensagens em pt-BR.
