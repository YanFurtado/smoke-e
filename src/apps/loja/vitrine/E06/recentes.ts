/*
  Buscas recentes (as 5 últimas, sem repetir): ficam neste navegador (localStorage, CHAVES.buscasRecentes), como no
  site de hoje (sh_recent). Só entram buscas digitadas e enviadas (Enter no campo do topo, "Ver todos os N resultados"
  e "Buscar “x”" das sugestões): nada de busca aberta por link, chip de "Mais procurados", produto ou categoria.
*/
import { CHAVES, gravarJson, lerJson } from '../../_moldura/armazenamento'
import { normalizar } from './busca'

export const MAXIMO_RECENTES = 5

export function lerBuscasRecentes(): string[] {
  const salvo = lerJson<unknown>(CHAVES.buscasRecentes)
  return Array.isArray(salvo) ? salvo.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, MAXIMO_RECENTES) : []
}

/** Põe a busca no começo da lista (a mesma busca, com outra grafia de maiúscula ou acento, não repete). */
export function registrarBusca(texto: string): string[] {
  const novo = texto.trim()
  if (!normalizar(novo)) return lerBuscasRecentes()
  const lista = [novo, ...lerBuscasRecentes().filter((x) => normalizar(x) !== normalizar(novo))].slice(0, MAXIMO_RECENTES)
  gravarJson(CHAVES.buscasRecentes, lista)
  return lista
}

export function limparBuscasRecentes(): void {
  gravarJson(CHAVES.buscasRecentes, [])
}
