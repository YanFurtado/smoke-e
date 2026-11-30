# Convenções do código (contrato da Onda 0)

Leia junto com `pdv/07-plano-paralelo.md` e `pdv/05-orquestracao.md`. Stack: React 18 + TypeScript + Vite 8 + Tailwind 4 + react-router 6 + supabase-js 2. Alias `@/` = `src/` e `@testes/` = `tests/`.

## Pastas e donos

| Pasta | Dono |
|---|---|
| `src/app/` (roteador, tipos de rota) | orquestrador. Ninguém mais edita |
| `src/ui/` (tokens, componentes, `estilos.css`, catálogo) | `pdv-design` |
| `src/lib/supabase/` (`cliente.ts`, `tipos.ts` gerado) e `src/lib/rpc/` (funções tipadas que chamam as RPCs) | `pdv-banco` |
| `src/lib/sessao/` (login, usuário, loja, terminal, permissões no cliente) | `pdv-retaguarda` |
| `src/lib/dispositivos/` | `pdv-dispositivos` |
| `src/apps/caixa/_moldura/` | `pdv-venda` |
| `src/apps/host/_moldura/` | `pdv-retaguarda` |
| `src/apps/loja/_moldura/` | `eco-vitrine` |
| `src/apps/<app>/<área>/<código>/` | o agente dono da tela (tabela de papéis em `pdv/05-orquestracao.md`) |
| `supabase/` e `scripts/db/` | `pdv-banco` |
| `tests/` | `pdv-qa` (cada tela também traz os seus testes, dentro da própria pasta: `*.test.tsx`) |

## Uma pasta por tela

`src/apps/<caixa|host|loja>/<área>/<código>/` — ex.: `src/apps/caixa/venda/D04/`, `src/apps/host/estoque/H06/`, `src/apps/loja/vitrine/E03/`.

Dentro dela, obrigatório um `rota.tsx` com `export default` do tipo `RotaTela` (`src/app/tipos.ts`):

```tsx
import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'H06',
  app: 'host',
  caminho: 'estoque',          // vira /host/estoque
  titulo: 'Estoque',
  permissao: 'estoque.ver',    // chave do contrato do pdv-banco
  Componente: lazy(() => import('./Tela')),
}
export default rota
```

Tela que não deve herdar a moldura do app (login, catálogo, impressão) usa `semMoldura: true`.

O roteador acha tudo por glob (`src/apps/*/**/rota.tsx`); **nenhuma tela edita arquivo fora da sua pasta**. Janelas que abrem por cima de outra tela (ex.: D09 Senha do supervisor) exportam o componente pela pasta e podem ter rota própria só para teste e captura.

URLs: `/caixa/...`, `/host/...`, `/loja/...` (`/` redireciona para `/loja`). A moldura de cada app (`_moldura/moldura.tsx`, `export default`, renderiza `<Outlet />`) envolve todas as telas do app.

## Contrato com o banco

- Só a chave anon no front (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` em `.env.local`, fora do git; ver `.env.example`). A service role nunca entra em `src/`.
- Tela chama o banco **só** por `src/lib/rpc/` (ou leitura direta de tabela/visão liberada por RLS, tipada por `src/lib/supabase/tipos.ts`). Toda regra de dinheiro, estoque, numeração ou senha é RPC em transação.
- Precisa de RPC nova ou de mudança de assinatura? Não mude `src/lib/rpc/` nem `supabase/`: crie um *stub* tipado na própria pasta (`stub-rpc.ts`, com a assinatura que você precisa e dados falsos) e liste o pedido no relatório. O orquestrador encaminha ao `pdv-banco` e troca na junção.

## Componentes

Use `src/ui/`. Precisa de um componente que não existe? Crie na própria pasta da tela, com o comentário `// promover` na primeira linha. O `pdv-design` promove na junção.

## Branches e entrega

- Cada tela: worktree próprio, branch `tela/<código>` a partir de `integracao`. Commits só nesse branch. Nunca push.
- Entrega: código, testes da tela (Vitest e, quando houver interação, Playwright em 390, 1180 e 1440), capturas em `tests/capturas/<código>/<390|1180|1440>.png` e relatório curto: o que fez, o que ficou de fora, pedidos de contrato, componentes `// promover`.
- Antes de entregar: `npm run typecheck` e `npm test` passando.

## Banco na VPS

Supabase self-hosted na VPS do cliente (`ssh smokehousevps`, Easypanel, containers `apps_supabase-*`). Não há Docker nem Supabase CLI na máquina dos devs. Só o `pdv-banco` aplica migrações (`scripts/db/`). Os demais agentes leem o banco, nunca alteram esquema.
