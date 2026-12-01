// H08 · Cadastro de produto: contas e conferências da tela (cartão ES-02).
// Tudo aqui é só para o operador ver o erro na hora. Quem decide é o banco (public.salvar_produto),
// que repete cada validação em transação; o erro dele aparece no mesmo campo (ERRO_PARA_CAMPO).

/** Lê dinheiro ou número digitado com vírgula ou ponto: "23,50", "23.50", "1.234,50", "R$ 7,70". null se vazio ou inválido. */
export function lerNumero(texto: string | null | undefined): number | null {
  if (texto == null) return null
  let s = String(texto).replace(/R\$|%|\s/g, '')
  if (s === '') return null
  const temVirgula = s.includes(',')
  const pontos = (s.match(/\./g) ?? []).length
  if (temVirgula) s = s.replace(/\./g, '').replace(',', '.')
  else if (pontos > 1) return null
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** 7.7 → "7,70" (sem R$, para dentro do campo). */
export function textoDinheiro(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return ''
  return n.toFixed(2).replace('.', ',')
}

/** 45 → "45,0"; casas = 1 por padrão. */
export function textoPct(n: number | null | undefined, casas = 1): string {
  if (n == null || !Number.isFinite(n)) return ''
  return n.toFixed(casas).replace('.', ',')
}

const arred2 = (n: number) => Math.round(n * 100) / 100

/** Margem sobre o preço de venda (mesma conta do banco): (venda − custo) / venda × 100. */
export function margemDe(custo: number, venda: number): number | null {
  if (!(venda > 0) || !(custo >= 0)) return null
  return ((venda - custo) / venda) * 100
}

/** Preço de venda para uma margem: custo / (1 − margem). Margem precisa ficar abaixo de 100%. */
export function vendaDe(custo: number, margemPct: number): number | null {
  if (!(custo > 0) || !(margemPct < 100)) return null
  return arred2(custo / (1 - margemPct / 100))
}

/** Lucro por unidade e markup (sobre o custo), como em produto_detalhe. */
export function lucroMarkup(custo: number | null, venda: number | null): { lucro: number | null; markup: number | null } {
  if (custo == null || venda == null || !(custo > 0) || !(venda > 0)) return { lucro: null, markup: null }
  return { lucro: arred2(venda - custo), markup: ((venda - custo) / custo) * 100 }
}

export type CampoPreco = 'custo' | 'margem' | 'venda'
export interface Precos {
  custo: string
  margem: string
  venda: string
}

/**
 * Custo, margem e venda se calculam entre si. O campo que a pessoa digitou fica como está:
 * - custo: mantém a margem e recalcula a venda (se não há margem, recalcula a margem pela venda);
 * - margem: recalcula a venda;
 * - venda: recalcula a margem.
 * `margemExata` é a margem antes da mudança, sem o arredondamento do campo (evita o preço "andar").
 */
export function recalcular(atual: Precos, campo: CampoPreco, texto: string, margemExata?: number | null): Precos {
  const novo = { ...atual, [campo]: texto }
  const c = lerNumero(novo.custo)
  const m = lerNumero(novo.margem)
  const v = lerNumero(novo.venda)
  if (campo === 'custo') {
    const margem = margemExata ?? m
    if (c != null && c > 0 && margem != null && margem < 100) novo.venda = textoDinheiro(vendaDe(c, margem))
    else if (c != null && v != null) novo.margem = textoPct(margemDe(c, v))
  } else if (campo === 'margem') {
    if (c != null && c > 0 && m != null && m < 100) novo.venda = textoDinheiro(vendaDe(c, m))
  } else if (c != null && v != null && v > 0) {
    novo.margem = textoPct(margemDe(c, v))
  }
  return novo
}

// ── Código de barras (GTIN) ─────────────────────────────────────────────────

/** Dígito verificador GTIN (8, 12, 13 ou 14): pesos 3 e 1 a partir da direita, sem o último dígito. */
export function digitoVerificador(semDigito: string): number {
  let soma = 0
  for (let i = 0; i < semDigito.length; i++) {
    const d = Number(semDigito[semDigito.length - 1 - i])
    soma += d * (i % 2 === 0 ? 3 : 1)
  }
  return (10 - (soma % 10)) % 10
}

export type ProblemaGtin = 'tamanho' | 'digito' | null

/** null = válido (ou vazio, que é permitido). */
export function problemaGtin(codigo: string): ProblemaGtin {
  const s = codigo.trim()
  if (s === '') return null
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return 'tamanho'
  return digitoVerificador(s.slice(0, -1)) === Number(s[s.length - 1]) ? null : 'digito'
}

/** Código interno da loja (gerado pelo botão Gerar): começa com 2. */
export const ehCodigoInterno = (codigo: string) => /^2\d{12}$/.test(codigo.trim())

// ── Fiscal ──────────────────────────────────────────────────────────────────

export const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

/** "96132000" → "9613.20.00" (só para mostrar; grava só os dígitos). */
export function formatarNcm(ncm: string | null | undefined): string {
  const d = soDigitos(ncm).slice(0, 8)
  if (d.length <= 4) return d
  if (d.length <= 6) return `${d.slice(0, 4)}.${d.slice(4)}`
  return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}`
}

/** "0400100" → "04.001.00". */
export function formatarCest(cest: string | null | undefined): string {
  const d = soDigitos(cest).slice(0, 7)
  if (d.length <= 2) return d
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`
}

/** Categoria com os padrões fiscais gravados no banco (P5 provisório vem daqui, nunca do código). */
export interface CategoriaFiscal {
  id: string
  nome: string
  ncm_sugerido: string | null
  cest_sugerido: string | null
  cfop_padrao: string | null
  csosn_padrao: string | null
}

export interface CamposFiscais {
  ncm: string
  cest: string
  cfop: string
  csosn: string
}

/**
 * O que a categoria preenche ao ser escolhida: só os campos que a categoria tem. Devolve os campos
 * novos e a lista dos que mudaram (para a tela dizer "padrão da categoria").
 */
export function padroesDaCategoria(cat: CategoriaFiscal | null | undefined, atual: CamposFiscais): { campos: CamposFiscais; preenchidos: (keyof CamposFiscais)[] } {
  const campos = { ...atual }
  const preenchidos: (keyof CamposFiscais)[] = []
  if (!cat) return { campos, preenchidos }
  const pares: [keyof CamposFiscais, string | null][] = [
    ['ncm', cat.ncm_sugerido],
    ['cest', cat.cest_sugerido],
    ['cfop', cat.cfop_padrao],
    ['csosn', cat.csosn_padrao],
  ]
  for (const [k, v] of pares) {
    const d = soDigitos(v)
    if (d) {
      campos[k] = k === 'ncm' ? formatarNcm(d) : k === 'cest' ? formatarCest(d) : d
      preenchidos.push(k)
    }
  }
  return { campos, preenchidos }
}

// ── Formulário ──────────────────────────────────────────────────────────────

export interface Formulario {
  ativo: boolean
  descricao: string
  codigo_barras: string
  referencia: string
  categoria_id: string
  marca: string
  unidade: 'UN' | 'CX' | 'PCT' | 'KIT' | 'PAR'
  fornecedor_id: string
  custo: string
  margem: string
  venda: string
  atacado: string
  qtd_min_atacado: string
  desconto_max: string
  estoque_inicial: string
  local_inicial: 'frente' | 'fundo'
  minimo_frente: string
  minimo_fundo: string
  localizacao: string
  ncm: string
  cest: string
  cfop: string
  csosn: string
  origem: string
  cst_ibscbs: string
  cclass_trib: string
}

export type CampoForm = keyof Formulario
export type Erros = Partial<Record<CampoForm, string>>

export const UNIDADES = ['UN', 'CX', 'PCT', 'KIT', 'PAR'] as const

const inteiro = (s: string) => /^\d+$/.test(s.trim())

/** Conferência antes de mandar ao banco. `novo` libera o estoque inicial. */
export function validar(f: Formulario, novo: boolean): Erros {
  const e: Erros = {}
  if (!f.descricao.trim()) e.descricao = 'Informe a descrição'

  const g = problemaGtin(f.codigo_barras)
  if (g === 'tamanho') e.codigo_barras = 'Código de barras com 8, 12, 13 ou 14 dígitos'
  else if (g === 'digito') e.codigo_barras = 'Dígito verificador não confere'

  const c = lerNumero(f.custo)
  const v = lerNumero(f.venda)
  const m = lerNumero(f.margem)
  const a = lerNumero(f.atacado)
  if (c == null || c <= 0) e.custo = 'O custo precisa ser maior que zero'
  if (v == null || v <= 0) e.venda = 'O preço de venda precisa ser maior que zero'
  else if (c != null && c > 0 && v < c) e.venda = 'O preço não pode ficar abaixo do custo'
  if (f.margem.trim() && (m == null || m >= 100)) e.margem = 'A margem precisa ficar abaixo de 100%'
  if (f.atacado.trim()) {
    if (a == null || a <= 0) e.atacado = 'Preço de atacado maior que zero'
    else if (v != null && a > v) e.atacado = 'O atacado não pode passar do preço de venda'
  }
  if (f.qtd_min_atacado.trim() && (!inteiro(f.qtd_min_atacado) || Number(f.qtd_min_atacado) <= 0)) {
    e.qtd_min_atacado = 'Quantidade inteira maior que zero'
  }
  const d = lerNumero(f.desconto_max)
  if (f.desconto_max.trim() && (d == null || d < 0 || d > 100)) e.desconto_max = 'Desconto máximo entre 0 e 100%'

  if (novo && f.estoque_inicial.trim() && !inteiro(f.estoque_inicial)) e.estoque_inicial = 'Estoque inicial em número inteiro'
  if (f.minimo_frente.trim() && !inteiro(f.minimo_frente)) e.minimo_frente = 'Número inteiro, não negativo'
  if (f.minimo_fundo.trim() && !inteiro(f.minimo_fundo)) e.minimo_fundo = 'Número inteiro, não negativo'

  const ncm = soDigitos(f.ncm)
  if (f.ncm.trim() && ncm.length !== 8) e.ncm = 'NCM com 8 dígitos'
  const cest = soDigitos(f.cest)
  if (f.cest.trim() && cest.length !== 7) e.cest = 'CEST com 7 dígitos'
  if (f.cfop.trim() && soDigitos(f.cfop).length !== 4) e.cfop = 'CFOP com 4 dígitos'
  if (f.csosn.trim() && soDigitos(f.csosn).length !== 3) e.csosn = 'CSOSN com 3 dígitos'
  if (f.cst_ibscbs.trim() && soDigitos(f.cst_ibscbs).length !== 3) e.cst_ibscbs = 'CST com 3 dígitos'
  if (f.cclass_trib.trim() && soDigitos(f.cclass_trib).length !== 6) e.cclass_trib = 'cClassTrib com 6 dígitos'
  return e
}

/** Código de erro do banco (ErroRpc.codigo) → campo que fica vermelho. */
export const ERRO_PARA_CAMPO: Record<string, CampoForm> = {
  descricao_obrigatoria: 'descricao',
  descricao_repetida: 'descricao',
  custo_invalido: 'custo',
  preco_invalido: 'venda',
  preco_abaixo_custo: 'venda',
  atacado_acima_venda: 'atacado',
  codigo_barras_invalido: 'codigo_barras',
  codigo_barras_repetido: 'codigo_barras',
  unidade_invalida: 'unidade',
  desconto_invalido: 'desconto_max',
  ncm_invalido: 'ncm',
  cest_obrigatorio: 'cest',
  minimo_invalido: 'minimo_frente',
  quantidade_invalida: 'estoque_inicial',
  local_invalido: 'local_inicial',
}

const nulo = (s: string) => (s.trim() === '' ? null : s.trim())
const digitosOuNulo = (s: string) => nulo(soDigitos(s))

/** Monta o p_dados de salvar_produto. Estoque inicial só vai no cadastro novo. */
export function montarDados(
  f: Formulario,
  extra: { novo: boolean; marca_id: string | null; foto_path: string | null },
): Record<string, unknown> {
  const dados: Record<string, unknown> = {
    ativo: f.ativo,
    descricao: f.descricao.trim(),
    codigo_barras: nulo(f.codigo_barras),
    referencia: nulo(f.referencia),
    categoria_id: nulo(f.categoria_id),
    marca_id: extra.marca_id,
    unidade: f.unidade,
    fornecedor_id: nulo(f.fornecedor_id),
    custo: lerNumero(f.custo),
    preco_venda: lerNumero(f.venda),
    preco_atacado: lerNumero(f.atacado),
    qtd_min_atacado: f.qtd_min_atacado.trim() ? Number(f.qtd_min_atacado) : null,
    desconto_max_pct: lerNumero(f.desconto_max) ?? 0,
    localizacao: nulo(f.localizacao),
    foto_path: extra.foto_path,
    ncm: digitosOuNulo(f.ncm),
    cest: digitosOuNulo(f.cest),
    cfop: digitosOuNulo(f.cfop),
    csosn: digitosOuNulo(f.csosn),
    origem: Number(f.origem || 0),
    cst_ibscbs: digitosOuNulo(f.cst_ibscbs),
    cclass_trib: digitosOuNulo(f.cclass_trib),
    minimo_frente: f.minimo_frente.trim() ? Number(f.minimo_frente) : 0,
    minimo_fundo: f.minimo_fundo.trim() ? Number(f.minimo_fundo) : 0,
  }
  if (extra.novo) {
    const ini = f.estoque_inicial.trim() ? Number(f.estoque_inicial) : 0
    dados.estoque_inicial = ini
    dados.local_inicial = f.local_inicial
  }
  return dados
}

/** Variação entre dois custos, em %, com o sentido (▲ subiu, ▼ caiu). */
export function variacao(anterior: number | null, novo: number): { pct: number; sentido: 'subiu' | 'caiu' | 'igual' } | null {
  if (anterior == null || !(anterior > 0)) return null
  const pct = ((novo - anterior) / anterior) * 100
  return { pct: Math.abs(pct), sentido: pct > 0.0001 ? 'subiu' : pct < -0.0001 ? 'caiu' : 'igual' }
}
