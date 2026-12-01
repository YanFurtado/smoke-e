// N04 · regras puras de Notas emitidas (testadas em regras.test.ts).

export type SituacaoNfce = 'pendente' | 'autorizada' | 'contingencia' | 'rejeitada' | 'cancelada' | 'denegada' | 'inutilizada'

export interface NotaLista {
  id: string
  serie: number
  numero: number
  situacao: SituacaoNfce
  chave: string | null
  dhEmi: string | null
  total: number
  cliente: string | null
  cpf: string | null
  temXml: boolean
  temDanfe: boolean
}

export interface ItemNota {
  nItem: number
  descricao: string
  quantidade: number
  precoUnitario: number
  total: number
  /** 0810 (nfce_itens_tributos): null enquanto não houver. */
  vCbs: number | null
  vIbs: number | null
  pCbs: number | null
  pIbsUf: number | null
}

export interface DetalheNota {
  protocolo: string | null
  operador: string | null
  terminal: string | null
  desconto: number
  tributosAprox: number | null
  pagamentos: { forma: string; valor: number }[]
  itens: ItemNota[]
  motivo: string | null
}

export const FILTROS = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'autorizada', rotulo: 'Autorizadas' },
  { id: 'cancelada', rotulo: 'Canceladas' },
  { id: 'contingencia', rotulo: 'Em contingência' },
  { id: 'rejeitada', rotulo: 'Rejeitadas' },
] as const
export type Filtro = (typeof FILTROS)[number]['id']

const ROTULO: Record<SituacaoNfce, string> = {
  pendente: 'Pendente',
  autorizada: 'Autorizada',
  contingencia: 'Em contingência',
  rejeitada: 'Rejeitada',
  cancelada: 'Cancelada',
  denegada: 'Denegada',
  inutilizada: 'Inutilizada',
}
export const rotuloSituacao = (s: SituacaoNfce) => ROTULO[s]

export function tomSituacao(s: SituacaoNfce): 'positivo' | 'erro' | 'aviso' | 'apagado' {
  if (s === 'autorizada') return 'positivo'
  if (s === 'cancelada' || s === 'rejeitada' || s === 'denegada') return 'erro'
  if (s === 'contingencia' || s === 'pendente') return 'aviso'
  return 'apagado'
}

/** "Rejeitadas" junta pendente e denegada: tudo o que precisa de ação e não está autorizado. */
function noFiltro(n: NotaLista, f: Filtro): boolean {
  if (f === 'todas') return true
  if (f === 'rejeitada') return n.situacao === 'rejeitada' || n.situacao === 'denegada' || n.situacao === 'pendente'
  return n.situacao === f
}

export function contagens(notas: NotaLista[]): Record<Filtro, number> {
  const c = { todas: 0, autorizada: 0, cancelada: 0, contingencia: 0, rejeitada: 0 } as Record<Filtro, number>
  for (const n of notas) for (const f of FILTROS) if (noFiltro(n, f.id)) c[f.id]++
  return c
}

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Busca por número ("4823" ou "4.823"), chave (qualquer trecho) ou nome do cliente. */
export function filtrar(notas: NotaLista[], f: Filtro, busca: string): NotaLista[] {
  const q = busca.trim()
  const digitos = q.replace(/\D/g, '')
  const texto = normalizar(q)
  return notas.filter((n) => {
    if (!noFiltro(n, f)) return false
    if (!q) return true
    if (digitos && (String(n.numero) === digitos || (digitos.length >= 4 && (n.chave ?? '').includes(digitos)))) return true
    return !!n.cliente && normalizar(n.cliente).includes(texto)
  })
}

/** Últimos 8 dígitos da chave em dois blocos, como na prévia: "… 8193 3372". */
export function chaveCurta(chave: string | null): string {
  if (!chave) return '—'
  const f = chave.slice(-8)
  return `… ${f.slice(0, 4)} ${f.slice(4)}`
}

/** Chave inteira em blocos de 4. */
export function chaveEmBlocos(chave: string): string {
  return chave.replace(/(\d{4})(?=\d)/g, '$1 ')
}

export function numeroNota(n: number): string {
  return n.toLocaleString('pt-BR')
}

export function cpfMascarado(doc: string | null): string | null {
  if (!doc) return null
  if (doc.length === 11) return `${doc.slice(0, 3)}.${doc.slice(3, 6)}.${doc.slice(6, 9)}-${doc.slice(9)}`
  if (doc.length === 14) return `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}/${doc.slice(8, 12)}-${doc.slice(12)}`
  return doc
}

export function horaLocal(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function dataHoraLocal(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .format(new Date(iso))
    .replace(',', '')
}

/** O que cada nota deixa fazer agora. Cancelar: só nota autorizada; o prazo, a justificativa e a senha quem confere é o banco (N06). */
export function acoes(n: NotaLista) {
  return {
    danfe: n.temDanfe,
    xml: n.temXml,
    consultar: !!n.chave,
    cancelar: n.situacao === 'autorizada' && !!n.chave,
  }
}
