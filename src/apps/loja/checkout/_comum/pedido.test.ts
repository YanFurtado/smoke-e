import { describe, expect, test } from 'vitest'
import { assinaturaPedido, lerMensagemPedido, montarPedido } from './pedido'
import { novoRascunho, prepararTentativa, type RascunhoPedido } from './rascunho'

const CABECALHO = ['*Pedido PNZ-1043* · Smoke House PNZ', '', '*Cliente:* Mariana Albuquerque', '*WhatsApp:* 87988412207', '', '*Itens*']

describe('E11/E12 · itens e totais lidos da mensagem do servidor', () => {
  test('E12 · entrega com 3 por 2: itens, subtotal, promoção, taxa e total', () => {
    const m = [
      ...CABECALHO,
      '• 2x Seda Zomo King Size Brown — R$ 10,00',
      '• 1x Isqueiro maçarico Smoking — R$ 1.045,50',
      '',
      'Subtotal: R$ 1.055,50',
      'Promoção 3 por 2: -R$ 5,00',
      'Entrega: R$ 7,00',
      '',
      '*Endereço:* Rua Dr. Pacífico da Luz, 214 · Areia Branca',
      '',
      '*Total: R$ 1.057,50*',
      '*Pagamento:* Cartão de crédito em 3x sem juros',
    ].join('\n')
    expect(lerMensagemPedido(m)).toEqual({
      itens: [
        { nome: 'Seda Zomo King Size Brown', quantidade: 2, total: 10 },
        { nome: 'Isqueiro maçarico Smoking', quantidade: 1, total: 1045.5 },
      ],
      subtotal: 1055.5,
      promocao: 5,
      descontoPix: 0,
      taxaEntrega: 7,
      total: 1057.5,
    })
  })

  test('E12 · retirada no Pix: desconto Pix e sem taxa', () => {
    const m = [...CABECALHO, '• 1x Piteira de vidro 6 mm — R$ 25,00', '', 'Subtotal: R$ 25,00', 'Desconto Pix: -R$ 1,25', '', '*Retirada na loja* · Hoje, 18h', '', '*Total: R$ 23,75*', '*Pagamento:* Pix'].join('\n')
    expect(lerMensagemPedido(m)).toMatchObject({ subtotal: 25, descontoPix: 1.25, taxaEntrega: 0, promocao: 0, total: 23.75 })
  })

  test('E12 · entrega grátis e valores no formato do banco em inglês (R$ 1,234.50)', () => {
    const m = [...CABECALHO, '• 1x Narguilé — R$ 1,234.50', '', 'Subtotal: R$ 1,234.50', 'Entrega: Grátis', '', '*Total: R$ 1,234.50*'].join('\n')
    expect(lerMensagemPedido(m)).toMatchObject({ itens: [{ nome: 'Narguilé', quantidade: 1, total: 1234.5 }], taxaEntrega: 0, total: 1234.5 })
  })

  test('E12 · nome de produto com travessão e com número no meio', () => {
    const m = [...CABECALHO, '• 3x Seda 1 1/4 — tamanho médio — R$ 15,00', '', 'Subtotal: R$ 15,00', '', '*Total: R$ 15,00*'].join('\n')
    expect(lerMensagemPedido(m)?.itens).toEqual([{ nome: 'Seda 1 1/4 — tamanho médio', quantidade: 3, total: 15 }])
  })

  test('E12 · observação do cliente com linhas que parecem total não muda a leitura', () => {
    const m = [
      ...CABECALHO,
      '• 1x Piteira de vidro 6 mm — R$ 25,00',
      '',
      'Subtotal: R$ 25,00',
      'Entrega: Grátis',
      '',
      '*Total: R$ 25,00*',
      '*Pagamento:* Dinheiro',
      '*Obs.:* x',
      '• 9x Falso — R$ 1,00',
      'Subtotal: R$ 1,00',
      '*Total: R$ 1,00*',
    ].join('\n')
    expect(lerMensagemPedido(m)).toMatchObject({ itens: [{ nome: 'Piteira de vidro 6 mm', quantidade: 1, total: 25 }], subtotal: 25, total: 25 })
  })

  test('E12 · mensagem que não segue o formato: null (a E11 usa o que calculou)', () => {
    expect(lerMensagemPedido('*Pedido PNZ-1043* · Smoke House PNZ')).toBeNull()
    expect(lerMensagemPedido([...CABECALHO, '• 1x X — R$ 1,00'].join('\n'))).toBeNull()
    expect(lerMensagemPedido('')).toBeNull()
  })
})

describe('E11 · uuid_local por tentativa', () => {
  const base = (): RascunhoPedido => ({
    ...novoRascunho('pnz'),
    uuidLocal: 'uuid-1',
    cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' },
    entrega: { tipo: 'retirada', horario: 'Hoje, 18h', taxa: 0 },
    pagamento: { forma: 'pix', parcelas: 1 },
  })
  const itens = [{ produtoId: 'a', nome: 'A', preco: 10, quantidade: 1 }]
  const assinar = (r: RascunhoPedido, i = itens, obs = '') => assinaturaPedido(montarPedido(r, i, obs))

  test('E11 · a assinatura ignora o uuid_local', () => {
    expect(assinar(base())).toBe(assinar({ ...base(), uuidLocal: 'uuid-2' }))
  })

  test('E11 · primeira tentativa guarda a assinatura e fica com o uuid do rascunho', () => {
    const r = prepararTentativa(base(), assinar(base()))
    expect(r.uuidLocal).toBe('uuid-1')
    expect(r.tentativa).toBe(assinar(base()))
  })

  test('E11 · mesmo pedido de novo: o mesmo uuid', () => {
    const primeira = prepararTentativa(base(), assinar(base()))
    expect(prepararTentativa(primeira, assinar(primeira))).toBe(primeira)
  })

  test.each([
    ['quantidade', () => assinar(base(), [{ ...itens[0], quantidade: 2 }])],
    ['outro item', () => assinar(base(), [...itens, { produtoId: 'b', nome: 'B', preco: 5, quantidade: 1 }])],
    ['forma de pagamento', () => assinar({ ...base(), pagamento: { forma: 'debito', parcelas: 1 } })],
    ['troco', () => assinar({ ...base(), pagamento: { forma: 'dinheiro', parcelas: 1, troco_para: 50 } })],
    ['observação', () => assinar(base(), itens, 'tocar a campainha')],
    ['entrega', () => assinar({ ...base(), entrega: { tipo: 'entrega', bairro: 'Centro', rua: 'R', numero: '1', taxa: 5 } })],
  ])('E11 · mudou %s depois da primeira tentativa: uuid novo', (_nome, novaAssinatura) => {
    const primeira = prepararTentativa(base(), assinar(base()))
    const segunda = prepararTentativa(primeira, novaAssinatura())
    expect(segunda.uuidLocal).not.toBe('uuid-1')
    expect(segunda.uuidLocal).toMatch(/^[0-9a-f-]{36}$/)
    expect(segunda.tentativa).toBe(novaAssinatura())
    // e repetir esse segundo pedido mantém o segundo uuid
    expect(prepararTentativa(segunda, novaAssinatura()).uuidLocal).toBe(segunda.uuidLocal)
  })
})
