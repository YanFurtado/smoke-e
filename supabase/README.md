# Banco (Supabase self-hosted na VPS)

Dono: `pdv-banco`. Contrato com as telas: `src/lib/rpc/README.md` (gerado).

## Comandos (da raiz do repositório)

| Comando | O que faz |
|---|---|
| `scripts/db/aplicar.sh [--listar] [--ate 0400]` | Aplica em ordem as migrações pendentes de `supabase/migrations/`, cada arquivo numa transação, registrando em `controle.migracoes` (checksum avisa arquivo alterado depois de aplicado). `DB_NAME=pdv_teste` aplica no banco de testes |
| `scripts/db/tipos.sh` | Gera `src/lib/supabase/tipos.ts` pelo postgres-meta da VPS |
| `node scripts/db/gerar-rpc.mjs` | Gera `src/lib/rpc/<área>.ts`, `index.ts` e `README.md` a partir dos comentários das funções |
| `scripts/db/semear.sh` / `--limpar` | Grava / apaga os dados de teste (BD-08). Senhas em `supabase/seed/usuarios-teste.md` |
| `node scripts/db/usuarios-teste.mjs [--criar-no-auth]` | Gera as senhas de teste; com a flag, cria as contas no Auth (service role na VPS; pede autorização do dono) |
| `scripts/db/recriar-teste.sh` | Recria o banco `pdv_teste` (auth mínimo, pgTAP, migrações e seed) |
| `scripts/db/sql.sh arquivo.sql` | Roda SQL no banco (`DB_NAME` escolhe o banco). Testes em `supabase/tests/` rodam em `begin … rollback` |

Depois de uma migração nova: `aplicar.sh` → `tipos.sh` → `node scripts/db/gerar-rpc.mjs` → `npm run typecheck`.

## Regras das migrações

- Prefixo de 4 dígitos por área: 0001 base · 0100 empresa e acesso · 0200 produtos e estoque · 0300 vendas · 0400 caixa · 0500 clientes · 0600 prazo · 0700 financeiro · 0800 fiscal · 0900 loja · 0950 retaguarda · 0990 tempo real · 0995+ ajustes de acesso que precisam rodar por último.
- Toda função de `public` é RPC: `security definer`, `set search_path = ''`, comentário `area=…; telas=…; situacao=pronta|nao_implementada|parcial; retorno=Tipo; descrição`.
- Toda tabela com RLS e política de leitura que exige usuário ativo em `usuarios` (nunca só `authenticated`). Escrita só por RPC.
- Terminar a migração com `do $$ begin perform interno.aplicar_grants(); end $$;` (grants padrão; `interno.rpc_acesso` marca RPC pública ou só de serviço).
- Datas sempre por `public.agora()` / `public.hoje()` (fuso America/Recife). Nos testes: `set local app.agora = '2026-11-30 23:59-03'`.
- Usuário simulado nos testes: `select set_config('request.jwt.claims', '{"sub":"<auth_id>","role":"authenticated"}', true);`
- Novas tabelas com id uuid que o seed pode encher: `select interno.marcar_tabela_teste('public.<tabela>');` e incluir em `seed/limpar.sql`.
