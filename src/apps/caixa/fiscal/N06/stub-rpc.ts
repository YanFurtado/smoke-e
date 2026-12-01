// N06 · stub tipado do que o banco ainda não expõe: o prazo de cancelamento da loja (fiscal_config.cancelamento_prazo_min,
// por UF: PE e BA). `fiscal_config` só abre com fiscal.configurar, então o operador não consegue ler. O banco confere o prazo de
// qualquer jeito (fiscal_preparar_evento, com a hora do servidor): aqui ele só alimenta o relógio da janela.
//
// PEDIDO ao pdv-banco (assinatura combinada com o orquestrador): leitura do prazo para quem tem nfce.vender/venda.ver_emitidas, por exemplo
//   prazo_cancelamento_nfce(p_loja_id uuid) returns smallint   -- minutos
// Quando existir: trocar o corpo de `prazoCancelamentoMin` por `await prazoCancelamentoNfce({ p_loja_id: lojaId })` e apagar este arquivo.
import { PRAZO_PROVISORIO_MIN } from './regras'

export async function prazoCancelamentoMin(_lojaId: string): Promise<number> {
  return PRAZO_PROVISORIO_MIN
}
