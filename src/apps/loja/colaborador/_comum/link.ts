/*
  Link de venda do colaborador e cópia para a área de transferência (C02 e C06).
  O formato é o da E15: /loja/<sigla>/v/<slug>. O endereço do site é o de onde a página foi aberta.
*/
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import type { Sigla } from './lojas'

/** Caminho do link (sem o endereço do site): /loja/pnz/v/carla. */
export const caminhoDoLink = (sigla: Sigla, slug: string) => caminhoLoja.linkColaborador(sigla, slug)

/** Link completo para mandar ao cliente: https://<site>/loja/pnz/v/carla. */
export function linkDeVenda(sigla: Sigla, slug: string, origem: string = typeof window !== 'undefined' ? window.location.origin : ''): string {
  return `${origem}${caminhoDoLink(sigla, slug)}`
}

/** Copia o texto. Devolve false quando o navegador não deixa (o chamador avisa e mostra o texto para copiar à mão). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto)
      return true
    }
  } catch {
    /* cai no plano B */
  }
  try {
    const campo = document.createElement('textarea')
    campo.value = texto
    campo.setAttribute('readonly', '')
    campo.style.position = 'fixed'
    campo.style.opacity = '0'
    document.body.appendChild(campo)
    campo.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(campo)
    return ok
  } catch {
    return false
  }
}
