// Dados de exemplo de Vendas por período (01/11 a 24/11/2026, loja PNZ), enquanto o banco não tem
// a consulta. As 20 primeiras vendas são as da prévia H24; o resto é gerado de forma fixa (mesma semente).
// O "Faturado por forma" é somado destas vendas, então os totais das duas seções batem.

import { formatarInteiro } from '../formatos'
import type { Linha } from '../tipos'

export interface VendaExemplo {
  data: string // timestamptz
  documento: string
  cliente: string
  operadorId: string
  operador: string
  forma: string
  total: number
}

export const OPERADORES_EXEMPLO = [
  { id: '00000000-0000-4000-8000-000000000001', nome: 'Ana' },
  { id: '00000000-0000-4000-8000-000000000002', nome: 'Arthur' },
  { id: '00000000-0000-4000-8000-000000000003', nome: 'Lucas' },
]
const OP = Object.fromEntries(OPERADORES_EXEMPLO.map((o) => [o.nome, o.id]))

const PREVIA: Array<[string, string, string, string, string, number]> = [
  ['08:12', 'DAV 004902', 'Consumidor', 'Arthur', 'PIX', 37.0],
  ['08:31', 'NFC-e 1.104', 'Mariana Albuquerque', 'Arthur', 'Crédito', 289.0],
  ['09:05', 'DAV 004903', 'Consumidor', 'Ana', 'Dinheiro', 15.0],
  ['09:18', 'DAV 004904', 'João Victor Sampaio', 'Ana', 'PIX', 79.9],
  ['09:44', 'DAV 004905', 'Consumidor', 'Arthur', 'Débito', 46.0],
  ['10:02', 'NFC-e 1.105', 'Consumidor', 'Arthur', 'PIX', 12.0],
  ['10:27', 'DAV 004906', 'Tabacaria do Porto Ltda', 'Ana', 'PRAZO', 480.0],
  ['10:55', 'DAV 004907', 'Consumidor', 'Ana', 'Dinheiro', 25.0],
  ['11:13', 'DAV 004908', 'Larissa Menezes', 'Arthur', 'PIX', 63.9],
  ['11:40', 'DAV 004909', 'Consumidor', 'Arthur', 'Dinheiro', 10.0],
  ['12:06', 'NFC-e 1.106', 'Rafael Coelho Nunes', 'Ana', 'Débito', 120.0],
  ['12:31', 'DAV 004910', 'Consumidor', 'Ana', 'PIX', 32.0],
  ['13:02', 'DAV 004911', 'Consumidor', 'Arthur', 'Crédito', 45.0],
  ['13:20', 'DAV 004912', 'Pedro Henrique Brandão', 'Arthur', 'PIX', 18.0],
  ['13:48', 'DAV 004913', 'Consumidor', 'Ana', 'Dinheiro', 7.0],
  ['14:15', 'DAV 004914', 'Consumidor', 'Ana', 'PIX', 39.9],
  ['14:37', 'NFC-e 1.107', 'Carlos Eduardo Ribeiro', 'Arthur', 'Crédito', 334.0],
  ['15:01', 'DAV 004915', 'Consumidor', 'Arthur', 'Dinheiro', 20.0],
  ['15:26', 'DAV 004916', 'Consumidor', 'Ana', 'PIX', 8.0],
  ['15:52', 'DAV 004917', 'Bianca Torres Lima', 'Ana', 'Crédito do cliente', 50.0],
]

// Nomes compridos de propósito: a folha tem de quebrar a linha sem passar da margem.
const CLIENTES = [
  'Consumidor',
  'Consumidor',
  'Consumidor',
  'Consumidor',
  'Mariana Albuquerque',
  'João Victor Sampaio',
  'Larissa Menezes',
  'Rafael Coelho Nunes',
  'Pedro Henrique Brandão',
  'Carlos Eduardo Ribeiro',
  'Bianca Torres Lima',
  'Tabacaria do Porto Ltda',
  'Associação dos Revendedores de Tabaco e Conveniência do Vale do São Francisco Ltda',
  'Maria das Graças Albuquerque Cavalcanti de Sá Leitão Figueiredo',
]
const FORMAS = ['Dinheiro', 'PIX', 'PIX', 'PIX', 'Débito', 'Crédito', 'Crédito', 'PRAZO', 'Crédito do cliente']

function semente(s: number) {
  return () => {
    s |= 0
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gerar(): VendaExemplo[] {
  const vendas: VendaExemplo[] = PREVIA.map(([h, documento, cliente, operador, forma, total]) => ({
    data: `2026-11-01T${h}:00-03:00`,
    documento,
    cliente,
    operadorId: OP[operador],
    operador,
    forma,
    total,
  }))
  vendas.push({
    data: '2026-11-01T16:20:00-03:00',
    documento: 'DAV 004918',
    cliente: CLIENTES[12],
    operadorId: OP.Arthur,
    operador: 'Arthur',
    forma: 'PRAZO',
    total: 1236.5,
  })
  const rnd = semente(1124)
  const geradas: Array<Omit<VendaExemplo, 'documento'> & { nfce: boolean }> = []
  for (let dia = 2; dia <= 24; dia++) {
    for (let k = 0; k < 3; k++) {
      const hora = 8 + Math.floor(rnd() * 11)
      const min = Math.floor(rnd() * 60)
      const nfce = rnd() < 0.25
      const operador = rnd() < 0.5 ? 'Ana' : 'Arthur'
      const cliente = CLIENTES[Math.floor(rnd() * CLIENTES.length)]
      let forma = FORMAS[Math.floor(rnd() * FORMAS.length)]
      if (cliente === 'Consumidor' && (forma === 'PRAZO' || forma === 'Crédito do cliente')) forma = 'PIX'
      const total = Math.round((5 + rnd() * (forma === 'PRAZO' ? 600 : 180)) * 10) / 10
      const data = `2026-11-${String(dia).padStart(2, '0')}T${String(hora).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-03:00`
      geradas.push({ data, nfce, cliente, operadorId: OP[operador], operador, forma, total })
    }
  }
  // numeração em ordem de data (DAV por loja; NFC-e da série 1)
  let dav = 4919
  let nfce = 1108
  geradas.sort((a, b) => a.data.localeCompare(b.data))
  for (const { nfce: ehNfce, ...v } of geradas) {
    const documento = ehNfce ? `NFC-e ${formatarInteiro(nfce++)}` : `DAV ${String(dav++).padStart(6, '0')}`
    vendas.push({ ...v, documento })
  }
  return vendas.sort((a, b) => a.data.localeCompare(b.data))
}

export const VENDAS_EXEMPLO: readonly VendaExemplo[] = gerar()

/** Linhas do Faturado por forma somadas das vendas (centavos inteiros). */
export function formasDasVendas(vendas: readonly VendaExemplo[]): Linha[] {
  const ordem = ['Dinheiro', 'PIX', 'Débito', 'Crédito', 'PRAZO', 'Crédito do cliente']
  const soma = new Map<string, { n: number; c: number }>()
  for (const v of vendas) {
    const s = soma.get(v.forma) ?? { n: 0, c: 0 }
    s.n += 1
    s.c += Math.round(v.total * 100)
    soma.set(v.forma, s)
  }
  return ordem.filter((f) => soma.has(f)).map((f) => ({ forma: f, pagamentos: soma.get(f)!.n, valor: (soma.get(f)!.c / 100).toFixed(2) }))
}

/** Vendas de exemplo filtradas pelo período e operador (só testes e vitrine). */
export function vendasDoExemplo(f: { inicio: string; fim: string; operadorId?: string | null }): VendaExemplo[] {
  return VENDAS_EXEMPLO.filter((v) => {
    const dia = new Date(v.data).toLocaleDateString('sv-SE', { timeZone: 'America/Recife' })
    return dia >= f.inicio && dia <= f.fim && (!f.operadorId || v.operadorId === f.operadorId)
  })
}

/** Linhas da definição a partir das vendas de exemplo (como se a consulta trouxesse forma e pagamentos). */
export function dadosDoExemplo(f: { inicio: string; fim: string; operadorId?: string | null }) {
  const vendas = vendasDoExemplo(f)
  return {
    formas: formasDasVendas(vendas),
    vendas: vendas.map((v) => ({ data: v.data, documento: v.documento, cliente: v.cliente, operador: v.operador, forma: v.forma, total: v.total })),
  }
}

/** Resposta no formato da RPC relatorio('vendas_periodo') (com forma e pagamentos, migração 0951), para simular o banco nos testes. */
export function respostaRpcDoExemplo(f: { inicio: string; fim: string; operadorId?: string | null }) {
  const vendas = vendasDoExemplo(f)
  return {
    codigo: 'vendas_periodo',
    titulo: 'Vendas por período',
    de: f.inicio,
    ate: f.fim,
    linhas: vendas.map((v) => ({
      data: v.data,
      tipo: v.documento.startsWith('NFC-e') ? 'nfce' : 'dav',
      numero: Number(v.documento.replace(/\D/g, '')),
      cliente: v.cliente === 'Consumidor' ? null : v.cliente,
      operador: v.operador,
      forma: v.forma,
      desconto: 0,
      total: v.total,
    })),
    totais: { vendas: vendas.length, total: vendas.reduce((s, v) => s + Math.round(v.total * 100), 0) / 100 },
    por_forma: formasDasVendas(vendas).map((l) => ({ forma: l.forma, valor: Number(l.valor), pagamentos: l.pagamentos })),
  }
}
