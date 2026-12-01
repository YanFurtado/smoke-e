// Máscaras e validações de tela do F2 (D14). O banco valida de novo em cadastrar_cliente (0500_clientes.sql);
// aqui é para o erro aparecer no campo antes de ir ao servidor.

export function soDigitos(texto: string): string {
  return texto.replace(/\D/g, '')
}

/** Mesma conta de interno.cpf_valido (0001_base.sql). */
export function cpfValido(texto: string): boolean {
  const d = soDigitos(texto)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const digito = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10])
}

/** Mesma conta de interno.cnpj_valido (0001_base.sql). */
export function cnpjValido(texto: string): boolean {
  const d = soDigitos(texto)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const digito = (pesos: number[]) => {
    const s = pesos.reduce((t, p, i) => t + Number(d[i]) * p, 0)
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  return digito([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && digito([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13])
}

/** Enquanto digita: até 11 dígitos vira CPF (123.456.789-09); de 12 a 14, CNPJ (12.345.678/0001-95). */
export function mascaraDocumento(texto: string): string {
  const d = soDigitos(texto).slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4')
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3/$4')
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, '$1.$2.$3/$4-$5')
}

/** (87) 99812-3344 ou (87) 3861-1234. */
export function mascaraTelefone(texto: string): string {
  const d = soDigitos(texto).slice(0, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  const ddd = `(${d.slice(0, 2)}) `
  const resto = d.slice(2)
  if (d.length <= 6) return ddd + resto
  const corte = d.length === 11 ? 5 : 4
  return `${ddd}${resto.slice(0, corte)}-${resto.slice(corte)}`
}

/** dd/mm/aaaa enquanto digita. */
export function mascaraData(texto: string): string {
  const d = soDigitos(texto).slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

/** "27/11/1997" → "1997-11-27"; data que não existe (31/02) ou fora do formato → null. */
export function dataParaIso(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
  if (!m) return null
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mes < 1 || mes > 12 || dia < 1 || ano < 1900) return null
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  if (dia > ultimo) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

/**
 * O que veio da busca do F1 vai para o campo certo, pela mesma regra de buscar_clientes: 14 dígitos = CNPJ,
 * 11 com CPF válido = CPF, outros números = telefone, texto = nome.
 */
export function campoDoTexto(texto: string): { campo: 'documento' | 'telefone' | 'nome'; valor: string } | null {
  const t = texto.trim()
  if (!t) return null
  const d = soDigitos(t)
  if (d && /^[\d\s().\-/]+$/.test(t)) {
    if (d.length === 14 || (d.length === 11 && cpfValido(d))) return { campo: 'documento', valor: mascaraDocumento(d) }
    return { campo: 'telefone', valor: mascaraTelefone(d) }
  }
  return { campo: 'nome', valor: t }
}

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

export interface Formulario {
  documento: string
  telefone: string
  nome: string
  nascimento: string
  email: string
  cidade: string
  uf: string
  aceitaOfertas: boolean
}

export type Erros = Partial<Record<'documento' | 'telefone' | 'nome' | 'nascimento' | 'email', string>>

/** Validações do F2 (especificação): nome; CPF 11 / CNPJ 14 (com dígitos conferidos); documento ou telefone com DDD; dd/mm/aaaa. */
export function validar(f: Formulario): Erros {
  const erros: Erros = {}
  const doc = soDigitos(f.documento)
  const tel = soDigitos(f.telefone)
  if (!f.nome.trim()) erros.nome = 'Informe o nome'
  if (doc.length === 11) {
    if (!cpfValido(doc)) erros.documento = 'CPF com dígito errado'
  } else if (doc.length === 14) {
    if (!cnpjValido(doc)) erros.documento = 'CNPJ com dígito errado'
  } else if (doc.length > 0) {
    erros.documento = 'CPF com 11 ou CNPJ com 14 dígitos'
  }
  if (tel.length > 0 && tel.length !== 10 && tel.length !== 11) erros.telefone = 'Telefone com DDD'
  if (!doc && !tel) erros.documento = 'Informe o documento ou o telefone com DDD'
  if (f.nascimento.trim() && !dataParaIso(f.nascimento)) erros.nascimento = 'Data inválida'
  if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) erros.email = 'E-mail inválido'
  return erros
}

/** Campo de cada recusa do banco (codigo do ErroRpc). */
export const CAMPO_DO_ERRO: Record<string, keyof Erros> = {
  nome_obrigatorio: 'nome',
  documento_invalido: 'documento',
  documento_repetido: 'documento',
  documento_ou_telefone: 'documento',
  telefone_invalido: 'telefone',
  email_invalido: 'email',
  nascimento_invalido: 'nascimento',
}
