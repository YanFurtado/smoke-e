// Formatos das telas fiscais do caixa (N02, N03, N04, N05, N07, N08): um lugar só. Horas no fuso da loja.

/** 4.823 */
export function numeroNota(n: number): string {
  return n.toLocaleString('pt-BR')
}

/** Chave de acesso em blocos de 4: "2626 1100 0000 …". */
export function chaveEmBlocos(chave: string): string {
  return chave.replace(/(\d{4})(?=\d)/g, '$1 ')
}

/** CPF 123.456.789-09 ou CNPJ 11.222.333/0001-81. Sem documento: null. */
export function documentoFormatado(doc: string | null | undefined): string | null {
  const d = (doc ?? '').replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return d || null
}

/** "CPF" ou "CNPJ", pelo tamanho do documento (só dígitos ou com pontuação). */
export function rotuloDocumento(doc: string | null | undefined): 'CPF' | 'CNPJ' {
  return (doc ?? '').replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF'
}

export function horaLocal(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function horaComSegundos(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso))
}

export function dataHoraLocal(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .format(new Date(iso))
    .replace(',', '')
}

export const nomeDoAmbiente = (ambiente: number) => (ambiente === 1 ? 'produção' : 'homologação')
