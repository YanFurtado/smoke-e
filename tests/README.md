# Testes do PDV e da loja

Dono: `pdv-qa` (cartão QA-01). Cada linha "Aceite" de `pdv/tarefas/*.md` vira um teste com o ID do cartão no nome.

```
tests/
  setup.ts                     Vitest: jest-dom
  unit/                        unitários do pdv-qa (Vitest, jsdom)
    utilitarios/render.tsx     renderComRoteador, renderTela, renderApp
    exemplos/                  exemplo de teste de componente
  rpc/                         testes de RPC/SQL contra o Postgres da VPS
    executar.ts                executor (npm run test:rpc)
    _modelo.sql                modelo para copiar (arquivos com _ não rodam)
    <área>/<ID>-<assunto>.sql  ex.: banco/BD-04-numeracao.sql
  e2e/                         roteiros de ponta a ponta do pdv-qa (Playwright)
    utilitarios/teste.ts       test/expect com dois terminais, captura, relógio e barreira do banco
  capturas/<código>/<390|1180|1440>.png
playwright.config.ts           projetos celular, tablet e computador
```

## Como rodar

| Camada | Arquivos | Comando |
|---|---|---|
| Unitários | `src/**/*.test.tsx` (na pasta da tela) e `tests/unit/**/*.test.tsx` | `npm test` · uma pasta: `npx vitest run src/apps/caixa/venda/D04` · um cartão: `npx vitest run -t "VE-03"` |
| RPC/SQL | `tests/rpc/**/*.sql` | `npm run test:rpc` · filtro por caminho: `npm run test:rpc -- BD-04` · `-- --verboso` mostra a saída do psql · `-- --estrito` reprova se houver "não testável" |
| Ponta a ponta | `tests/e2e/**/*.spec.ts` e `src/apps/**/*.e2e.ts` | `npm run e2e` · uma largura: `npm run e2e -- --project=celular` · um cartão: `npm run e2e -- -g "VE-03"` · uma tela: `npm run e2e -- src/apps/caixa/venda/D04` |
| Capturas | testes marcados `@captura` | `npm run e2e:capturas` (grava em `tests/capturas/`) · uma tela: `npm run e2e:capturas -- src/apps/caixa/venda/D04` |

Antes de entregar: `npm run typecheck` e `npm test` passando, mais o e2e da própria tela.

O Playwright sobe o Vite numa porta livre só para a rodada, para nunca testar o código de outro worktree aberto ao mesmo tempo. Para usar um servidor que já está de pé: `PDV_URL=http://localhost:5173 npm run e2e`. Relatório: `npx playwright show-report`. Em falha ficam captura e trace em `test-results/`.

Larguras: `celular` 390×844 e `tablet` 1180×820 com toque (`isMobile`, `hasTouch`), `computador` 1440×900. Todos em Chromium (o app instalado usa WebView2, que também é Chromium), `pt-BR`, fuso `America/Recife`, `deviceScaleFactor` 1 (a captura de 390 tem 390 px de largura).

## Nome dos testes

`<ID do cartão> · <comportamento observável, com valor>`, um teste por linha "Aceite":

```
VE-03 · "2*produto" lança 2
VE-03 · -2 cancela o item 2
BD-04 · dois terminais não repetem número
BD-06 · devido R$ 318,76, pago R$ 300,00, resta R$ 18,76
```

O ID é o do cartão (`VE-03`), não o código da tela (`D04`). Uma linha "Aceite" com várias regras pode virar vários testes com o mesmo ID. No SQL, o nome vai na descrição do pgTAP (`select is(..., 'BD-04 · ...')`); no Vitest e no Playwright, no título do `test`.

## Testes de RPC/SQL

O executor manda cada arquivo para `ssh smokehousevps` → `docker exec apps_supabase-db-1 psql`, dentro de `begin; ... rollback;`. **Nada fica gravado**: é o único banco do projeto.

- Assertivas com **pgTAP** (`plan`, `is`, `ok`, `throws_ok`, `lives_ok`, `results_eq`, `finish`). A extensão existe na imagem mas não está instalada no servidor; o executor a cria dentro da transação do teste e ela some no rollback. Também vale `do $$ begin assert ...; end $$;` (o arquivo inteiro conta como um teste, com o nome da primeira linha de comentário).
- `-- requer: public.finalizar_venda(uuid, jsonb), public.vendas`: se faltar no banco, o arquivo sai como **não testável** (PULADO), nunca como aprovado. Sem parênteses vale tabela, visão ou função de qualquer assinatura.
- O executor **recusa** o arquivo, sem mandar nada, se ele tiver `begin`, `commit`, `end`, `rollback` (fora `rollback to savepoint`), `\c`, `\i`, `\!`, `\gexec` ou `dblink`. Para esperar um erro e seguir: `throws_ok` ou `savepoint`.
- Saída: `ok`, `FALHOU` (com have/want ou o erro e a linha do arquivo) e `PULADO`. Código de saída 1 se algo falhou, 2 se não alcançou o banco.
- Usuário e RLS: `set local role authenticated;` e `set local request.jwt.claims = '{"sub": "<uuid>", "role": "authenticated"}';`.
- Variáveis: `PDV_SSH`, `PDV_DB_CONTAINER`, `PDV_DB` (para apontar um banco de teste), `PDV_DB_USER`, `PDV_RPC_TEMPO` (segundos por comando, 60), `PDV_SSH_MUX=0`.

Cuidados:
- `nextval()` **não volta** no rollback. RPC que numera com sequence gasta número de verdade a cada teste. Numerar com tabela de contador (`update ... returning`) volta no rollback. Por isso os testes de dinheiro **não criam produto** (`produtos.codigo` usa sequence): usam produtos do BD-08 com preço e estoque ajustados dentro da transação.
- O teste segura bloqueios de linha até o rollback (menos de 1 s por arquivo). Arquivos rodam um de cada vez.

### Testes de dinheiro e estoque (QA-02)

Cada arquivo é autossuficiente (o executor não deixa `\i`): o bloco "preâmbulo comum" no começo define, em `pg_temp`, `como(login)` (JWT simulado), `tenta(sql)` (devolve `ok` ou `mensagem [código estável]`, para conferir o texto da especificação e o `hint` de `interno.erro`), `vender(...)` e `forma(loja, tipo)`. Cada teste troca a senha dos usuários de teste dentro da transação, abre um caixa novo no Terminal 01 da PNZ e fixa o relógio com `set local app.agora`.

| Arquivo | Cartão | O que prova |
|---|---|---|
| `caixa/CX-03-cancelar-venda.sql` | CX-03 | prévia e cancelamento: estoque volta à Frente, crédito e PIX estornados, `cancelamentos`, token do supervisor, bloqueios (prazo com parcela paga, devolução, importado, caixa fechado), resumo do caixa |
| `caixa/CX-05-troca.sql` | CX-05 · P11 | crédito de troca pelo valor pago de fato, crédito na venda aberta, desfazer, sobra, ticket, senha, prazo de 7 dias, volta ao estoque |
| `caixa/CX-05-devolucao.sql` | CX-05 · P10 | devolução em dinheiro, crédito e outra forma; a prazo abate a parcela mais nova primeiro e só o excedente volta; desfazer baixa depois de devolução |
| `prazo/BD-06-baixa-duas-parcelas.sql` | BD-06 | as duas parcelas do desenho H15 (hoje 24/11/2026): devido 318,76, pago 300,00, resta 18,76; encargos antes do principal; desfazer só no mesmo dia; recibo que substitui |
| `estoque/ES-04-transferencia.sql` | ES-04 | transferir e desfazer, saldo nunca negativo, reservado da Frente, uuid_local, período sem futuro |
| `loja/ECO-01-pedido-site.sql` | ECO-01 | `loja_criar_pedido`: 3 por 2, Pix sobre (subtotal − promoção), taxa, uuid_local, sem boleto, 18+, reserva da Frente |
| `vendas/VE-05-finalizar-venda.sql` | VE-05 | o que a D07 assume: pagamento misto com troco, forma sem troco, crédito do cliente, desconto e token, sobra de troca, NFC-e aguardando, finalizar duas vezes |

Um teste que revela bug **falha de propósito** (o texto esperado é o da especificação). Aparecem no relatório do `pdv-qa` com RPC, cenário, esperado e obtido, e passam sozinhos quando o `pdv-banco` corrige.

### Concorrência (várias sessões, `pdv_teste`)

`npm run test:rpc:concorrente` (script `tests/rpc/banco/BD-04-numeracao-concorrente.ts`) não passa pelo executor: precisa de várias conexões ao mesmo tempo e de `commit` de verdade. Por isso **só roda no banco `pdv_teste`** (recusa `postgres`) e deixa as vendas do teste lá; `scripts/db/recriar-teste.sh` recomeça do zero. As sessões largam juntas por um advisory lock (barreira) e o script confere a sobreposição.

| Argumento | Cenário |
|---|---|
| `numeracao` | BD-04: 200 finalizações (DAV e NFC-e) em 8 sessões, 4 terminais: sem número repetido, sem buraco, `numeracoes.ultimo` fecha, um pagamento por venda |
| `estoque` | ES-04 e BD-03: quatro sessões transferem o último saldo do Fundo, dois terminais vendem o último da Frente: nunca negativo, nada a mais que o estoque |
| `corridas` | duas sessões com o mesmo `p_uuid_local` em `registrar_troca` e `dar_baixa`; `finalizar_venda` duas vezes na mesma venda; troca e devolução do mesmo item |

`--total 400` muda o total da numeração, `--rodadas 8` repete mais as corridas, `--estrito` reprova se não houver `pdv_teste`. Os mesmos arquivos `.sql` também rodam no `pdv_teste`: `PDV_DB=pdv_teste npm run test:rpc`.

## Relógio do servidor

Contrato com o `pdv-banco`: `public.agora()` devolve `app.agora` quando definido, senão `now()`. Toda regra de data usa `agora()`, nunca `now()` nem `current_date`.

```sql
set local app.agora = '2026-12-01 23:59:00-03';   -- sempre com o fuso -03
```

- O servidor está em **UTC**. A data da loja é `(agora() at time zone 'America/Recife')::date`. `agora()::date` às 23:59 de Recife já dá o dia seguinte.
- Depois de um `set local` desfeito, `current_setting('app.agora', true)` devolve `''` e não NULL (conexão reaproveitada pelo PostgREST). A implementação precisa de `nullif(..., '')`. A referência está em `rpc/qa/QA-01-executor.sql`; `rpc/qa/QA-01-relogio-agora.sql` testa a função real.
- Casos que todo teste de prazo cobre: 23:59 e 00:00 (meia-noite), 21:00-03 (já é 00:00 em UTC, pega quem usou `current_date`), mesmo dia e dia seguinte ("desfazer só no mesmo dia"), vencimento hoje, ontem e daqui a 30 dias.
- `pg_cron`: teste a função que o job chama com `app.agora = '2026-12-02 00:00:00-03'` e confira o horário em `cron.job`. O cron roda em GMT, a menos que `cron.timezone` diga outra coisa: 00:00 de Recife é `0 3 * * *`.
- Ponta a ponta: `await fixarHora(page, '2026-12-01T23:59:50-03:00')` antes do `goto`. O relógio do navegador começa ali e anda; `page.clock.fastForward('00:15')` passa da meia-noite. A RPC `agora` responde a mesma hora. Com `{ parado: true }` a hora fica fixa (capturas).
- Unitários: `vi.useFakeTimers()` e `vi.setSystemTime(new Date('2026-12-01T23:59:00-03:00'))`.

## Dois terminais

```ts
import { test, expect } from '../utilitarios/teste'

test('BD-04 · item reservado no terminal 01 aparece no 02', async ({ doisTerminais }) => {
  const [t1, t2] = doisTerminais          // { numero: '01' | '02', pagina, contexto }
  await t1.pagina.goto('/caixa/venda')
  await t2.pagina.goto('/caixa/venda')
  // ... lança no t1, confere no t2
})
```

Cada terminal é um contexto de navegador próprio (cookies, localStorage e sessão separados), com a largura e o toque do projeto atual. Para preparar cada um (sessão logada, qual terminal é): `test.use({ prepararTerminais: { contexto: (n) => ({ storageState: sessaoDoTerminal(n) }), preparar: async (t) => { ... } } })`, com a sessão num arquivo fora do git. Mais de dois: `abrirTerminais(browser, testInfo, 3)` e `fecharTerminais(...)`. Em falha, o relatório traz a captura de cada terminal (`terminal-01.png`, `terminal-02.png`).

## Barreira de escrita no banco (ponta a ponta)

Por padrão, todo teste e2e barra escrita do navegador no Supabase (POST/PATCH/PUT/DELETE em `/rest/v1`, `/auth/v1`, `/storage/v1`, `/functions/v1`). Leitura (GET) passa. O teste falha no fim listando o que foi barrado.

- Simular uma RPC: `const chamadas = await simularRpc(page, 'finalizar_venda', { numero: 1234 })`. `chamadas` guarda os corpos enviados, para conferir os argumentos.
- RPC que só lê e pode ir ao banco: `test.use({ rpcsDeLeitura: ['agora', 'disponivel_frente'] })`.
- Login também grava (sessão no Auth): simule ou use um `storageState` pronto.
- `test.use({ banco: 'livre' })` só contra um banco de teste isolado.

## Capturas

`tests/capturas/<código da tela>/<390|1180|1440>.png`, uma por largura, geradas por `npm run e2e:capturas` (que liga `PDV_CAPTURAS=1`). Numa rodada comum a captura vai para `test-results/` e aparece no relatório, sem mexer no git.

```ts
test('VE-03 · captura da D04', { tag: '@captura' }, async ({ page }, testInfo) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await page.goto('/caixa/venda')
  await capturarTela(page, 'D04', testInfo)          // página inteira; { paginaInteira: false } só a janela
})
```

## Como uma tela da Onda 1 escreve os próprios testes

Tudo dentro da pasta da tela (`src/apps/<app>/<área>/<código>/`), menos as capturas. Os caminhos abaixo são de uma tela em `src/apps/caixa/venda/D04/` (cinco níveis até a raiz).

1. **Vitest** em `Tela.test.tsx`. Use o helper de render e simule o stub ou a RPC:

   ```tsx
   import { fireEvent, screen } from '@testing-library/react'
   import { test, expect, vi } from 'vitest'
   import { renderTela } from '../../../../../tests/unit/utilitarios/render'
   import rota from './rota'

   vi.mock('./stub-rpc', () => ({ buscarProduto: vi.fn(async () => [{ id: 6264, codigo: '006264', nome: 'Essência' }]) }))

   test('VE-02 · "6264" encontra "006264"', async () => {
     renderTela(rota)                                   // abre /caixa/venda sem a moldura
     fireEvent.change(await screen.findByRole('searchbox'), { target: { value: '6264' } })
     expect(await screen.findByText('Essência')).toBeInTheDocument()
   })
   ```

   `renderComRoteador(<Componente />, { url, caminho, rotas })` para um componente solto (`url` pode ser uma lista, para testar "Esc volta à anterior"); `renderApp('/caixa')` para o app inteiro com as molduras. Os três devolvem `rotaAtual()`. Exemplo completo: `tests/unit/exemplos/janela-esc.test.tsx`.

2. **Playwright** em `<código>.e2e.ts` (ex.: `D04.e2e.ts`), importando de `tests/e2e/utilitarios/teste`:

   ```ts
   import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'

   test.beforeEach(async ({ page }) => {
     await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
     await page.goto('/caixa/venda')
   })

   test('VE-03 · -2 cancela o item 2', async ({ page }, testInfo) => {
     test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
     await page.keyboard.type('-2')
     await page.keyboard.press('Enter')
     await expect(page.getByRole('dialog', { name: 'Cancelar o item' })).toBeVisible()
   })

   test('VE-03 · cancelar item pelo toque', async ({ page }, testInfo) => {
     test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
     await page.getByRole('button', { name: 'Cancelar item' }).tap()
   })

   test('VE-03 · captura da D04', { tag: '@captura' }, async ({ page }, testInfo) => {
     await capturarTela(page, 'D04', testInfo)
   })
   ```

   Cada teste roda nas três larguras. Teclado no computador, toque (`tap`) no tablet e no celular.

3. **Capturas**: `npm run e2e:capturas -- src/apps/caixa/venda/D04` grava `tests/capturas/D04/390.png`, `1180.png` e `1440.png`. Entram no commit da tela.

4. **RPC**: a tela não escreve em `tests/rpc/`. Se a tela depende de uma regra do banco, cite o ID do cartão no relatório; o `pdv-qa` escreve o teste SQL.

## Limitações conhecidas

- **Duas sessões só no `pdv_teste`.** Cada arquivo SQL roda numa transação desfeita no fim (banco `postgres` intacto). O que precisa de duas conexões com `commit` (numeração concorrente, corridas por estoque e por `uuid_local`) roda pelo script de concorrência, só no `pdv_teste`. Ainda sem teste: o tempo real do BD-07 (o `pdv_teste` não tem o servidor Realtime ligado).
- **Ponta a ponta contra a VPS** só lê. O que grava é simulado (`simularRpc`) até existir o banco isolado com um PostgREST apontando para ele.
