// D18 · contas e leituras da tela. O banco confere tudo de novo em registrar_troca (ticket, prazo, senha, quantidades);
// aqui é só para a tela mostrar o crédito antes de confirmar e achar a venda pelo ticket.

export const arredondar = (n: number) => Math.round(n * 100) / 100

/**
 * "T001431", "t1431", "001431" ou "1431" → 1431. O ticket impresso é T + número da venda (ticket_troca); o banco só
 * aceita "T1431" quando exige o ticket, então zeros à esquerda saem aqui. Vazio ou fora do formato → null.
 */
export function numeroDoTicket(texto: string): number | null {
  const m = texto.trim().match(/^t?\s*0*(\d{1,12})$/i)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 ? n : null
}

/** O ticket como o banco confere em p_ticket. */
export const ticketDoBanco = (numero: number) => `T${numero}`
/** O ticket como aparece na janela. */
export const ticketNaTela = (numero: number) => `T${String(numero).padStart(6, '0')}`

export interface ItemEscolhido {
  valorUnitario: number
  quantidade: number
}

/** Crédito de troca = soma de quantidade × valor pago de fato (o mesmo valor que o banco grava). */
export function creditoDaTroca(itens: ItemEscolhido[]): number {
  return arredondar(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0))
}

/** "Desconto da venda 5%" quando a venda teve desconto (subtotal maior que o total). */
export function descontoDaVenda(subtotal: number, total: number): number {
  if (subtotal <= 0 || total >= subtotal) return 0
  return Math.round(((subtotal - total) / subtotal) * 100)
}

/** Troca de venda a prazo ainda não está pronta no banco: a venda tem parcela em aberto. */
export function temParcelaEmAberto(titulos: { situacao: string }[]): boolean {
  return titulos.some((t) => t.situacao === 'aberto')
}

/** 'AAAA-MM-DD' → '20/12/2026' (o dia vem pronto do servidor, no fuso da loja). */
export function dataDoServidor(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Códigos de ErroRpc que pedem a senha de outro usuário (a chave da permissão vem em `detalhe`). */
export const CODIGOS_SENHA = ['senha_supervisor', 'senha_administrador']

/** Motivo que vai na autorização, conforme a chave que o banco pediu. */
export function motivoDaSenha(acao: string | undefined, numeroVenda: number): string {
  return acao === 'venda.troca_fora_prazo' ? `Troca fora do prazo (DAV ${String(numeroVenda).padStart(6, '0')})` : `Troca do DAV ${String(numeroVenda).padStart(6, '0')}`
}

/**
 * Erros em que não dá para saber se o banco gravou: sem resposta ou erro do servidor depois de enviado. Aqui a troca pode
 * ter sido registrada (crédito na venda e estoque movido): antes de liberar o botão, relê as trocas da venda aberta.
 */
export const CODIGOS_INCERTOS = ['sem_conexao', 'erro_servidor']

export interface TrocaDaVenda {
  id: string
  valorCredito: number
}

/** A troca que uma tentativa sem resposta pode ter gravado: uma troca aberta nova, do mesmo valor, que não existia antes. */
export function trocaGravada(antes: TrocaDaVenda[], depois: TrocaDaVenda[], credito: number): TrocaDaVenda | null {
  const ids = new Set(antes.map((t) => t.id))
  return depois.find((t) => !ids.has(t.id) && arredondar(t.valorCredito) === arredondar(credito)) ?? null
}
