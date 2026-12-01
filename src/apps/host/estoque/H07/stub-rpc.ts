// Stub da RPC `estoque_transferir` (lote 4 do pdv-banco).
//
// O banco acrescenta `p_uuid_local uuid default null` como último parâmetro (migração 0220, branch banco/pedidos-4,
// ainda fora do `integracao` e de src/lib/supabase/tipos.ts). Idempotente: o mesmo uuid devolve a transferência já
// feita, sem mover o estoque de novo e sem pedir o token outra vez; o uuid com outra loja, origem ou destino é
// recusado (uuid_local_em_uso). O banco não confere os itens: quem troca de uuid quando a lista muda é a tela.
//
// A tela já gera um uuid por lista (origem, destino e itens; a observação não conta) e manda o mesmo em toda nova
// tentativa. Enquanto o parâmetro não existir no banco do `integracao`, o PostgREST recusaria a chamada com o nome
// desconhecido, então o envio fica desligado aqui.
// Quando a 0220 e os tipos entrarem no `integracao`: trocar para true e tirar o `as ArgsTransferir` de dados.ts.
export const RPC_ACEITA_UUID_LOCAL = false
