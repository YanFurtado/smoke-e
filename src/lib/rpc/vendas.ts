// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { DevolucaoRegistrada, FinalizarVenda, LancarItem, PreviaCancelamento, VendaDetalhe, VendaOffline } from './tipos-retorno'

void ErroRpc
void primeira

/** F7: abre venda no terminal (dav ou nfce). Se já há uma venda vazia, devolve ela. Máximo de 4 abertas por caixa e aplicativo.
 * Telas: D04,N01,D11 · situação: pronta */
export async function abrirVenda(args: Args<'abrir_venda'>): Promise<Retorno<'abrir_venda'>> {
  return await chamar('abrir_venda', args)
}

/** Só DAV finalizado com caixa aberto. Formas novas somam o mesmo total; crédito do cliente e PRAZO ficam. Pede token (venda.alterar_pagamento).
 * Telas: D16 · situação: pronta */
export async function alterarFormaPagamento(args: Args<'alterar_forma_pagamento'>): Promise<Retorno<'alterar_forma_pagamento'>> {
  return await chamar('alterar_forma_pagamento', args)
}

/** F10: troca o preço unitário. Desconto acima do limite (do produto ou da loja, padrão 5%) exige token de venda.desconto_acima_limite.
 * Telas: D12 · situação: pronta */
export async function alterarPrecoItem(args: Args<'alterar_preco_item'>): Promise<Retorno<'alterar_preco_item'>[number]> {
  return primeira(await chamar('alterar_preco_item', args))
}

/** Cancela o item (o cupom renumera os ativos). Pede token só se Configurações › cancelar item pede senha.
 * Telas: D06 · situação: pronta */
export async function cancelarItem(args: Args<'cancelar_item'>): Promise<Retorno<'cancelar_item'>> {
  return await chamar('cancelar_item', args)
}

/** F6: cancela o cupom em andamento (registrado como cancelado, sem número). Libera a reserva.
 * Telas: D04,N01 · situação: pronta */
export async function cancelarVendaAberta(args: Args<'cancelar_venda_aberta'>): Promise<Retorno<'cancelar_venda_aberta'>> {
  return await chamar('cancelar_venda_aberta', args)
}

/** Motivo (cliente_desistiu, erro_lancamento, produto_defeito, outro) e token (venda.cancelar_finalizada). Produtos voltam à frente, crédito volta, prazo em aberto cancelado. Bloqueia com devolução ou parcela paga.
 * Telas: D17,D16 · situação: pronta */
export async function cancelarVendaFinalizada(args: Args<'cancelar_venda_finalizada'>): Promise<Retorno<'cancelar_venda_finalizada'>> {
  return await chamar('cancelar_venda_finalizada', args)
}

/** F1: põe ou tira (null) o cliente da venda aberta. Cliente bloqueado: "Vendas bloqueadas, fale com o gerente".
 * Telas: D13,D07,N01 · situação: pronta */
export async function definirClienteVenda(args: Args<'definir_cliente_venda'>): Promise<Retorno<'definir_cliente_venda'>> {
  return await chamar('definir_cliente_venda', args)
}

/** CPF/CNPJ na nota (NFC-e). Vazio tira.
 * Telas: N01 · situação: pronta */
export async function definirCpfNota(args: Args<'definir_cpf_nota'>): Promise<Retorno<'definir_cpf_nota'>> {
  return await chamar('definir_cpf_nota', args)
}

/** F9: observação que sai impressa no cupom (até 300 caracteres).
 * Telas: D11,D04 · situação: pronta */
export async function definirObservacaoVenda(args: Args<'definir_observacao_venda'>): Promise<Retorno<'definir_observacao_venda'>> {
  return await chamar('definir_observacao_venda', args)
}

/** Desfaz a troca ainda não usada: produtos saem da frente de novo e o crédito some da venda.
 * Telas: D18,D04 · situação: pronta */
export async function desfazerTroca(args: Args<'desfazer_troca'>): Promise<Retorno<'desfazer_troca'>> {
  return await chamar('desfazer_troca', args)
}

/** Numa transação: caixa aberto (NFC-e fica aguardando_autorizacao até a SEFAZ autorizar, P15), estoque da frente, formas (troco só em forma que aceita), crédito do cliente, PRAZO (limite, bloqueio, vencida pede token), desconto acima do limite pede token, número da loja (DAV) ou da série do terminal (NFC-e), baixa da frente, pagamentos, títulos e crédito.
 * Telas: D07,D07b,D08,N01,N02 · situação: pronta */
export async function finalizarVenda(args: Args<'finalizar_venda'>): Promise<FinalizarVenda> {
  return primeira(await chamar('finalizar_venda', args)) as unknown as FinalizarVenda
}

/** DAV finalizado vira NFC-e na série do terminal (sem mexer de novo no estoque, crédito ou títulos). DAV passa a importada.
 * Telas: N08,D16 · situação: pronta */
export async function importarDavNfce(args: Args<'importar_dav_nfce'>): Promise<Retorno<'importar_dav_nfce'>> {
  return await chamar('importar_dav_nfce', args)
}

/** Itens da venda com quanto ainda pode trocar/devolver e o valor pago de fato por unidade.
 * Telas: D18,D19 · situação: pronta */
export async function itensParaTroca(args: Args<'itens_para_troca'>): Promise<Retorno<'itens_para_troca'>> {
  return await chamar('itens_para_troca', args)
}

/** Lança o produto (quantidade inteira). Recusa sem estoque na frente com a mensagem do fundo (D05) e devolve o alerta de estoque baixo (P14).
 * Telas: D03,D04,D04b,D05,N01 · situação: pronta */
export async function lancarItem(args: Args<'lancar_item'>): Promise<LancarItem> {
  return primeira(await chamar('lancar_item', args)) as unknown as LancarItem
}

/** Dados da bobina (mesmo formato de venda_detalhe).
 * Telas: D10,N03 · situação: pronta */
export async function preVisualizarCupom(args: Args<'pre_visualizar_cupom'>): Promise<VendaDetalhe> {
  return (await chamar('pre_visualizar_cupom', args)) as unknown as VendaDetalhe
}

/** Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado). NFC-e com nota autorizada (ou em contingência) não cancela por aqui: "Cancele a NFC-e primeiro" (N06); o cancelamento da nota cancela a venda. Devolução e troca não desfeita bloqueiam olhando a família (o DAV importado e as cópias NFC-e dele), não só a própria venda.
 * Telas: D17 · situação: pronta */
export async function previaCancelamento(args: Args<'previa_cancelamento'>): Promise<PreviaCancelamento> {
  return (await chamar('previa_cancelamento', args)) as unknown as PreviaCancelamento
}

/** Itens pelo valor pago de fato; prazo abate parcelas em aberto (mais nova primeiro, P10); o resto volta em dinheiro, crédito do cliente (pede cliente) ou outra forma da loja. Faz valer Configurações › devolução (forma_reembolso_fixa). p_reembolso_esperado: recusa (reembolso_mudou) se o reembolso calculado for outro. Idempotente por p_uuid_local. Devolve {id, valor, abatido, reembolsado}. Grava operador e quem autorizou. Venda a prazo: abate as parcelas do DAV também quando a devolução é na cópia NFC-e. Com Configurações › forma original: venda paga com crédito do cliente volta como crédito do cliente; venda só a prazo deixa escolher. O mesmo uuid com outros itens ou outra forma é recusado (uuid_local_em_uso).
 * Telas: D19 · situação: pronta */
export async function registrarDevolucao(args: Args<'registrar_devolucao'>): Promise<DevolucaoRegistrada> {
  return (await chamar('registrar_devolucao', args)) as unknown as DevolucaoRegistrada
}

/** P11: itens devolvidos pelo valor pago de fato viram crédito de troca na venda aberta. Prazo, ticket e senha conforme Configurações. Troca de venda a prazo ainda não implementada. Idempotente por p_uuid_local (repetir devolve a troca já feita, antes das conferências); trava a venda de origem (for update). O mesmo uuid com outros itens ou quantidades é recusado (uuid_local_em_uso). Venda a prazo conferida pelas parcelas do DAV quando a origem é a cópia NFC-e.
 * Telas: D18,D07b · situação: pronta */
export async function registrarTroca(args: Args<'registrar_troca'>): Promise<Retorno<'registrar_troca'>> {
  return await chamar('registrar_troca', args)
}

/** Cria e finaliza a venda offline numa transação, idempotente por uuid_local (duplicada = true). Sem PRAZO, crédito do cliente ou de troca. Frente insuficiente: vende o que havia e grava a falta. Caixa fechado ou outra recusa: grava em vendas_offline_pendentes e devolve pendente = true com erro (não lança exceção, para a pendência ficar gravada).
 * Telas: fila-offline,D04,N01 · situação: pronta */
export async function registrarVendaOffline(args: Args<'registrar_venda_offline'>): Promise<VendaOffline> {
  const linha = primeira(await chamar('registrar_venda_offline', args)) as unknown as VendaOffline
  if (linha.pendente) throw new ErroRpc('venda_offline_pendente', linha.erro ?? 'Venda offline pendente de decisão')
  return linha
}

/** Ticket sem preços: T + número da venda e data limite da troca.
 * Telas: D16 · situação: pronta */
export async function ticketTroca(args: Args<'ticket_troca'>): Promise<Retorno<'ticket_troca'>[number]> {
  return primeira(await chamar('ticket_troca', args))
}

/** Venda completa: loja (cabeçalho do cupom), terminal, operador, cliente, itens (com cancelados), pagamentos, títulos, cancelamento, devoluções, NFC-e e ticket de troca.
 * Telas: D16,D10,D17,D18,D19,N04,N08,D15 · situação: pronta */
export async function vendaDetalhe(args: Args<'venda_detalhe'>): Promise<VendaDetalhe> {
  return (await chamar('venda_detalhe', args)) as unknown as VendaDetalhe
}

/** Vendas abertas do terminal no aplicativo, em ordem (Venda 1, 2…), com itens, total e primeiro nome do cliente.
 * Telas: D04,N01,D22 · situação: pronta */
export async function vendasAbertas(args: Args<'vendas_abertas'>): Promise<Retorno<'vendas_abertas'>> {
  return await chamar('vendas_abertas', args)
}

/** Lista do período (começa hoje). Filtros: todos, finalizados, cancelados, importados, devolvidos (DAV); autorizadas, canceladas, contingencia, rejeitadas (NFC-e). Busca por número, cliente ou produto.
 * Telas: D16,N04,N08 · situação: pronta */
export async function vendasEmitidas(args: Args<'vendas_emitidas'>): Promise<Retorno<'vendas_emitidas'>> {
  return await chamar('vendas_emitidas', args)
}
