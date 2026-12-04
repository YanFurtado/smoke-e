import { describe, expect, test } from 'vitest'
import { PEDIDOS_EXEMPLO, pedidoExemplo } from '../_comum/exemplos'
import { etapasDoPedido, filtroValido, linkDoWhatsApp, mensagemParaOCliente, pertenceAoFiltro, posicaoDaEtapa, proximaSituacao, quantidadeDeItens, rotuloDoPagamento, telefoneLegivel } from './regras'

const n = (t: string) => t.replace(/\u00a0/g, ' ')
const p = (situacao: Parameters<typeof pedidoExemplo>[0]['situacao'], tipo: 'entrega' | 'retirada' = 'retirada') =>
  pedidoExemplo({ codigo: 'PNZ-1100', cliente: 'Maria da Silva', total: 50, situacao, tipo, criado: '2026-11-25T10:00:00-03:00' })

describe('C03 · próximo passo e etapas do pedido', () => {
  test('retirada: novo → confirmado → separado → pronto → concluído', () => {
    expect(['novo', 'confirmado', 'separado', 'pronto'].map((s) => proximaSituacao(p(s as 'novo')))).toEqual(['confirmado', 'separado', 'pronto', 'concluido'])
  })

  test('entrega: separado vai para "saiu para entrega" e de lá para concluído', () => {
    expect(proximaSituacao(p('separado', 'entrega'))).toBe('a_caminho')
    expect(proximaSituacao(p('a_caminho', 'entrega'))).toBe('concluido')
  })

  test('concluído e cancelado não têm próximo passo', () => {
    expect(proximaSituacao(p('concluido'))).toBeNull()
    expect(proximaSituacao(p('cancelado'))).toBeNull()
  })

  test('cinco etapas; a quarta é Pronto na retirada e Saiu na entrega; cancelado fica fora da linha', () => {
    expect(etapasDoPedido(p('novo')).map((e) => e.rotulo)).toEqual(['Novo', 'Confirmado', 'Separado', 'Pronto', 'Concluído'])
    expect(etapasDoPedido(p('novo', 'entrega')).map((e) => e.rotulo)).toEqual(['Novo', 'Confirmado', 'Separado', 'Saiu', 'Concluído'])
    expect(posicaoDaEtapa(p('separado'))).toBe(2)
    expect(posicaoDaEtapa(p('concluido'))).toBe(4)
    expect(posicaoDaEtapa(p('cancelado'))).toBe(-1)
  })
})

describe('C03 · textos do pedido', () => {
  test('forma de pagamento', () => {
    const base = { parcelas: 1, troco_para: null }
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'pix' })).toBe('Pix')
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'credito', parcelas: 2 })).toBe('Cartão de crédito em 2x sem juros')
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'credito' })).toBe('Cartão de crédito')
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'debito' })).toBe('Cartão de débito')
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'carteira' })).toBe('Carteira digital')
    expect(rotuloDoPagamento({ ...base, forma_pagamento: 'dinheiro' })).toBe('Dinheiro')
    expect(n(rotuloDoPagamento({ ...base, forma_pagamento: 'dinheiro', troco_para: 100 }))).toBe('Dinheiro · troco para R$ 100,00')
  })

  test('telefone legível e link do WhatsApp com 55 e o texto codificado', () => {
    expect(telefoneLegivel('87988124470')).toBe('(87) 98812-4470')
    expect(telefoneLegivel('5587988124470')).toBe('(87) 98812-4470')
    expect(telefoneLegivel('8733221000')).toBe('(87) 3322-1000')
    expect(telefoneLegivel('abc')).toBe('abc')
    expect(linkDoWhatsApp('(87) 98812-4470', 'Olá, tudo bem?')).toBe('https://api.whatsapp.com/send?phone=5587988124470&text=Ol%C3%A1%2C%20tudo%20bem%3F')
    expect(linkDoWhatsApp('5587988124470', 'x')).toContain('phone=5587988124470&')
  })

  test('mensagem por situação: primeiro nome do cliente, quem atende e a loja', () => {
    const m = (s: Parameters<typeof p>[0], t: 'entrega' | 'retirada' = 'retirada') => n(mensagemParaOCliente(p(s, t), 'Carla'))
    expect(m('novo')).toBe('Olá, Maria! Aqui é Carla, da Smoke House PNZ. recebemos seu pedido PNZ-1100. Já vou conferir tudo por aqui.')
    expect(m('confirmado')).toContain('Total de R$ 50,00. Vou te mandar o QR code do Pix agora.')
    expect(m('pronto')).toContain('pronto para retirada na Smoke House PNZ, Petrolina · PE. Traga um documento com foto.')
    expect(m('a_caminho', 'entrega')).toContain('saiu para entrega')
    expect(m('cancelado')).toContain('foi cancelado')
  })

  test('itens somam as quantidades (8 itens no PNZ-1048)', () => {
    expect(quantidadeDeItens(PEDIDOS_EXEMPLO[0])).toBe(8)
  })
})

describe('C03 · filtros', () => {
  test('filtro da URL inválido volta para "em andamento"', () => {
    expect(filtroValido('sem')).toBe('sem')
    expect(filtroValido('qualquer')).toBe('ativos')
    expect(filtroValido(null)).toBe('ativos')
  })

  test('pertencimento: andamento, concluídos, cancelados e todos', () => {
    expect(PEDIDOS_EXEMPLO.filter((x) => pertenceAoFiltro(x, 'ativos'))).toHaveLength(3)
    expect(PEDIDOS_EXEMPLO.filter((x) => pertenceAoFiltro(x, 'concluidos'))).toHaveLength(10)
    expect(PEDIDOS_EXEMPLO.filter((x) => pertenceAoFiltro(x, 'cancelados'))).toHaveLength(1)
    expect(PEDIDOS_EXEMPLO.filter((x) => pertenceAoFiltro(x, 'todos'))).toHaveLength(14)
  })
})
