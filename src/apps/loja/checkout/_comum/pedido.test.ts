import { describe, expect, test } from 'vitest'
import { assinaturaPedido, lerMensagemPedido, montarPedido, pagamentoConfere } from './pedido'
import { falhaIncerta, marcarRecusada, novoRascunho, prepararTentativa, type RascunhoPedido } from './rascunho'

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

describe('E11 · forma de pagamento da mensagem do servidor', () => {
  const msg = (pagamento: string) => `${CABECALHO.join('\n')}\n• 1x X — R$ 1,00\n\nSubtotal: R$ 1,00\n\n*Total: R$ 1,00*\n*Pagamento:* ${pagamento}`
  test('E11 · confere com a escolhida, forma por forma', () => {
    expect(pagamentoConfere(msg('Pix'), { forma: 'pix', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(msg('Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 3 })).toBe(true)
    expect(pagamentoConfere(msg('Cartão de crédito'), { forma: 'credito', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(msg('Cartão de débito'), { forma: 'debito', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(msg('Carteira digital'), { forma: 'carteira', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(msg('Dinheiro · troco para R$ 100,00'), { forma: 'dinheiro', parcelas: 1, troco_para: 100 })).toBe(true)
  })

  test('E11 · outra forma ou outro número de parcelas não confere', () => {
    expect(pagamentoConfere(msg('Pix'), { forma: 'dinheiro', parcelas: 1 })).toBe(false)
    expect(pagamentoConfere(msg('Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 2 })).toBe(false)
    expect(pagamentoConfere(msg('Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 1 })).toBe(false)
    expect(pagamentoConfere(msg('Cartão de débito'), { forma: 'credito', parcelas: 1 })).toBe(false)
  })

  test('E11 · sem a linha de pagamento: null (não dá para dizer)', () => {
    expect(pagamentoConfere('*Pedido PNZ-1043*', { forma: 'pix', parcelas: 1 })).toBeNull()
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
  const mudancas: Array<[string, () => string]> = [
    ['quantidade', () => assinar(base(), [{ ...itens[0], quantidade: 2 }])],
    ['outro item', () => assinar(base(), [...itens, { produtoId: 'b', nome: 'B', preco: 5, quantidade: 1 }])],
    ['forma de pagamento', () => assinar({ ...base(), pagamento: { forma: 'debito', parcelas: 1 } })],
    ['troco', () => assinar({ ...base(), pagamento: { forma: 'dinheiro', parcelas: 1, troco_para: 50 } })],
    ['observação', () => assinar(base(), itens, 'tocar a campainha')],
    ['entrega', () => assinar({ ...base(), entrega: { tipo: 'entrega', bairro: 'Centro', rua: 'R', numero: '1', taxa: 5 } })],
  ]

  test('E11 · a assinatura ignora o uuid_local', () => {
    expect(assinar(base())).toBe(assinar({ ...base(), uuidLocal: 'uuid-2' }))
  })

  test('E11 · falha incerta é rede e servidor; o resto é resposta do banco com a transação desfeita', () => {
    expect(falhaIncerta('sem_conexao')).toBe(true)
    expect(falhaIncerta('erro_servidor')).toBe(true)
    expect(falhaIncerta(undefined)).toBe(true) // erro que nem veio do banco
    for (const codigo of ['sem_estoque', 'parcelas_invalidas', 'produto_indisponivel', 'recusado', 'valor_invalido']) expect(falhaIncerta(codigo)).toBe(false)
  })

  test('E11 · primeira tentativa guarda a assinatura (ainda não recusada) e fica com o uuid do rascunho', () => {
    const r = prepararTentativa(base(), assinar(base()))
    expect(r.uuidLocal).toBe('uuid-1')
    expect(r.tentativa).toEqual({ assinatura: assinar(base()), recusada: false })
  })

  test.each(mudancas)('E11 · mudou %s depois de falha incerta (ou de envio sem resposta): o uuid fica', (_nome, nova) => {
    const primeira = prepararTentativa(base(), assinar(base()))
    const segunda = prepararTentativa(primeira, nova())
    expect(segunda.uuidLocal).toBe('uuid-1')
    expect(segunda.tentativa).toEqual({ assinatura: nova(), recusada: false })
  })

  test('E11 · recusada e o mesmo pedido de novo: o mesmo uuid', () => {
    const recusada = marcarRecusada(prepararTentativa(base(), assinar(base())))
    expect(recusada.tentativa?.recusada).toBe(true)
    expect(prepararTentativa(recusada, assinar(recusada)).uuidLocal).toBe('uuid-1')
  })

  test.each(mudancas)('E11 · mudou %s depois de recusa de regra: uuid novo, e a nova tentativa começa não recusada', (_nome, nova) => {
    const recusada = marcarRecusada(prepararTentativa(base(), assinar(base())))
    const segunda = prepararTentativa(recusada, nova())
    expect(segunda.uuidLocal).not.toBe('uuid-1')
    expect(segunda.uuidLocal).toMatch(/^[0-9a-f-]{36}$/)
    expect(segunda.tentativa).toEqual({ assinatura: nova(), recusada: false })
    // se essa também falhar de forma incerta e a pessoa mudar de novo, o segundo uuid fica
    expect(prepararTentativa(segunda, assinar(base(), itens, 'outra mudança')).uuidLocal).toBe(segunda.uuidLocal)
  })

  test('E11 · marcarRecusada sem tentativa anterior não inventa nada', () => {
    expect(marcarRecusada(base()).tentativa).toBeUndefined()
  })
})
