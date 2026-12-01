// Stub da RPC `estoque_transferir` (pedido ao pdv-banco, lote 4).
//
// Pedido: `p_uuid_local uuid default null` em estoque_transferir. Idempotente: se já existe transferência da loja com
// o mesmo uuid, devolve o id dela sem mover o estoque de novo. Sem isso, resposta perdida + novo toque em
// Transferir move o estoque duas vezes.
//
// A tela já gera um uuid por lista e manda o mesmo em toda nova tentativa. Enquanto o parâmetro não existir no
// banco (nem em src/lib/supabase/tipos.ts), o PostgREST recusaria a chamada com o nome desconhecido, então o
// envio fica desligado aqui. Quando o lote 4 entrar: trocar para true e tirar o `as ArgsTransferir` de dados.ts.
export const RPC_ACEITA_UUID_LOCAL = false
