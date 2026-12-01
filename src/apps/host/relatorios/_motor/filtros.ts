// Filtro de período e operador: o mesmo em todos os relatórios (RL-01).
// "Hoje" é sempre a data do servidor (agora() no fuso da loja), nunca a do computador.

import { diasNoMes, formatarData, lerDataIso, somarDias } from './formatos'
import type { FiltrosAceitos, FiltrosRelatorio } from './tipos'

export interface ErrosFiltro {
  inicio?: string
  fim?: string
  operador?: string
}

export type ResultadoValidacao = { ok: true } | { ok: false; erros: ErrosFiltro }

export const MENSAGENS = {
  semData: 'Informe a data',
  invalida: 'Data inválida',
  futura: 'Data futura',
  fimAntes: 'O fim é antes do início',
} as const

/**
 * Recusa período sem data, data inexistente, data futura (pelo servidor) e fim antes do início.
 * `hoje` = data do servidor 'AAAA-MM-DD'.
 */
export function validarFiltros(f: FiltrosRelatorio, hoje: string, aceitos: FiltrosAceitos = { periodo: true, operador: true }): ResultadoValidacao {
  const erros: ErrosFiltro = {}
  if (aceitos.periodo) {
    const ini = conferirData(f.inicio, hoje)
    const fim = conferirData(f.fim, hoje)
    if (ini) erros.inicio = ini
    if (fim) erros.fim = fim
    if (!ini && !fim && f.fim < f.inicio) erros.fim = MENSAGENS.fimAntes
  }
  if (!aceitos.operador && f.operadorId) erros.operador = 'Este relatório não filtra por operador'
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true }
}

function conferirData(d: string, hoje: string): string | undefined {
  if (!d) return MENSAGENS.semData
  if (!lerDataIso(d)) return MENSAGENS.invalida
  if (d > hoje) return MENSAGENS.futura
  return undefined
}

export type Atalho = 'hoje' | '7dias' | 'este-mes' | 'mes-passado'

export const ATALHOS: Array<{ id: Atalho; rotulo: string }> = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: '7dias', rotulo: '7 dias' },
  { id: 'este-mes', rotulo: 'Este mês' },
  { id: 'mes-passado', rotulo: 'Mês passado' },
]

/** Período de cada atalho, contado a partir da data do servidor. */
export function periodoDoAtalho(atalho: Atalho, hoje: string): { inicio: string; fim: string } {
  const p = lerDataIso(hoje)
  if (!p) return { inicio: hoje, fim: hoje }
  const mm = (n: number) => String(n).padStart(2, '0')
  switch (atalho) {
    case 'hoje':
      return { inicio: hoje, fim: hoje }
    case '7dias':
      return { inicio: somarDias(hoje, -6), fim: hoje }
    case 'este-mes':
      return { inicio: `${p.ano}-${mm(p.mes)}-01`, fim: hoje }
    case 'mes-passado': {
      const ano = p.mes === 1 ? p.ano - 1 : p.ano
      const mes = p.mes === 1 ? 12 : p.mes - 1
      return { inicio: `${ano}-${mm(mes)}-01`, fim: `${ano}-${mm(mes)}-${mm(diasNoMes(ano, mes))}` }
    }
  }
}

/** Qual atalho corresponde ao período (para marcar o botão), ou null. */
export function atalhoAtivo(f: Pick<FiltrosRelatorio, 'inicio' | 'fim'>, hoje: string): Atalho | null {
  for (const a of ATALHOS) {
    const p = periodoDoAtalho(a.id, hoje)
    if (p.inicio === f.inicio && p.fim === f.fim) return a.id
  }
  return null
}

/** "01/11/2026 a 24/11/2026 · Operador: Todos" (curto: "01/11 a 24/11/2026 · Todos"). */
export function descreverFiltros(f: FiltrosRelatorio, aceitos: FiltrosAceitos, curto = false): string {
  const partes: string[] = []
  if (aceitos.periodo) partes.push(descreverPeriodo(f.inicio, f.fim, curto))
  if (aceitos.operador) {
    const nome = f.operadorId ? f.operadorNome || 'Operador' : 'Todos'
    partes.push(curto ? nome : `Operador: ${nome}`)
  }
  if (aceitos.produto && f.produtoId) partes.push(`Produto: ${f.produtoNome || 'selecionado'}`)
  // relatório de posição (listagens, estoque mínimo): sem período, mostra a situação de agora
  return partes.join(' · ') || 'Situação atual'
}

export function descreverPeriodo(inicio: string, fim: string, curto = false): string {
  if (inicio === fim) return formatarData(inicio)
  const mesmoAno = inicio.slice(0, 4) === fim.slice(0, 4)
  return `${formatarData(inicio, curto && mesmoAno)} a ${formatarData(fim)}`
}

/** O período cabe num ano só? (as colunas `semAno` escondem o ano). */
export function periodoNumAno(f: Pick<FiltrosRelatorio, 'inicio' | 'fim'>): boolean {
  return !!f.inicio && f.inicio.slice(0, 4) === f.fim.slice(0, 4)
}

// ---------------------------------------------------------------------------
// Endereço da pré-visualização: /host/relatorios/visualizar?r=<id>&de=AAAA-MM-DD&ate=AAAA-MM-DD&op=<uuid>&prod=<uuid>
// A H23 e o botão Relatório do cadastro do produto montam este endereço.

export const CAMINHO_PREVISUALIZAR = '/host/relatorios/visualizar'

export function enderecoDoRelatorio(id: string, f: FiltrosRelatorio): string {
  const q = new URLSearchParams({ r: id, de: f.inicio, ate: f.fim })
  if (f.operadorId) q.set('op', f.operadorId)
  if (f.produtoId) q.set('prod', f.produtoId)
  return `${CAMINHO_PREVISUALIZAR}?${q.toString()}`
}

export function lerEndereco(params: URLSearchParams): { id: string | null; filtros: FiltrosRelatorio | null } {
  const id = params.get('r')
  const de = params.get('de')
  const ate = params.get('ate')
  if (de === null && ate === null) return { id, filtros: null }
  return {
    id,
    filtros: {
      inicio: de ?? '',
      fim: ate ?? '',
      operadorId: params.get('op') || null,
      produtoId: params.get('prod') || null,
    },
  }
}
