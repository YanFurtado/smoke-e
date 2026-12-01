// Regras de tela da H21 (as de verdade estão em salvar_fornecedor e excluir_fornecedor, no banco).

export interface Fornecedor {
  id: string
  razao_social: string
  /** 14 dígitos ou null. */
  cnpj: string | null
  contato: string | null
  /** Só dígitos. */
  telefone: string | null
  email: string | null
  cidade: string | null
  uf: string | null
}

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']

export const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

// promover: a mesma conta existe em interno.cnpj_valido (banco) e na H18; vira util compartilhado na junção.
export function cnpjValido(cnpj: string): boolean {
  const d = soDigitos(cnpj)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = pesos.reduce((s, p, i) => s + Number(d[i]) * p, 0)
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13])
}

export function mascaraCnpj(s: string | null | undefined): string {
  return soDigitos(s)
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

/** (87) 3862-1450 ou (87) 99999-1450. */
export function mascaraTelefone(s: string | null | undefined): string {
  const d = soDigitos(s).slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export interface FormFornecedor {
  razao_social: string
  cnpj: string
  contato: string
  telefone: string
  email: string
  cidade: string
  uf: string
}

export const formVazio = (): FormFornecedor => ({ razao_social: '', cnpj: '', contato: '', telefone: '', email: '', cidade: '', uf: '' })

export const formDe = (f: Fornecedor): FormFornecedor => ({
  razao_social: f.razao_social,
  cnpj: mascaraCnpj(f.cnpj),
  contato: f.contato ?? '',
  telefone: mascaraTelefone(f.telefone),
  email: f.email ?? '',
  cidade: f.cidade ?? '',
  uf: f.uf ?? '',
})

export type ErrosFornecedor = Partial<Record<keyof FormFornecedor | 'geral', string>>

export function validar(f: FormFornecedor, todos: Fornecedor[], idAtual: string | null): ErrosFornecedor {
  const e: ErrosFornecedor = {}
  if (!f.razao_social.trim()) e.razao_social = 'Informe a razão social'
  const cnpj = soDigitos(f.cnpj)
  if (cnpj) {
    if (!cnpjValido(cnpj)) e.cnpj = 'CNPJ inválido'
    else if (todos.some((x) => x.id !== idAtual && x.cnpj === cnpj)) e.cnpj = 'Já existe um fornecedor com esse CNPJ'
  }
  const tel = soDigitos(f.telefone)
  if (tel && (tel.length < 10 || tel.length > 11)) e.telefone = 'Telefone com DDD, 10 ou 11 dígitos'
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'E-mail inválido'
  return e
}

export const temErro = (e: ErrosFornecedor) => Object.values(e).some(Boolean)

/** O que vai no p_dados de salvar_fornecedor. */
export function paraBanco(f: FormFornecedor) {
  return {
    razao_social: f.razao_social.trim(),
    cnpj: soDigitos(f.cnpj) || null,
    contato: f.contato.trim() || null,
    telefone: soDigitos(f.telefone) || null,
    email: f.email.trim() || null,
    cidade: f.cidade.trim() || null,
    uf: f.uf || null,
  }
}

export function ondeFica(codigo: string): keyof FormFornecedor | 'geral' {
  if (codigo === 'razao_social_obrigatoria') return 'razao_social'
  if (codigo === 'cnpj_invalido' || codigo === 'cnpj_repetido') return 'cnpj'
  return 'geral'
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Busca por razão social, CNPJ (com ou sem pontos), cidade e contato. */
export function filtrar(lista: Fornecedor[], busca: string): Fornecedor[] {
  const q = semAcento(busca.trim())
  const d = soDigitos(busca)
  if (!q) return lista
  return lista.filter((f) => {
    if (d.length >= 2 && (f.cnpj ?? '').includes(d)) return true
    return semAcento([f.razao_social, f.cidade ?? '', f.contato ?? '', f.uf ?? ''].join(' ')).includes(q)
  })
}

export const ordenar = (lista: Fornecedor[]) => [...lista].sort((a, b) => a.razao_social.localeCompare(b.razao_social, 'pt-BR'))

export const cidadeUf = (f: Fornecedor) => [f.cidade, f.uf].filter(Boolean).join('-')

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
