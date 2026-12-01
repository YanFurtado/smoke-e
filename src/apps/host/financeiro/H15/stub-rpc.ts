// Stub de `dar_baixa` (pedido ao pdv-banco, lote 4).
//
// Pedido: `p_uuid_local uuid default null` em dar_baixa (se o nome final for outro, p_chave por exemplo, trocar
// NOME_DA_CHAVE). Idempotente: se já existe baixa da loja com a mesma chave, devolve o recibo dela sem gravar de novo.
// Sem isso, resposta perdida + novo toque em Confirmar baixa grava a baixa duas vezes (dinheiro duas vezes no caixa e
// a dívida abatida duas vezes).
//
// A tela já gera uma chave por baixa aberta e manda a mesma em toda nova tentativa. Enquanto o parâmetro não existir no
// banco (nem em src/lib/supabase/tipos.ts), o PostgREST recusaria a chamada com o nome desconhecido, então o envio fica
// desligado aqui. Até lá, a tela só libera o Confirmar depois de recarregar as parcelas (ver Tela.tsx).
// Quando o lote 4 entrar: RPC_ACEITA_CHAVE = true e tirar o `as ArgsDarBaixa` de dados.ts.
export const RPC_ACEITA_CHAVE = false
export const NOME_DA_CHAVE = 'p_uuid_local'
