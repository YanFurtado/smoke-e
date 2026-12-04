/*
  Leitura das contas a pagar para conferir uma gravação (O03): donos_financeiro de uma loja só (ou das duas), do jeito que
  a lista da tela lê. Falhou a leitura? null: quem chamou não afirma nada.
*/
import { donosFinanceiro } from '@/lib/rpc'
import { validarFinanceiro } from './demonstrativo'
import type { ContaAPagar } from './conferencia'

/** Contas em aberto de `loja` (sigla PNZ, LEM ou ALL), ou null se não deu para ler. */
export async function lerContasAPagar(loja: string): Promise<ContaAPagar[] | null> {
  try {
    return validarFinanceiro(await donosFinanceiro({ p_loja: loja, p_periodo: 'hoje' })).a_pagar
  } catch {
    return null
  }
}
