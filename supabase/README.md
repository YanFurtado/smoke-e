# Banco (Supabase self-hosted na VPS)

Dono: `pdv-banco`. Contrato com as telas: `src/lib/rpc/README.md` (gerado).

## Comandos (da raiz do repositório)

| Comando | O que faz |
|---|---|
| `scripts/db/aplicar.sh [--listar] [--ate 0400]` | Aplica em ordem as migrações pendentes de `supabase/migrations/`, cada arquivo numa transação, registrando em `controle.migracoes` (checksum avisa arquivo alterado depois de aplicado). `DB_NAME=pdv_teste` aplica no banco de testes |
| `scripts/db/tipos.sh` | Gera `src/lib/supabase/tipos.ts` pelo postgres-meta da VPS (só do banco principal: com `DB_NAME` de teste ele recusa; migração ainda só no teste, ajuste o `tipos.ts` à mão e confira com este script depois de aplicada no principal) |
| `node scripts/db/gerar-rpc.mjs` | Gera `src/lib/rpc/<área>.ts`, `index.ts` e `README.md` a partir dos comentários das funções. `DB_NAME=pdv_teste node scripts/db/gerar-rpc.mjs` lê do banco de testes |
| `scripts/db/semear.sh` / `--limpar` | Grava / apaga os dados de teste (BD-08). Senhas em `supabase/seed/usuarios-teste.md` |
| `node scripts/db/usuarios-teste.mjs [--criar-no-auth]` | Gera as senhas de teste; com a flag, cria as contas no Auth (service role na VPS; pede autorização do dono) |
| `scripts/db/recriar-teste.sh` | Recria o banco `pdv_teste` (auth mínimo, pgTAP, migrações e seed) |
| `scripts/db/sql.sh arquivo.sql` | Roda SQL no banco (`DB_NAME` escolhe o banco). Testes em `supabase/tests/` rodam em `begin … rollback` |

Depois de uma migração nova: `aplicar.sh` → `tipos.sh` → `node scripts/db/gerar-rpc.mjs` → `npm run typecheck`.

## Regras das migrações

- Prefixo de 4 dígitos por área: 0001 base · 0100 empresa e acesso · 0200 produtos e estoque · 0300 vendas · 0400 caixa · 0500 clientes · 0600 prazo · 0700 financeiro · 0800 fiscal · 0900 loja · 0950 retaguarda · 0990 tempo real · 0995+ ajustes de acesso que precisam rodar por último · 1000+ correções e acréscimos posteriores (rodam depois de tudo, então valem num banco recriado do zero; use sempre como base a versão mais nova da função).
- Migração aplicada não se edita: correção vai em arquivo novo. Migração nova entra primeiro no `pdv_teste` (`DB_NAME=pdv_teste scripts/db/aplicar.sh`) e só vai ao `postgres` com a revisão do orquestrador.
- Toda função de `public` é RPC: `security definer`, `set search_path = ''`, comentário `area=…; telas=…; situacao=pronta|nao_implementada|parcial; retorno=Tipo; descrição`.
- Toda tabela com RLS e política de leitura que exige usuário ativo em `usuarios` (nunca só `authenticated`). Escrita só por RPC.
- Terminar a migração com `do $$ begin perform interno.aplicar_grants(); end $$;` (grants padrão; `interno.rpc_acesso` marca RPC pública ou só de serviço).
- Datas sempre por `public.agora()` / `public.hoje()` (fuso America/Recife). Nos testes: `set local app.agora = '2026-11-30 23:59-03'`.
- Usuário simulado nos testes: `select set_config('request.jwt.claims', '{"sub":"<auth_id>","role":"authenticated"}', true);`
- Novas tabelas com id uuid que o seed pode encher: `select interno.marcar_tabela_teste('public.<tabela>');` e incluir em `seed/limpar.sql`.

## Senha de outro usuário (autorizar, abrir_caixa) e tentativas

Senha errada **não lança exceção** (a exceção desfaria a transação e a tentativa gravada sumiria): `autorizar` e `abrir_caixa` gravam em `public.tentativas_senha` e devolvem `null`; o wrapper de `src/lib/rpc` vira `ErroRpc('senha_incorreta')`. Todo chamador de senha passa por `interno.senha_tentar` (único lugar que chama `interno.senha_confere` numa RPC).
Limites na janela de 15 minutos (`muitas_tentativas`, "Muitas tentativas. Aguarde 15 minutos", sem conferir a senha enquanto bloqueado):

| Contador | Limite | O acerto zera? | Por quê |
|---|---|---|---|
| par (solicitante, alvo) | 5 erros | sim, só o par | tentativa normal de quem erra a senha; zerar mais que o par deixaria alternar acerto e erro para driblar o limite |
| solicitante, em qualquer alvo | 10 erros | não | impede espalhar tentativas entre alvos |
| teto por alvo, todos os solicitantes | 30 erros | não | só bloqueia quem já errou contra esse alvo na janela: ninguém tira o administrador do ar para os outros |

Bloqueio puro por alvo (5 erros de qualquer um) foi descartado: qualquer operador logado bloquearia o administrador para a loja toda. Trava: advisory lock por solicitante e depois por alvo (nessa ordem, sem espera circular), até o fim da transação; a ordem dos acertos usa o `id` da tentativa. O acerto só zera o par se a RPC termina bem (recusa depois da senha, como `sem_direito`, desfaz o registro: lado seguro). Senha em branco não é tentativa. `colaborador_entrar` (PIN) tem tabela e janela próprias e trava por colaborador. Testes: `tests/rpc/banco/BD-09-limite-senha.sql` e, com várias conexões ao mesmo tempo, `npm run test:rpc:senha` (só no `pdv_teste`).

## Painel dos donos e financeiro (1070-1090)

- **Uma loja não mexe nem lê a outra.** Toda RPC de escrita confere a loja do registro que vai mudar (não só a de destino) com `interno.exigir_loja`; compromisso da agenda sem loja (as duas) exige `interno.pode_ver_todas_lojas`. Id que não existe é recusa (`colaborador_inexistente`, `tarefa_inexistente`, `evento_inexistente`, `bairro_inexistente`, `config_inexistente`), nunca `null` ou "ok" em silêncio. As leituras do painel (`donos_*`) e as políticas de `comissoes`, `tarefas` e `agenda_eventos` filtram pelas lojas que o usuário vê. Teste: `tests/rpc/banco/BD-12-donos-entre-lojas.sql`.
- **Dinheiro**: `pagar_conta` (a conta de saída é da mesma loja, ativa), `salvar_conta_pagar` (só na criação) e `pagar_comissoes` aceitam `p_uuid_local`, no padrão da 1010 (repetição antes das regras, trava, `uuid_local_em_uso`). O uuid fica em `lancamentos.uuid_local`, `contas_pagar.uuid_local` e `comissao_pagamentos.uuid_local`.
- **`pagar_comissoes`**: `p_total_esperado` é o total que o dono viu; se o total a receber agora for outro, recusa `total_mudou` (o total de agora vai no `detail`) e não paga. Trava as linhas a receber e quita só elas; cada pagamento fica em `comissao_pagamentos` e as comissões apontam para ele (`comissoes.pagamento_id`). **Não cria lançamento no Caixa geral**: se a comissão paga sai do caixa é decisão do dono (pendente).
- **Provisório**: `salvar_ajustes_loja` e `salvar_bairro_entrega` limpam `provisorio` ao gravar. `donos_financeiro.a_pagar` vai até 500 e `a_pagar_total` conta todas as abertas. `donos_equipe` ganhou `comissao_propria`, `pedidos_concluidos`, `ticket_medio` e `comissao_paga_periodo`. Teste: `BD-14`.
- Concorrência de verdade (várias conexões, só no `pdv_teste`): `npm run test:rpc:donos` (`tests/rpc/banco/BD-13-donos-concorrente.ts`); as repetições em SQL estão em `BD-13-donos-dinheiro-idempotente.sql`.

## Funções de borda

### `usuarios-admin` (H19: criar conta no Auth e trocar a senha de entrar)

Código em `supabase/functions/usuarios-admin/` (`index.ts` = Deno; `logica.ts` = regras, testadas com `node --test supabase/functions/usuarios-admin/logica.test.ts`).
A permissão é conferida no banco (`usuarios_admin_preparar`, com o JWT de quem chama). A service role só é lida da variável `SUPABASE_SERVICE_ROLE_KEY` do Edge Runtime (já definida no compose do Supabase), nunca vai para o front.

**Deploy (feito pelo dono da VPS, não pelos agentes):** o Edge Runtime self-hosted lê as funções da pasta montada em `/home/deno/functions` do container `apps_supabase-functions-1`
(no Easypanel, normalmente `/etc/easypanel/projects/apps/supabase/code/supabase/code/volumes/functions/`; confira com
`docker inspect apps_supabase-functions-1 --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'`).

```bash
# na máquina do dev, da raiz do repositório
scp -r supabase/functions/usuarios-admin smokehousevps:/tmp/usuarios-admin
# na VPS (troque DESTINO pela pasta montada em /home/deno/functions)
ssh smokehousevps 'DESTINO=/etc/easypanel/projects/apps/supabase/code/supabase/code/volumes/functions; rm -rf $DESTINO/usuarios-admin && mv /tmp/usuarios-admin $DESTINO/ && docker restart apps_supabase-functions-1'
# teste: sem JWT tem de responder 401 {"codigo":"nao_autenticado",...}
curl -s -X POST "$VITE_SUPABASE_URL/functions/v1/usuarios-admin" -H "apikey: $VITE_SUPABASE_ANON_KEY" -H 'Content-Type: application/json' -d '{}'
```

Depois do deploy, as contas de teste podem ser criadas pela própria função (a partir da H19) ou por `node scripts/db/usuarios-teste.mjs --criar-no-auth`.
