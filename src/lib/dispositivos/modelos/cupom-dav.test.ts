import { describe, expect, it } from 'vitest'
import { comoTexto } from '../documento/diagramar'
import { gerarEscPos } from '../escpos/gerar-escpos'
import { codificarTexto } from '../escpos/codificacao'
import { emHex } from '../escpos/gerar-escpos'
import { montarCupomDav, type DadosCupomDav } from './cupom-dav'
import { dataHora, dinheiro, numero, terminal, valor } from './formatar'

// Mesma venda da bobina do FigCraft (D10).
export const VENDA_EXEMPLO: DadosCupomDav = {
  loja: { fantasia: 'Smoke House Tabacaria', linhas: ['Loja PNZ · Petrolina-PE', 'CNPJ a informar'] },
  numero: 482,
  finalizadaEm: '2026-11-24T20:46:10Z', // 17:46 em Recife
  operador: 'Arthur',
  terminal: 1,
  cliente: { nome: 'Mariana Albuquerque', documento: '123.456.789-09' },
  itens: [
    { numero: 1, codigo: '006264', descricao: 'Seda Zomo King Size Brown', quantidade: 2, unitario: 5, total: 10 },
    { numero: 2, codigo: '004120', descricao: 'Papelito Marrom c/ Piteira + Bandeja', quantidade: 1, unitario: 15, total: 15 },
    { numero: 3, codigo: '002210', descricao: 'Isqueiro Clipper Largo Estampado', quantidade: 1, unitario: 14, total: 14 },
    { numero: 4, codigo: '005514', descricao: 'Essência Zomo Love 66 50 g', quantidade: 2, unitario: 18, total: 36 },
    { numero: 5, codigo: '007702', descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 1, unitario: 25, total: 25 },
  ],
  cancelados: [{ codigo: '004401', descricao: 'Carvão de coco Zomo 1 kg', quantidade: 1, unitario: 32, total: 32 }],
  subtotal: 100,
  desconto: 5,
  total: 95,
  pagamentos: [
    { nome: 'Pix', valor: 45 },
    { nome: 'Dinheiro', valor: 60 },
  ],
  troco: 10,
  observacao: 'embalar para presente',
}

describe('DV-02 · formatação', () => {
  it('valores, dinheiro, número, terminal e data do servidor no fuso das lojas', () => {
    expect(valor(1234.5)).toBe('1.234,50')
    expect(valor('95')).toBe('95,00')
    expect(valor(-32)).toBe('-32,00')
    expect(valor(1234567.891)).toBe('1.234.567,89')
    expect(dinheiro(95)).toBe('R$ 95,00')
    expect(numero(482)).toBe('000482')
    expect(terminal(2)).toBe('Terminal 02')
    expect(dataHora('2026-11-24T20:46:10Z')).toBe('24/11/2026 17:46')
    expect(dataHora('2026-11-24T20:46:10Z', { segundos: true })).toBe('24/11/2026 17:46:10')
    expect(dataHora('2026-11-25T02:59:00Z')).toBe('24/11/2026 23:59') // virada de dia em UTC, ainda dia 24 em Recife
  })
})

describe('DV-02 · cupom DAV (D10)', () => {
  it('sai igual à bobina do FigCraft, em 48 colunas', () => {
    expect(comoTexto(montarCupomDav(VENDA_EXEMPLO)).split('\n')).toEqual([
      '             SMOKE HOUSE TABACARIA',
      '            Loja PNZ · Petrolina-PE',
      '                CNPJ a informar',
      '------------------------------------------------',
      'DAV 000482                      24/11/2026 17:46',
      'Caixa de Arthur                      Terminal 01',
      'Cliente Mariana Albuquerque       123.456.789-09',
      '------------------------------------------------',
      'ITEM DESCRIÇÃO',
      '    CÓD.    QTDE × UNIT.                   TOTAL',
      '001 Seda Zomo King Size Brown',
      '    006264  2 × 5,00                       10,00',
      '002 Papelito Marrom c/ Piteira + Bandeja',
      '    004120  1 × 15,00                      15,00',
      '003 Isqueiro Clipper Largo Estampado',
      '    002210  1 × 14,00                      14,00',
      '004 Essência Zomo Love 66 50 g',
      '    005514  2 × 18,00                      36,00',
      '005 Piteira de vidro Squadafum 6 mm',
      '    007702  1 × 25,00                      25,00',
      '------------------------------------------------',
      'CANCELAMENTOS',
      '    Carvão de coco Zomo 1 kg',
      '    004401  1 × 32,00                     -32,00',
      '------------------------------------------------',
      'Qtde de itens                                  7',
      'Subtotal                                  100,00',
      'Desconto                                   -5,00',
      'TOTAL                                   R$ 95,00',
      '------------------------------------------------',
      'Pix                                        45,00',
      'Dinheiro                                   60,00',
      'Troco                                      10,00',
      '------------------------------------------------',
      'Obs.: embalar para presente',
      '            PARABÉNS POR SUA COMPRA!',
      '[avanco]',
      '[corte]',
    ])
  })

  it('o terminal impresso é o da venda, não o do aparelho', () => {
    const doTerminal2 = montarCupomDav({ ...VENDA_EXEMPLO, terminal: 2 })
    expect(comoTexto(doTerminal2)).toContain('Caixa de Arthur                      Terminal 02')
    expect(comoTexto(doTerminal2)).not.toContain('Terminal 01')
  })

  it('sem cliente, sem cancelamento, sem desconto e sem troco: as linhas não aparecem', () => {
    const t = comoTexto(
      montarCupomDav({ ...VENDA_EXEMPLO, cliente: null, cancelados: [], desconto: 0, troco: 0, observacao: '' }),
    )
    expect(t).not.toMatch(/Cliente|CANCELAMENTOS|Desconto|Troco|Obs\./)
  })

  it('em ESC/POS: TOTAL em negrito e corte parcial no fim', () => {
    const b = emHex(gerarEscPos(montarCupomDav(VENDA_EXEMPLO)))
    const total = emHex(codificarTexto('TOTAL' + ' '.repeat(35) + 'R$ 95,00', 'cp850'))
    expect(b).toContain('1b 45 01 ' + total + ' 0a 1b 45 00')
    expect(b.endsWith('1b 64 02 1d 56 42 03')).toBe(true)
  })

  it('em 42 colunas (impressora mais estreita) também fecha a linha', () => {
    const linhas = comoTexto(montarCupomDav(VENDA_EXEMPLO, { colunas: 42 })).split('\n')
    expect(linhas).toContain('TOTAL                             R$ 95,00')
    expect(linhas.every((l) => l.length <= 42)).toBe(true)
  })
})
