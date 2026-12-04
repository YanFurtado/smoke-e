// Fonte em memória da H03 (testes e vitrine), com os números do desenho do FigCraft: 24/11/2026, loja PNZ.
import { ErroRpc, type ResumoCaixa } from '@/lib/rpc'
import type { CaixaDoDia, FonteH03 } from './fonte'

export const HOJE_EXEMPLO = '2026-11-24'
export const AGORA_EXEMPLO = '2026-11-24T17:42:00-03:00'

export const FORMA = {
  dinheiro: 'f-dinheiro',
  pix: 'f-pix',
  debito: 'f-debito',
  credito: 'f-credito',
  prazo: 'f-prazo',
  creditoCliente: 'f-cred-cliente',
} as const

type Divergencia = ResumoCaixa['divergencias'][number]

export const DIVERGENCIA_ANA: Divergencia = {
  id: 'div-ana-1',
  forma_id: FORMA.dinheiro,
  forma: 'Dinheiro',
  valor_sistema: 412,
  valor_contado: 402,
  diferenca: -10,
  motivo: 'troco dado a mais',
  observacao: null,
  usuario: 'Ana',
  criado_em: '2026-11-24T13:08:00-03:00',
}

function resumoBase(c: { id: string; terminal: number; nome: string; abertoEm: string; fechadoEm: string | null }, mudar: Partial<ResumoCaixa> = {}): ResumoCaixa {
  return {
    caixa_id: c.id,
    loja_id: 'loja-pnz',
    terminal: { id: `term-pnz-0${c.terminal}`, numero: c.terminal, nome: `Terminal 0${c.terminal}` },
    caixa_de: c.nome,
    aberto_em: c.abertoEm,
    fechado_em: c.fechadoEm,
    fechado_automaticamente: false,
    fundo_troco: 100,
    por_forma: [],
    vendido_dav: 0,
    vendido_nfce: 0,
    qtd_vendas_dav: 0,
    qtd_vendas_nfce: 0,
    prazo_liquido: 0,
    recebido_clientes: 0,
    devolucoes: 0,
    devolucoes_dinheiro: 0,
    cancelamentos_dinheiro: 0,
    sangrias: 0,
    suprimentos: 0,
    total_recebido: 0,
    dinheiro_gaveta: 100,
    divergencias: [],
    movimentos: [],
    vendas_abertas: 0,
    davs_sem_nota: 0,
    agora: AGORA_EXEMPLO,
    ...mudar,
  }
}

const forma = (id: string, nome: string, tipo: string, total: number, informado: number | null = null) => ({
  forma_id: id,
  forma: nome,
  tipo,
  vendas: total,
  recebido_clientes: 0,
  total,
  soma_na_gaveta: tipo === 'dinheiro',
  informado,
})

export const CAIXAS_EXEMPLO: CaixaDoDia[] = [
  { id: 'cx-arthur', terminal: 1, operadorId: 'u-arthur', operador: 'Arthur', abertoEm: '2026-11-24T07:58:00-03:00', fechadoEm: null, vendido: 1846.2, situacao: 'aberto', temDivergencia: false },
  { id: 'cx-ana', terminal: 2, operadorId: 'u-ana', operador: 'Ana', abertoEm: '2026-11-24T08:02:00-03:00', fechadoEm: '2026-11-24T13:10:00-03:00', vendido: 1012.3, situacao: 'fechado', temDivergencia: true },
  { id: 'cx-carla', terminal: 2, operadorId: 'u-carla', operador: 'Carla', abertoEm: '2026-11-24T13:24:00-03:00', fechadoEm: null, vendido: 624, situacao: 'aberto', temDivergencia: false },
]

export function resumosExemplo(): Record<string, ResumoCaixa> {
  return {
    'cx-arthur': resumoBase(
      { id: 'cx-arthur', terminal: 1, nome: 'Arthur', abertoEm: '2026-11-24T07:58:00-03:00', fechadoEm: null },
      {
        por_forma: [forma(FORMA.dinheiro, 'Dinheiro', 'dinheiro', 640.2), forma(FORMA.pix, 'Pix', 'pix', 720), forma(FORMA.debito, 'Débito', 'debito', 286), forma(FORMA.credito, 'Crédito', 'credito', 200)],
        vendido_dav: 1846.2,
        qtd_vendas_dav: 21,
        total_recebido: 1846.2,
        dinheiro_gaveta: 740.2,
      },
    ),
    'cx-ana': resumoBase(
      { id: 'cx-ana', terminal: 2, nome: 'Ana', abertoEm: '2026-11-24T08:02:00-03:00', fechadoEm: '2026-11-24T13:10:00-03:00' },
      {
        sangrias: 100,
        por_forma: [
          forma(FORMA.dinheiro, 'Dinheiro', 'dinheiro', 412),
          forma(FORMA.pix, 'Pix', 'pix', 318.4),
          forma(FORMA.debito, 'Débito', 'debito', 146.9),
          forma(FORMA.credito, 'Crédito', 'credito', 85),
          forma(FORMA.prazo, 'PRAZO', 'prazo', 50),
          forma(FORMA.creditoCliente, 'Crédito do cliente', 'credito_cliente', 0),
        ],
        vendido_dav: 862.3,
        vendido_nfce: 150,
        qtd_vendas_dav: 11,
        qtd_vendas_nfce: 2,
        prazo_liquido: 50,
        total_recebido: 962.3,
        dinheiro_gaveta: 412,
        divergencias: [DIVERGENCIA_ANA],
      },
    ),
    'cx-carla': resumoBase(
      { id: 'cx-carla', terminal: 2, nome: 'Carla', abertoEm: '2026-11-24T13:24:00-03:00', fechadoEm: null },
      {
        por_forma: [forma(FORMA.dinheiro, 'Dinheiro', 'dinheiro', 224), forma(FORMA.pix, 'Pix', 'pix', 260), forma(FORMA.debito, 'Débito', 'debito', 140)],
        vendido_dav: 624,
        qtd_vendas_dav: 8,
        total_recebido: 624,
        dinheiro_gaveta: 324,
      },
    ),
  }
}

/**
 * O resumo de um caixa de fechamento cego como o banco da 1020 manda: por forma o informado, o esperado (dinheiro = gaveta) e a
 * diferença (informado − esperado); no resumo, os totais das formas informadas que contam no total recebido (sem PRAZO e Crédito do
 * cliente). Só para testes e vitrine (é o que interno.resumo_caixa devolve, montado à mão). `retratoAntigo` imita o caixa fechado
 * antes da 1020: só o informado, sem esperado, diferença nem totais.
 */
export function resumoCego(base: ResumoCaixa, informados: Record<string, number>, opcoes: { retratoAntigo?: boolean } = {}): ResumoCaixa {
  const c = (n: number) => Math.round(n * 100)
  let informadoTotal = 0
  let esperadoTotal = 0
  const por_forma = base.por_forma.map((f) => {
    const informado = informados[f.forma_id] ?? null
    if (opcoes.retratoAntigo) return { ...f, informado }
    const esperado = f.tipo === 'dinheiro' ? base.dinheiro_gaveta : f.total
    if (informado != null && f.tipo !== 'prazo' && f.tipo !== 'credito_cliente') {
      informadoTotal += c(informado)
      esperadoTotal += c(esperado)
    }
    return { ...f, informado, esperado, diferenca: informado != null ? (c(informado) - c(esperado)) / 100 : null }
  })
  if (opcoes.retratoAntigo) return { ...base, por_forma }
  return { ...base, por_forma, informado_total: informadoTotal / 100, esperado_total: esperadoTotal / 100, diferenca_total: (informadoTotal - esperadoTotal) / 100 }
}

export interface OpcoesMemoriaH03 {
  /** Dia de hoje do servidor. */
  hoje?: string
  /** Caixas por dia. Padrão: os três do desenho em 24/11/2026. */
  dias?: Record<string, CaixaDoDia[]>
  resumos?: Record<string, ResumoCaixa>
  /** Total do relatório Vendas por período (padrão: igual à soma). Número, ou erro com o código do ErroRpc. */
  totalRelatorio?: number | { erro: string; mensagem?: string }
  /** O usuário não tem a permissão: a primeira tentativa de desfazer pede a senha de quem tem. */
  exigeSenha?: boolean
  /** Falha do desfazer: 'perder_resposta' grava no banco e a resposta se perde. */
  desfazerFalha?: 'perder_resposta' | { codigo: string; mensagem: string }
  /** Falha de leitura de cada parte. */
  falharCaixas?: boolean
  falharResumo?: boolean
  atraso?: number
}

export interface FonteMemoriaH03 extends FonteH03 {
  hojeAtual: string
  dias: Record<string, CaixaDoDia[]>
  resumos: Record<string, ResumoCaixa>
  chamadas: string[]
  desfeitas: { divergenciaId: string; motivo?: string; token: string | null }[]
  opcoes: OpcoesMemoriaH03
  mudar: () => void
}

export function criarFonteMemoriaH03(o: OpcoesMemoriaH03 = {}): FonteMemoriaH03 {
  const ouvintes = new Set<() => void>()
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const f: FonteMemoriaH03 = {
    hojeAtual: o.hoje ?? HOJE_EXEMPLO,
    dias: o.dias ?? { [HOJE_EXEMPLO]: CAIXAS_EXEMPLO.map((c) => ({ ...c })) },
    resumos: o.resumos ?? resumosExemplo(),
    chamadas: [],
    desfeitas: [],
    opcoes: o,
    async hoje() {
      await esperar()
      return f.hojeAtual
    },
    async caixas(lojaId, dia) {
      await esperar()
      f.chamadas.push(`caixas:${lojaId}:${dia}`)
      if (f.opcoes.falharCaixas) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return (f.dias[dia] ?? []).map((c) => ({ ...c }))
    },
    async resumo(caixaId) {
      await esperar()
      f.chamadas.push(`resumo:${caixaId}`)
      if (f.opcoes.falharResumo) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      const r = f.resumos[caixaId]
      if (!r) throw new ErroRpc('caixa_inexistente', 'Caixa não encontrado')
      return JSON.parse(JSON.stringify(r)) as ResumoCaixa
    },
    async totalVendasPorPeriodo(lojaId, dia) {
      await esperar()
      f.chamadas.push(`relatorio:${lojaId}:${dia}`)
      const t = f.opcoes.totalRelatorio
      if (t && typeof t === 'object') throw new ErroRpc(t.erro, t.mensagem ?? 'Erro no servidor. Tente de novo')
      if (typeof t === 'number') return t
      return (f.dias[dia] ?? []).reduce((s, c) => s + Math.round(c.vendido * 100), 0) / 100
    },
    async fantasia() {
      await esperar()
      return 'Smoke House Tabacaria'
    },
    async desfazer({ divergenciaId, motivo, token }) {
      await esperar()
      f.chamadas.push(`desfazer:${divergenciaId}`)
      if (f.opcoes.exigeSenha && !token) throw new ErroRpc('senha_supervisor', 'Peça a senha de quem tem permissão', 'caixa.desfazer_divergencia')
      const falha = f.opcoes.desfazerFalha
      if (falha && falha !== 'perder_resposta') throw new ErroRpc(falha.codigo, falha.mensagem)
      const dono = Object.values(f.resumos).find((r) => r.divergencias.some((d) => d.id === divergenciaId))
      const div = dono?.divergencias.find((d) => d.id === divergenciaId)
      if (!dono || !div) throw new ErroRpc('divergencia_inexistente', 'Divergência não encontrada ou já desfeita')
      f.desfeitas.push({ divergenciaId, motivo, token })
      dono.divergencias = dono.divergencias.filter((d) => d.id !== divergenciaId)
      for (const lista of Object.values(f.dias)) {
        const c = lista.find((x) => x.id === dono.caixa_id)
        if (c) c.temDivergencia = dono.divergencias.length > 0
      }
      if (falha === 'perder_resposta') throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
    },
    assinar(_loja, aoMudar) {
      ouvintes.add(aoMudar)
      return () => ouvintes.delete(aoMudar)
    },
    mudar() {
      for (const a of ouvintes) a()
    },
  }
  return f
}
