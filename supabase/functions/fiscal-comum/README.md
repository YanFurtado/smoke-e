# Edge Functions fiscais (`fiscal-*`)

Dono: pdv-fiscal. Nada disto está aplicado na VPS. As funções falam com o `nfe-service` (rede interna, `services/nfe-service`) e com o banco pelas RPCs propostas em `pdv/pedidos-banco/fiscal-0800.sql` (o pdv-banco aplica).

- `fiscal-comum/` é biblioteca, não função (sem `index.ts`): contrato (`contrato.ts`), validação, cliente do nfe-service, credenciais e a ligação com o supabase-js (`supabase.ts`, único arquivo com `Deno`/`npm:`).
- Cada função tem `handler.ts` (regra, recebe `Deps`) e `index.ts` (liga no `Deno.serve`). Os handlers são testados no Vitest com dublês.
- O navegador (caixa ou HOST) chama com o JWT do usuário. **Certificado, senha e CSC nunca passam pelo navegador**: a função busca o `.pfx` no bucket privado `fiscal-certificados` e a senha e o CSC **cifrados** no banco (service_role), e só o nfe-service decifra.
- Toda regra de prazo, permissão e numeração fica no banco (RPC `fiscal_preparar_*`, como o usuário, hora do servidor).

```sh
npx vitest run --config supabase/functions/fiscal-comum/vitest.config.ts
npx tsc -p supabase/functions/fiscal-comum/tsconfig.json
```

Segredos das functions: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NFE_SERVICE_URL`, `NFE_SERVICE_TOKEN`, `NFE_SERVICE_TIMEOUT_MS` (45000), `CALC_RTC_URL`, `FISCAL_CRON_SEGREDO` (≥ 32 caracteres), `FISCAL_ORIGENS`.

## Contrato

Todas `POST` com JSON. Erro: `{ erro, erros?: string[], codigo? }` (`codigo` é o `hint` do erro de regra do banco, via `codigoDoErroRpc` em `deps.ts`) com `401` sem JWT, `403` sem permissão (mensagem do banco), `404`, `422` dados recusados (lista inteira), `502` serviço fiscal ou calculadora com falha, `504` sem resposta.

| Função | Entrada | Saída (200) | RPCs |
|---|---|---|---|
| `fiscal-emitir` | `{ nfce_id, contingencia?: { motivo } }` | `{ nfce_id, situacao: autorizada \| rejeitada \| denegada \| contingencia, serie, numero, chave, protocolo, cstat, motivo, xml_path, danfe_path, tp_emis, avisos }`. `504` com `situacao: sem_resposta` (nota fica `pendente`). `422` com `codigo: cadastro \| transmissao_desligada \| sem_certificado` (`cadastro` marca a nota `rejeitada` só quando ela não tinha chave: nunca foi à SEFAZ, e só assim dá para abandonar a venda; nota com chave de tentativa anterior não é marcada, aquela tentativa pode estar autorizada; `transmissao_desligada` segue `pendente`, e ninguém transmite sozinho: o operador emite de novo). Reemissão do mesmo número: manda `nota.cnf` (o cNF da chave anterior) para a chave não mudar; nota `pendente` com chave é consultada antes de reenviar (autorizada: recupera; não encontrada: reenvia; qualquer outra: 504 e não reenvia); `ja_autorizada` do serviço (204/539) é recuperada pela chave que a SEFAZ conhece; toda tentativa sem resposta guarda o XML assinado em `fiscal/<LOJA>/pendentes/<chave>-assinado.xml` | `fiscal_preparar_emissao` (usuário), `fiscal_segredos_loja`, `nfce_atualizar`, `fiscal_registrar_tributos` (serviço) |
| `fiscal-consultar` | `{ nfce_id }` | `{ nfce_id, situacao: autorizada \| cancelada \| denegada \| nao_encontrada \| outra \| sem_resposta, cstat, motivo, protocolo, xml_path?, danfe_path?, avisos? }` (autorizada: monta o procNFe e o DANFE com o XML assinado guardado e grava `xml_path` e `danfe_path` na nota) | `fiscal_preparar_evento(tipo 'consulta')`, `nfce_atualizar` |
| `fiscal-cancelar` | `{ nfce_id, justificativa (15–255), token_autorizacao?, chave_substituta? }` | `{ nfce_id, evento_id, cancelada, tipo_evento: 110111 \| 110112, cstat, motivo, protocolo, xml_evento_path, ja_cancelada? }`. `504` com `codigo: sem_resposta`: o cancelamento pode ter sido registrado, a tela manda consultar. cStat 573 (duplicidade de evento): o serviço consulta a chave e, se está cancelada, devolve `cancelada: true` e `ja_cancelada: true` (sem XML do evento) | `fiscal_preparar_evento` (confere prazo, senha, situação), `fiscal_registrar_evento` |
| `fiscal-inutilizar` | `{ loja_id, serie, numero_inicial, numero_final, justificativa, token_autorizacao? }` | `{ inutilizacao_id, inutilizada, cstat, motivo, protocolo, xml_path }` | `fiscal_preparar_inutilizacao`, `fiscal_registrar_inutilizacao` |
| `fiscal-segredos` (H25) | `{ acao: 'csc', loja_id, csc_id, csc }` ou `{ acao: 'certificado', loja_id, pfx_base64, senha }`, mais `token_autorizacao?` (senha do supervisor) | `{ ok: true }` ou `{ titular, validade }`. CSC e senha nunca voltam; o `.pfx` vai para `fiscal-certificados/<LOJA>/a1-<carimbo>.pfx`. `403/422` com `codigo` estável vindo do `hint` do banco (`senha_administrador`: `fiscal.configurar` pede a do administrador; `senha_supervisor`, `token_usado`, `token_expirado`, `token_invalido`). Ordem: permissão (`config_fiscal`, sem gastar token) → cifra e valida o segredo → `fiscal_autorizar_segredos` (0820: gasta o token e grava em `autorizacoes`) → guarda e grava. Segredo inválido não registra autorização | `config_fiscal`, `fiscal_autorizar_segredos`, `fiscal_gravar_segredos` |
| `fiscal-arquivo` (N04) | `{ nfce_id, tipo: 'xml' \| 'danfe' }` | `{ url, expira_em_segundos: 120 }` (URL assinada do bucket privado; só se o usuário enxerga a nota pela RLS) | leitura de `nfce` como o usuário |
| `fiscal-sincronizar-rtc` | pg_cron: corpo vazio e cabeçalho `x-fiscal-cron`; HOST: `{ loja_id, data? }` com JWT | `{ versao, versao_app, data_versao_db, cst, cclass_trib, ncm }` | `config_fiscal` (autoriza o HOST), `fiscal_gravar_tabelas_rtc` |

Arquivos no bucket `fiscal`: `<LOJA>/<AAAA>/<MM>/<chave>-nfce.xml`, `-danfe.pdf`, `-canc-110111.xml`; inutilização em `<LOJA>/inutilizacao/serie-<s>-<ini>-<fim>.xml`. O mês é o do fuso America/Recife.

O caixa imprime o DANFE baixando `danfe_path` (URL assinada curta, pelo pdv-dispositivos). A interface (N01–N08, H25) entra nas ondas seguintes.
