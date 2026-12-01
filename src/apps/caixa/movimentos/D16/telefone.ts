// Telefone do WhatsApp do D16: DDD + número (a especificação pede essa validação antes de abrir a conversa).

export const soDigitos = (t: string) => t.replace(/\D/g, '')

/** (87) 99643-1180 ou (87) 3861-1234, enquanto digita. */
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

export type TelefoneWhatsapp = { ok: true; digitos: string } | { ok: false; erro: string }

/** DDD de 11 a 99 e número de 8 dígitos (fixo) ou 9 dígitos começando com 9 (celular). Aceita o 55 na frente. */
export function validarTelefone(texto: string): TelefoneWhatsapp {
  let d = soDigitos(texto)
  if (d.length === 0) return { ok: false, erro: 'Informe o DDD e o número' }
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2)
  if (d.length < 10) return { ok: false, erro: 'Informe o DDD e o número' }
  if (d.length > 11) return { ok: false, erro: 'Telefone com DDD e número' }
  if (Number(d.slice(0, 2)) < 11) return { ok: false, erro: 'DDD inválido' }
  if (d.length === 11 && d[2] !== '9') return { ok: false, erro: 'Celular começa com 9 depois do DDD' }
  return { ok: true, digitos: d }
}

export const linkWhatsapp = (digitos: string, texto: string) => `https://wa.me/55${digitos}?text=${encodeURIComponent(texto)}`
