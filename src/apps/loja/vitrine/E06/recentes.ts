/*
  Buscas recentes (as 5 últimas, sem repetir): ficam neste navegador (localStorage), como no site de hoje
  (sh_recent). A página de resultado grava a busca ao abrir; as sugestões leem a lista.
*/
import { gravarJson, lerJson } from '../../_moldura/armazenamento'
import { normalizar } from './busca'

export const CHAVE_BUSCAS_RECENTES = 'smokehouse.loja.buscas-recentes'
export const MAXIMO_RECENTES = 5

export function lerBuscasRecentes(): string[] {
  const salvo = lerJson<unknown>(CHAVE_BUSCAS_RECENTES)
  return Array.isArray(salvo) ? salvo.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, MAXIMO_RECENTES) : []
}

/** Põe a busca no começo da lista (a mesma busca, com outra grafia de maiúscula ou acento, não repete). */
export function registrarBusca(texto: string): string[] {
  const novo = texto.trim()
  if (!normalizar(novo)) return lerBuscasRecentes()
  const lista = [novo, ...lerBuscasRecentes().filter((x) => normalizar(x) !== normalizar(novo))].slice(0, MAXIMO_RECENTES)
  gravarJson(CHAVE_BUSCAS_RECENTES, lista)
  return lista
}

export function limparBuscasRecentes(): void {
  gravarJson(CHAVE_BUSCAS_RECENTES, [])
}
