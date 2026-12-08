# Deploy na Vercel

Produção: https://sweet-spot-games.vercel.app (projeto `sweet-spot-games`). O endereço antigo, vale-a-promo.vercel.app, ainda aponta para o mesmo site.

## Como está montado

Um projeto só, com dois [services](https://vercel.com/docs/services) declarados no `vercel.json`:

| Service | Pasta | Atende | Como builda |
|---|---|---|---|
| `web` | `web/` | todo o resto | Angular, detectado pela Vercel |
| `api` | `api/` | `/api/*` (a API recebe o caminho com `/api`) | `npm run build:vercel`, entrada `src/main.ts` |

Antes de qualquer service, o `proxy.ts` (Routing Middleware) pede usuário e senha (HTTP Basic).
A única rota liberada é `/api/health`, que só diz que a API subiu.

## Variáveis de ambiente (Production)

| Variável | Obrigatória | Para quê |
|---|---|---|
| `SITE_USER`, `SITE_PASSWORD` | sim | Login do dono do site. Sem nenhum login tudo responde 503 |
| `SITE_USERS` | não | Mais logins, no formato `usuario:senha,usuario2:senha2`. Para tirar o acesso de alguém, apague o par e faça um deploy novo |
| `ITAD_API_KEY` | não | Preços em reais, Nuuvem e Humble |
| `GGDEALS_API_KEY` | não | Preço em key shop |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | para PS5 | Banco libSQL remoto de catálogo, preços e histórico |
| `CRON_SECRET` | para coleta PS5 | Token das rotinas agendadas, validado no proxy e na API. Mínimo de 32 caracteres; mais curto, as rotinas respondem 401 |
| `PS_STORE_QUERY_HASH` | não | Substitui a identificação da consulta pública da Sony se ela mudar |

PS5 usa duas rotinas diárias em `vercel.json`. Antes de ativá-las, configure o banco e a API com **Fluid Compute e duração de 300 segundos** no serviço. A execução para em 240 segundos e salva o progresso. As rotas de coleta aceitam apenas o token; as outras rotas continuam exigindo HTTP Basic. Detalhes: [ps5.md](ps5.md).

```bash
npx vercel@latest env add NOME --environment production --sensitive
```

Variável nova só vale depois de um deploy novo.

## Publicar e conferir

```bash
npx vercel@latest deploy --prod
curl https://sweet-spot-games.vercel.app/api/health          # {"ok":true} = API de pé
npx vercel@latest logs --since 15m --deployment <dpl_id>  # logs da função
npx vercel@latest inspect <dpl_id> --logs                 # log do build
```

A primeira carga depois de um deploy pode levar até ~1 min (o histórico do CheapShark é lento).
Depois o CDN guarda `/api/deals` por 15 min (`Vercel-CDN-Cache-Control` no controller).

## Por que a API sai num bundle

O modo services ainda é beta e tem dois bugs com NestJS:

- [vercel#17651](https://github.com/vercel/vercel/issues/17651): depois do build, a Vercel pega qualquer `main.js` em `dist/`, `build/` ou `output/` e ignora o `entrypoint`.
- [vercel#17712](https://github.com/vercel/vercel/issues/17712): ao rastrear dependências, a Vercel não lê arquivos com decorators e deixa os pacotes deles fora da função (`Cannot find module '@nestjs/common'`).

O contorno:

1. `build:vercel` compila com `tsc` para `.vercel-build/` (nunca `dist/`) e o esbuild gera `api/vercel/main.cjs` com todas as dependências dentro. Os módulos opcionais do Nest (`@nestjs/microservices`, `class-validator`...) ficam de fora de propósito; os avisos de `UNRESOLVED_IMPORT` no build são esperados.
2. `api/src/main.ts` não tem decorators e só faz `require('../vercel/main.cjs')`.
3. `"outputDirectory": "."` no service faz a Vercel usar `src/main.ts` em vez de procurar `dist/`.
4. Localmente o Nest sobe por `src/server.ts` (`entryFile` no `nest-cli.json`).

Não mude sem testar em produção:

- não troque `main.ts` por código com imports do Nest;
- não faça `build:vercel` escrever em `dist/`;
- não volte a API para ESM (`"type": "module"`): a função quebra com `Cannot use import statement outside a module`.

Quando os dois bugs fecharem, dá para voltar ao zero-config: apagar `build:vercel`, `main.ts` e `entrypoint`/`outputDirectory`.

## Armadilhas no Windows

- `vercel build` local falha com `EPERM ... symlink`. Teste o bundle direto: copie `api/vercel/main.cjs` para uma pasta vazia e rode `PORT=3999 node main.cjs`.
- No Git Bash, use `/c/Dev/game-deals`, não `C:\Dev\game-deals` (as barras somem).
- `vercel link` dentro de `api/` religa a **raiz** do repo a outro projeto. Rode `link` e `deploy` só na raiz e confira `.vercel/project.json` (`"projectName":"sweet-spot-games"`).
