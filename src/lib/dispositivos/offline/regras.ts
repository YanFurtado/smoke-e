// O que o caixa pode fazer sem servidor (pdv/01-arquitetura.md, seção Offline).
//
// Offline o caixa continua vendendo só o que estava na frente de loja no
// último sincronismo e NÃO permite: abrir ou fechar caixa, cancelar venda
// finalizada, troca, devolução, prazo e crédito do cliente. Essas regras
// precisam do servidor.

export type AcaoCaixa =
  // permitidas
  | 'vender'
  | 'cancelar_item'
  | 'cancelar_cupom_aberto'
  | 'nova_venda'
  | 'trocar_venda'
  | 'imprimir'
  // bloqueadas (01-arquitetura.md)
  | 'abrir_caixa'
  | 'fechar_caixa'
  | 'cancelar_venda_finalizada'
  | 'troca'
  | 'devolucao'
  | 'venda_prazo'
  | 'credito_cliente'
  // bloqueadas por dedução (ver README: dúvidas de regra)
  | 'senha_supervisor'
  | 'sangria'
  | 'suprimento'
  | 'identificar_cliente'
  | 'cadastrar_cliente'

const BLOQUEADAS: Record<string, string> = {
  abrir_caixa: 'Abrir caixa precisa do servidor',
  fechar_caixa: 'Fechar caixa precisa do servidor',
  cancelar_venda_finalizada: 'Cancelar venda finalizada precisa do servidor',
  troca: 'Troca precisa do servidor',
  devolucao: 'Devolução precisa do servidor',
  venda_prazo: 'Venda a prazo precisa do servidor (limite e parcelas do cliente)',
  credito_cliente: 'Crédito do cliente precisa do servidor (saldo do cliente)',
  senha_supervisor: 'A senha do supervisor é conferida no servidor',
  sangria: 'Sangria precisa do servidor',
  suprimento: 'Suprimento precisa do servidor',
  identificar_cliente: 'A busca de cliente precisa do servidor. Venda sem cliente',
  cadastrar_cliente: 'Cadastro de cliente precisa do servidor',
}

/** Formas de pagamento que não entram numa venda offline. */
export const FORMAS_QUE_EXIGEM_SERVIDOR = ['prazo', 'credito_cliente', 'credito_troca'] as const

export function podeOffline(acao: AcaoCaixa): boolean {
  return !(acao in BLOQUEADAS)
}

/** Mensagem para a tela quando a ação está bloqueada sem conexão; `null` se pode. */
export function motivoBloqueioOffline(acao: AcaoCaixa): string | null {
  return BLOQUEADAS[acao] ?? null
}

export function normalizarForma(tipo: string): string {
  return tipo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

/** true se alguma forma da venda exige servidor (PRAZO, Crédito do cliente, Crédito de troca). */
export function vendaExigeServidor(formas: readonly string[]): boolean {
  return formas.map(normalizarForma).some((f) => (FORMAS_QUE_EXIGEM_SERVIDOR as readonly string[]).includes(f))
}
