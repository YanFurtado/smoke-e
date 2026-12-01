// Dados de exemplo da H16 (os do desenho no FigCraft: recibo 0143 de Rafael Coelho Nunes, que substitui o 0142 desfeito),
// só para os testes e a vitrine. Hoje = 24/11/2026. Multa e juros do desenho: 8,76 (2,20 + 1,36 + 4,00 + 1,20).
import type { Recibo } from '@/lib/rpc'
import { CLIENTE_ID, RECIBOS_EXEMPLO } from '../H14/exemplo'
import { FORMAS_EXEMPLO } from '../H15/exemplo'
import type { ReciboLinha } from '../H14/regras'

export { CLIENTE_ID, FORMAS_EXEMPLO }

const LOJA = { nome_fantasia: 'Smoke House Tabacaria', cnpj: null, cidade: 'Petrolina', uf: 'PE' }
const CLIENTE = { id: CLIENTE_ID, nome: 'Rafael Coelho Nunes', documento: '98765432100', telefone: '87991027754' }

const COMPRA_4517 = {
  venda_id: 'v-4517', tipo: 'dav', numero: 4517, data: '2026-08-03T10:12:00-03:00', total: 330,
  produtos: [
    { descricao: 'ISQ ZIPPO CLASSIC CHROME', quantidade: 1, total: 289 },
    { descricao: 'ESS ZOMO LOVE 66 50G', quantidade: 2, total: 36 },
    { descricao: 'SEDA ZOMO KS BROWN', quantidade: 1, total: 5 },
  ],
}
const COMPRA_4702 = {
  venda_id: 'v-4702', tipo: 'dav', numero: 4702, data: '2026-09-06T16:40:00-03:00', total: 600,
  produtos: [
    { descricao: 'CX C/50 SEDA ZOMO KS', quantidade: 3, total: 360 },
    { descricao: 'DICHAVADOR METAL 50MM', quantidade: 2, total: 90 },
    { descricao: 'PITEIRA VIDRO SQUADAFUM', quantidade: 6, total: 150 },
  ],
}

/** O recibo 0143 do desenho: R$ 300,00 em PIX (200) e dinheiro (100); a 3/3 do DAV 4517 quita, a 2/3 do DAV 4702 fica com R$ 18,76. */
export const RECIBO_0143: Recibo = {
  id: 'r143', numero: 143, data: '2026-11-24T14:32:00-03:00', operador: 'Lucas', cliente: CLIENTE,
  parcelas: [
    {
      titulo_id: 't-4517-3', parcela: 3, total_parcelas: 3, vencimento: '2026-10-18', compra: COMPRA_4517,
      multa: 2.2, juros: 1.36, principal: 110, desconto: 0, multa_dispensada: 0, juros_dispensado: 0, principal_depois: 0, falta_da_compra: 0,
    },
    {
      titulo_id: 't-4702-2', parcela: 2, total_parcelas: 3, vencimento: '2026-11-06', compra: COMPRA_4702,
      multa: 4, juros: 1.2, principal: 181.24, desconto: 0, multa_dispensada: 0, juros_dispensado: 0, principal_depois: 18.76, falta_da_compra: 218.76,
    },
  ],
  formas: [
    { forma: 'PIX', valor: 200 },
    { forma: 'Dinheiro', valor: 100 },
  ],
  valor_pago: 300, desconto: 0, dispensou_multa_juros: false, saldo_devedor: 403.56, desfeito: false,
  substitui_numero: 142, substituido_por_numero: null, loja: LOJA,
}

/** O recibo 0142, desfeito às 14:28 por Lucas ("Forma errada"), substituído pelo 0143. Lançado só em dinheiro. */
export const RECIBO_0142: Recibo = {
  ...RECIBO_0143, id: 'r142', numero: 142, data: '2026-11-24T14:05:00-03:00',
  formas: [{ forma: 'Dinheiro', valor: 300 }],
  desfeito: true, motivo_desfazer: 'Forma errada', desfeito_por: 'Lucas', substitui_numero: null, substituido_por_numero: 143,
}
Object.assign(RECIBO_0142, { desfeito_em: '2026-11-24T14:28:00-03:00' })

/** recibos_cliente: as linhas do H14 (143 e 142 do desenho, e os antigos). */
export const LINHAS_RECIBOS: ReciboLinha[] = RECIBOS_EXEMPLO

/** Um recibo comum (sem substituição) que ainda pode ser desfeito: o 0143 sem o "substitui". */
export const RECIBO_SIMPLES: Recibo = { ...RECIBO_0143, substitui_numero: null }

export const recibosPorId: Record<string, Recibo> = { r143: RECIBO_0143, r142: RECIBO_0142 }
