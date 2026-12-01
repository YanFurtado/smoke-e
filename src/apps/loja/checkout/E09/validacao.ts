/*
  Dados do cliente no checkout (E09): máscaras e validação. As mesmas regras que loja_criar_pedido confere
  no servidor (0900_loja.sql), com os textos do protótipo (smokehouse-ecommerce/src/app.js, validate(1)).
*/

export interface DadosCliente {
  nome: string
  /** Como a pessoa digitou, com máscara: "(87) 98841-2207". */
  whatsapp: string
  /** dd/mm/aaaa */
  nascimento: string
}

export type ErrosCliente = Partial<Record<keyof DadosCliente, string>>

export const MENSAGENS = {
  nome: 'Digite nome e sobrenome.',
  whatsapp: 'Digite o WhatsApp com DDD.',
  nascimentoFormato: 'Use o formato dd/mm/aaaa.',
  menor: 'A compra é permitida apenas para maiores de 18 anos.',
} as const

const digitos = (v: string) => v.replace(/\D/g, '')

/** "87988412207" → "(87) 98841-2207"; aceita até 11 dígitos (fixo com 10 sai "(87) 3861-1234"). */
export function mascararWhatsApp(v: string): string {
  const d = digitos(v).slice(0, 11)
  if (d.length < 3) return d.length ? `(${d}` : ''
  const ddd = d.slice(0, 2)
  const resto = d.slice(2)
  if (resto.length <= 4) return `(${ddd}) ${resto}`
  const meio = d.length === 11 ? 5 : 4
  return `(${ddd}) ${resto.slice(0, meio)}-${resto.slice(meio)}`
}

/** "27111994" → "27/11/1994" */
export function mascararData(v: string): string {
  const d = digitos(v).slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

/** "27/11/1994" → "1994-11-27", ou null se a data não existe. */
export function dataISO(dmy: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy.trim())
  if (!m) return null
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia || ano < 1900) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

/** Idade completa em anos na data `hoje` (dia local), ou null se a data é inválida ou futura. */
export function idade(dmy: string, hoje: Date = new Date()): number | null {
  const iso = dataISO(dmy)
  if (!iso) return null
  const [ano, mes, dia] = iso.split('-').map(Number)
  let anos = hoje.getFullYear() - ano
  if (hoje.getMonth() + 1 < mes || (hoje.getMonth() + 1 === mes && hoje.getDate() < dia)) anos--
  return anos < 0 ? null : anos
}

export function validarCliente(d: DadosCliente, hoje: Date = new Date()): ErrosCliente {
  const e: ErrosCliente = {}
  if (d.nome.trim().split(/\s+/).filter((p) => p.length > 0).length < 2) e.nome = MENSAGENS.nome
  const w = digitos(d.whatsapp)
  if (w.length !== 10 && w.length !== 11) e.whatsapp = MENSAGENS.whatsapp
  const anos = idade(d.nascimento, hoje)
  if (anos === null) e.nascimento = MENSAGENS.nascimentoFormato
  else if (anos < 18) e.nascimento = MENSAGENS.menor
  return e
}

/** Nome sem espaços sobrando ("  mariana   albuquerque " → "mariana albuquerque"). */
export const limparNome = (nome: string) => nome.trim().replace(/\s+/g, ' ')
