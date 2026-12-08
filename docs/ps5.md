# PS5: coleta, banco e testes

A seleção PS5 usa a PS Store brasileira diretamente. O catálogo vem da consulta GraphQL interna da loja; detalhes e avaliações vêm do JSON embutido nas páginas públicas. Não é uma API oficial para desenvolvedores e o formato pode mudar. Não precisa de login PSN.

## Configuração

Crie um banco **libSQL** no plano gratuito do Turso, compatível com `@libsql/client/web`. Coloque em `api/.env`, localmente, e nas variáveis do projeto da Vercel:

```dotenv
TURSO_DATABASE_URL=libsql://seu-banco.turso.io
TURSO_AUTH_TOKEN=seu-token
CRON_SECRET=um-segredo-aleatorio-com-pelo-menos-32-caracteres
```

`CRON_SECRET` com menos de 32 caracteres fecha as rotas de coleta (401) em vez de protegê-las com um segredo fraco.

Não coloque valores reais em comandos versionados. A ausência dessas configurações não afeta PC; PS5 informa que ainda não foi configurado. Não é necessário refazer o projeto nem remover ITAD para usar PS5.

```powershell
npm --prefix api run build
npm --prefix api run ps5 -- migrate
npm --prefix api run ps5 -- prices
npm --prefix api run ps5 -- metadata
```

O comando deve rodar com `api/` como diretório de trabalho; `npm --prefix api run` faz isso e carrega `api/.env`.

## Coleta e armazenamento

- Vercel: preços diariamente às 09h UTC (06h de São Paulo); metadados às 10h UTC (07h). O horário efetivo depende da precisão do plano da Vercel.
- As rotas `/api/jobs/ps5/prices` e `/api/jobs/ps5/metadata` exigem `Authorization: Bearer CRON_SECRET`. O proxy confere o token e a API confere novamente. Não são rotas públicas de atualização.
- Cada execução usa até 240 segundos, com margem para finalizar antes do limite de 300 segundos do serviço. Habilite Fluid Compute / duração de 300 segundos no serviço da API antes de ativar os agendamentos. Uma execução interrompida pode ser retomada após a expiração da trava.
- Nos primeiros 45 segundos, a rotina de preços avança a descoberta do catálogo. Depois alterna jogos nunca coletados com atualizações; nas duas filas, conceitos em promoção vêm primeiro e, entre iguais, os mais antigos. O cursor fica salvo; o catálogo cresce progressivamente, não fica completo na primeira execução. Uma falha na descoberta não impede atualizar a fila existente.
- Preços são elegíveis novamente a cada dia UTC, sem exigir 24 horas completas desde a tentativa anterior. Notas do Metacritic são atualizadas semanalmente e só para produtos com desconto.
- Conceito que a loja removeu (404) sai do ranking na hora. Conceito que falha 3 execuções seguidas também sai, até uma coleta bem-sucedida. O histórico é mantido nos dois casos.
- Disponibilidade: "coletando" até o primeiro preço; "desatualizado" se uma rotina falhou por inteiro ou se nenhuma coleta aconteceu nas últimas 48 h. Falhas pontuais (um conceito, uma nota) ficam no log e em `ps5_runs`, sem marcar o ranking como desatualizado. Só ranking com dados prontos fica no cache da CDN.
- Fontes externas têm timeout, cache e concorrência limitada. Falhas preservam os últimos dados; nenhuma falha vira preço zero. Produtos que desapareceram de uma resposta válida ficam fora do ranking sem perder o histórico.
- O banco guarda preços em centavos; preço comum e PS Plus usam chaves distintas. Apenas compras entram: testes, upgrades, conteúdo adicional, produtos só PS4 e jogos incluídos em assinatura ficam fora.
- SQLite tem índices para filtros de tipo/desconto, associação por conceito, validade das ofertas, pendências de metadados/coleta e consulta do mínimo histórico. A integração testa os planos de consulta com `EXPLAIN QUERY PLAN`.
- Migrações são versionadas em `schema_migrations`: cada uma roda uma única vez, no seu próprio lote, junto com o registro da versão. A migração 2 cria resumos dos mínimos observados e preenche os dados existentes. A 3 conta falhas seguidas por conceito. Um trigger atualiza esses resumos na mesma transação de cada novo evento; o ranking lê apenas os resumos dos candidatos, sem agregar toda a série histórica a cada consulta.
- O transporte de produção é HTTP, sem binários nativos no bundle. Os testes usam SQLite real em memória, simulando apenas o serviço remoto do Turso.

O SDK escolhido atende bancos **libSQL**, não o novo mecanismo Turso Database. Ao criar o banco, selecione a modalidade compatível. A região deve ficar próxima da função da Vercel.

## Avaliações e ranking

4 e 5 estrelas da PS Store contam como positivas. A loja fornece percentuais arredondados, por isso o resultado é aproximado. Para o ranking, usamos o limite inferior de Wilson com o mesmo mínimo de 200 avaliações da Steam. O tooltip explica a origem.

Os pesos continuam: Metacritic 25%, jogadores 25%, popularidade 15%, desconto 25%, recência 10%. Critério ausente continua valendo zero no respectivo peso. Histórico só desempata.

Metacritic: a coleta lê a nota específica de **PlayStation 5** do payload, sem confundir com a nota principal de PC ou de outra plataforma. O caminho é sugerido pelo nome original da PS Store e, nesse caso, o título precisa corresponder; correspondências que não conferem ficam sem nota. Um endereço do arquivo de mapeamentos abaixo foi confirmado à mão e é usado mesmo que o título seja diferente. Se a página deixar de mostrar a nota, a última nota válida é mantida.

## Importação de mínimos antigos

Não importamos o gráfico completo. O importador lê apenas mínimo/data das páginas públicas brasileiras acessíveis do PSPrices, verificando o SKU exato da PS Store e a região. Páginas bloqueadas ou ambíguas ficam de fora; o importador não consulta gráficos restritos.

Use `api/ps5-mappings.example.json` como modelo. Cada registro aponta um produto já coletado para uma página de histórico e/ou do Metacritic:

```powershell
npm --prefix api run ps5 -- map ps5-mappings.example.json
npm --prefix api run ps5 -- metadata
```

O exemplo inclui uma correspondência verificada de Ghost of Tsushima. Outros produtos precisam de correspondência confirmada antes de importar: não há associação automática aproximada por título. O mapeamento confirma o destino, e o importador ainda valida o SKU informado pela página.

Mínimos importados mantêm fonte, data e URL. Nossa série começa na primeira coleta; a importação não cria preços antigos fictícios. Sem histórico importado, o selo de menor registrado exige que o preço tenha mudado ao menos uma vez ou 30 dias de coletas com o mesmo preço. O comando `map` recusa endereços que não sejam páginas de jogo do Metacritic ou do PSPrices Brasil. Descontos PS Plus não herdam o mínimo sem assinatura.

## Testes

Validação realizada com Node 24.18. O Angular deste projeto exige Node 22.22.3+, 24.15+ ou 26+.

Existia configuração e2e da API, sem casos implementados. Agora há:

`npm test` roda os testes unitários, de integração e e2e da API. Os e2e sobem o `AppModule` real, trocando apenas as fontes externas e o banco.

```powershell
npm test
npm --prefix web test -- --watch=false
npm --prefix web run build
```

E2e de navegador: primeiro faça o build web. Instale o Playwright em uma pasta local, prepare e inicie a API de teste (fontes externas simuladas, SQLite em memória):

```powershell
python -m pip install --target output/python-deps -r test/requirements.txt
node api/node_modules/esbuild/bin/esbuild api/test/browser-server.ts --bundle --platform=node --format=cjs --packages=external --outfile=api/data/browser-server.cjs
node api/data/browser-server.cjs
```

Em outro terminal:

```powershell
python test/browser_e2e.py
```

O teste usa Edge headless instalado no Windows e abre `http://127.0.0.1:3301`. O parâmetro `E2E_URL` permite outro endereço. Testa filtros, troca PC/PS5, desconto PS Plus, ocultos, busca, erro e largura de 375 px. Imagens externas são simuladas; `output/ps5-mobile.png` registra a tela móvel.

## Manutenção

Se o catálogo responder `PersistedQueryNotFound`, abra o catálogo da PS Store no navegador, encontre a requisição `categoryGridRetrieve` na aba Network e atualize **apenas** `PS_STORE_QUERY_HASH` no ambiente. Não coloque a chave do banco no frontend. Mudanças de formato devem ser reproduzidas em fixtures dos parsers antes de alterar o código.

Confira os logs da função e `ps5_runs` para quantidade de produtos, falhas e duração das rotinas. O histórico de execuções é retido por 30 dias. Não use o selo como garantia de cobertura total: a lista cresce conforme as coletas e as importações confirmadas.

## Limites desta entrega

- Sem conta/credenciais de Turso configuradas, não há coleta persistente no site real. O ambiente local de testes independe de conta externa.
- Não há importação em massa de toda a história nem gráfico na interface.
- PS Store, Metacritic e PSPrices são integrações de páginas/endpoints internos; podem mudar ou bloquear requisições. Metacritic sem correspondência segura permanece ausente.
- O deploy, a ativação dos agendamentos e a validação da rede da Vercel precisam ser realizados separadamente, quando solicitados.

O Vitest ainda emite o aviso de compatibilidade futura do carregador nativo de configuração em CommonJS; os testes passam. A API permanece CommonJS para preservar a compatibilidade com a Vercel.
