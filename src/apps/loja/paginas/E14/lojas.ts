// Não promover: dados das lojas, viram RPC do pdv-banco (decisão do orquestrador na junção DS-02).
/*
  Dados públicos das duas lojas, copiados de smokehouse-ecommerce/src/app.js (STORES, conferidos no Google
  Maps em 06/11/2026). Stub: o site público (anon) ainda não lê `public.lojas` (RLS só para authenticated).
  Quando a moldura da loja (eco-vitrine) expuser a loja escolhida, ou o pdv-banco publicar uma leitura
  pública das lojas, esta lista sai daqui. Pendências do cliente: CNPJ, horário e número da PNZ
  (smokehouse-ecommerce/docs/PENDENCIAS.md).
*/

export type Sigla = 'pnz' | 'lem'

export interface LojaPublica {
  sigla: Sigla
  codigo: string
  cidade: string
  nome: string
  endereco: string
  whatsapp: string
  whatsappRotulo: string
  horario: { semana: [number, number]; domingo: [number, number] }
  nota: string
  avaliacoes: number
  prazoEntrega: string
}

export const LOJAS: Record<Sigla, LojaPublica> = {
  pnz: {
    sigla: 'pnz',
    codigo: 'PNZ',
    cidade: 'Petrolina',
    nome: 'Petrolina · PE',
    endereco: 'R. Joaquim Nabuco, 78 · Centro · Petrolina-PE · 56302-140',
    whatsapp: '5587988257595',
    whatsappRotulo: '(87) 98825-7595',
    horario: { semana: [8, 23], domingo: [10, 22] },
    nota: '4,6',
    avaliacoes: 88,
    prazoEntrega: '20 a 60 min',
  },
  lem: {
    sigla: 'lem',
    codigo: 'LEM',
    cidade: 'Luís Eduardo Magalhães',
    nome: 'Luís Eduardo Magalhães · BA',
    endereco:
      "Av. Juscelino Kubitschek, 2063 · Lot. Mimoso D'Oeste I · Luís Eduardo Magalhães-BA · 47850-013 · ao lado da Clínica Minotto",
    whatsapp: '5577999879210',
    whatsappRotulo: '(77) 99987-9210',
    horario: { semana: [8, 24], domingo: [10, 22] },
    nota: '5,0',
    avaliacoes: 58,
    prazoEntrega: 'no mesmo dia',
  },
}

export function lojaDaSigla(sigla: string | undefined): LojaPublica | null {
  const s = (sigla ?? '').toLowerCase()
  return s === 'pnz' || s === 'lem' ? LOJAS[s] : null
}

const hora = (h: number) => (h >= 24 ? '00h' : `${String(h).padStart(2, '0')}h`)

export function horarioTexto(loja: LojaPublica) {
  const { semana, domingo } = loja.horario
  return `Seg a Sáb · ${hora(semana[0])} às ${hora(semana[1])} · Dom · ${hora(domingo[0])} às ${hora(domingo[1])}`
}

/** Link wa.me com a mensagem pronta (o pedido e o atendimento da loja saem pelo WhatsApp). */
export function linkWhatsApp(loja: LojaPublica, mensagem: string) {
  return `https://wa.me/${loja.whatsapp}?text=${encodeURIComponent(mensagem)}`
}
