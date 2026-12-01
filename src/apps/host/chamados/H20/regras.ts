// Regras de tela da H20 (o banco confere o resto: abrir_chamado e atualizar_chamado).
// Datas sempre na hora do servidor e no fuso da loja (America/Recife).

export type SituacaoChamado = 'aberto' | 'em_andamento' | 'concluido'

export interface Chamado {
  id: string
  categoria: string
  titulo: string
  descricao: string | null
  situacao: SituacaoChamado
  /** Nome de quem abriu. */
  aberto_por: string
  /** Nome de quem recebe (usuário ou perfil). */
  para: string
  criado_em: string
  concluido_em: string | null
  resposta: string | null
}

export type PerfilCodigo = 'administrador' | 'gerente' | 'supervisor_caixa' | 'operador_caixa' | 'faturista' | string

export interface PessoaH20 {
  id: string
  nome: string
  perfil_id: string
  ativo: boolean
}

export interface PerfilH20 {
  id: string
  codigo: PerfilCodigo
  nome: string
}

/** Para quem o chamado vai: um usuário ou qualquer pessoa de um perfil. */
export interface Destino {
  chave: string
  tipo: 'usuario' | 'perfil'
  id: string
  rotulo: string
}

export const CATEGORIAS = ['Estoque', 'Caixa', 'Cliente', 'Sistema', 'Outro']

/** Perfis que cada perfil pode acionar. Vendedor → supervisor; supervisor → vendedor ou gerente; os demais, qualquer um. */
export function perfisAlcancaveis(meu: PerfilCodigo): PerfilCodigo[] | 'todos' {
  if (meu === 'operador_caixa') return ['supervisor_caixa']
  if (meu === 'supervisor_caixa') return ['operador_caixa', 'gerente']
  return 'todos'
}

export function destinosPermitidos(meuId: string, meuPerfil: PerfilCodigo, pessoas: PessoaH20[], perfis: PerfilH20[]): Destino[] {
  const alcance = perfisAlcancaveis(meuPerfil)
  const vale = (p: PerfilH20) => alcance === 'todos' || alcance.includes(p.codigo)
  const liberados = perfis.filter(vale)
  const ids = new Set(liberados.map((p) => p.id))
  const perfilDe = new Map(perfis.map((p) => [p.id, p]))
  const grupos: Destino[] = liberados.map((p) => ({ chave: `perfil:${p.id}`, tipo: 'perfil', id: p.id, rotulo: `Qualquer ${p.nome.toLowerCase()}` }))
  const pessoasLiberadas = pessoas
    .filter((u) => u.ativo && u.id !== meuId && ids.has(u.perfil_id))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((u): Destino => ({ chave: `usuario:${u.id}`, tipo: 'usuario', id: u.id, rotulo: `${u.nome} · ${perfilDe.get(u.perfil_id)?.nome ?? ''}`.replace(/ · $/, '') }))
  return [...pessoasLiberadas, ...grupos]
}

export interface FormNovo {
  destino: string
  categoria: string
  titulo: string
  descricao: string
}

export type ErrosNovo = Partial<Record<keyof FormNovo | 'geral', string>>

export function validarNovo(f: FormNovo): ErrosNovo {
  const e: ErrosNovo = {}
  if (!f.destino) e.destino = 'Escolha para quem é o chamado'
  if (!f.categoria) e.categoria = 'Escolha a categoria'
  if (!f.titulo.trim()) e.titulo = 'Informe o assunto'
  return e
}

/** O erro do banco vira o campo certo (os textos são os do banco). */
export function ondeFicaNovo(codigo: string): keyof FormNovo | 'geral' {
  if (codigo === 'titulo_obrigatorio') return 'titulo'
  if (codigo === 'categoria_obrigatoria') return 'categoria'
  if (codigo === 'destino_obrigatorio') return 'destino'
  return 'geral'
}

// ---------------------------------------------------------------- Abertos

export const COLUNAS: { id: Exclude<SituacaoChamado, 'concluido'>; rotulo: string }[] = [
  { id: 'aberto', rotulo: 'Aberto' },
  { id: 'em_andamento', rotulo: 'Em andamento' },
]

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function filtrar(lista: Chamado[], busca: string, categoria: string): Chamado[] {
  const q = semAcento(busca.trim())
  return lista.filter((c) => {
    if (categoria !== 'todas' && c.categoria !== categoria) return false
    if (!q) return true
    return semAcento([c.titulo, c.descricao ?? '', c.categoria, c.aberto_por, c.para].join(' ')).includes(q)
  })
}

export interface Contagem {
  id: string
  rotulo: string
  contagem: number
}

/** Categorias que existem na lista (maior contagem primeiro), com "Todas" na frente. */
export function contagemPorCategoria(lista: Chamado[]): Contagem[] {
  const m = new Map<string, number>()
  for (const c of lista) m.set(c.categoria, (m.get(c.categoria) ?? 0) + 1)
  const itens = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([id, contagem]) => ({ id, rotulo: id, contagem }))
  return [{ id: 'todas', rotulo: 'Todas', contagem: lista.length }, ...itens]
}

/** Mais novo primeiro (o banco já devolve assim; garante a ordem). */
export const maisNovoPrimeiro = (a: Chamado, b: Chamado) => (a.criado_em < b.criado_em ? 1 : a.criado_em > b.criado_em ? -1 : 0)

// ---------------------------------------------------------------- Datas

const FUSO = 'America/Recife'

function partes(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour, min: p.minute, data: `${p.year}-${p.month}-${p.day}` }
}

/** 'AAAA-MM-DD' da loja. */
export function dataNaLoja(iso: string): string {
  return partes(iso)?.data ?? ''
}

export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number)
  const x = new Date(Date.UTC(a, m - 1, d + dias))
  return x.toISOString().slice(0, 10)
}

/** "hoje 09:12", "ontem 22:47", "21/11 11:30" (outro ano: "21/11/2025"). `agora` é a hora do servidor. */
export function quando(iso: string | null, agora: string): string {
  if (!iso) return ''
  const p = partes(iso)
  const a = partes(agora)
  if (!p || !a) return ''
  const hm = `${p.hora}:${p.min}`
  if (p.data === a.data) return `hoje ${hm}`
  if (p.data === somarDias(a.data, -1)) return `ontem ${hm}`
  if (p.ano === a.ano) return `${p.dia}/${p.mes} ${hm}`
  return `${p.dia}/${p.mes}/${p.ano}`
}

/** "24/11/2026 09:12". */
export function dataCompleta(iso: string | null): string {
  if (!iso) return ''
  const p = partes(iso)
  return p ? `${p.dia}/${p.mes}/${p.ano} ${p.hora}:${p.min}` : ''
}

export function horaCurta(iso: string | null): string {
  const p = iso ? partes(iso) : null
  return p ? `${p.hora}:${p.min}` : ''
}

export function dataBr(data: string): string {
  const [a, m, d] = data.split('-')
  return a && m && d ? `${d}/${m}/${a}` : ''
}

// ---------------------------------------------------------------- Concluídos

export interface Periodo {
  de: string
  ate: string
}

/** Últimos 30 dias até hoje (data do servidor). */
export function periodoPadrao(hoje: string): Periodo {
  return { de: somarDias(hoje, -29), ate: hoje }
}

export function validarPeriodo(p: Periodo, hoje: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.de) || !/^\d{4}-\d{2}-\d{2}$/.test(p.ate)) return 'Informe as duas datas'
  if (p.de > p.ate) return 'A data final não pode ser antes da inicial'
  if (p.ate > hoje) return 'Não há chamados concluídos em data futura'
  return null
}

export const POR_PAGINA = 10

export function paginar<T>(lista: T[], pagina: number, tamanho = POR_PAGINA): { itens: T[]; pagina: number; paginas: number } {
  const paginas = Math.max(1, Math.ceil(lista.length / tamanho))
  const p = Math.min(Math.max(1, pagina), paginas)
  return { itens: lista.slice((p - 1) * tamanho, p * tamanho), pagina: p, paginas }
}

export function minutosAteConcluir(c: Chamado): number | null {
  if (!c.concluido_em) return null
  const ms = new Date(c.concluido_em).getTime() - new Date(c.criado_em).getTime()
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 60000) : null
}

/** "25 min", "2 h 10 min", "1 d 3 h". */
export function duracao(min: number | null): string {
  if (min == null) return '-'
  if (min < 60) return `${min} min`
  if (min < 1440) {
    const h = Math.floor(min / 60)
    const m = min % 60
    return m ? `${h} h ${m} min` : `${h} h`
  }
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  return h ? `${d} d ${h} h` : `${d} d`
}

export interface Indicadores {
  total: number
  tempoMedioMin: number | null
  categoriaTop: { categoria: string; contagem: number } | null
  porCategoria: { categoria: string; contagem: number }[]
}

export function indicadores(lista: Chamado[]): Indicadores {
  const m = new Map<string, number>()
  for (const c of lista) m.set(c.categoria, (m.get(c.categoria) ?? 0) + 1)
  const porCategoria = [...m.entries()].map(([categoria, contagem]) => ({ categoria, contagem })).sort((a, b) => b.contagem - a.contagem || a.categoria.localeCompare(b.categoria, 'pt-BR'))
  const tempos = lista.map(minutosAteConcluir).filter((x): x is number => x != null)
  return {
    total: lista.length,
    tempoMedioMin: tempos.length ? Math.round(tempos.reduce((s, x) => s + x, 0) / tempos.length) : null,
    categoriaTop: porCategoria[0] ?? null,
    porCategoria,
  }
}

export const NOME_SITUACAO: Record<SituacaoChamado, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', concluido: 'Concluído' }
