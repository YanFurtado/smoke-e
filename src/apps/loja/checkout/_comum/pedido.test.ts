import { describe, expect, test } from 'vitest'
import type { PedidoCriado } from '@/lib/rpc'
import { entregaConfere, itensConferem, montarPedidoEnviado, pagamentoConfere, type ContextoPedido } from './pedido'
import { comUuidNovo, falhaIncerta, novoRascunho } from './rascunho'

const MENSAGEM = (entrega: string, pagamento: string, resto: string[] = []) =>
  [
    '*Pedido PNZ-1043* · Smoke House PNZ',
    '',
    '*Cliente:* Mariana Albuquerque',
    '*WhatsApp:* 87988412207',
    '',
    '*Itens*',
    '• 2x Seda Zomo King Size Brown — R$ 10,00',
    '',
    'Subtotal: R$ 10,00',
    '',
    entrega,
    '',
    '*Total: R$ 10,00*',
    `*Pagamento:* ${pagamento}`,
    ...resto,
  ].join('\n')
const ENDERECO = '*Endereço:* Rua Dr. Pacífico da Luz, 214 · Areia Branca'
const RETIRADA = '*Retirada na loja* · Hoje, 18h'

describe('E11 · forma de pagamento da mensagem do servidor', () => {
  test('E11 · confere com a escolhida, forma por forma', () => {
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Pix'), { forma: 'pix', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 3 })).toBe(true)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de crédito'), { forma: 'credito', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de débito'), { forma: 'debito', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Carteira digital'), { forma: 'carteira', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Dinheiro · troco para R$ 100,00'), { forma: 'dinheiro', parcelas: 1, troco_para: 100 })).toBe(true)
  })

  test('E11 · outra forma ou outro número de parcelas não confere', () => {
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Pix'), { forma: 'dinheiro', parcelas: 1 })).toBe(false)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 2 })).toBe(false)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de crédito em 3x sem juros'), { forma: 'credito', parcelas: 1 })).toBe(false)
    expect(pagamentoConfere(MENSAGEM(ENDERECO, 'Cartão de débito'), { forma: 'credito', parcelas: 1 })).toBe(false)
  })

  test('E11 · sem a linha de pagamento: null (não dá para dizer)', () => {
    expect(pagamentoConfere('*Pedido PNZ-1043*', { forma: 'pix', parcelas: 1 })).toBeNull()
  })

  test('E11 · observação do cliente com "*Pagamento:*" depois do total não vale', () => {
    const m = MENSAGEM(ENDERECO, 'Pix', ['*Obs.:* ok', '*Pagamento:* Dinheiro'])
    expect(pagamentoConfere(m, { forma: 'pix', parcelas: 1 })).toBe(true)
    expect(pagamentoConfere(m, { forma: 'dinheiro', parcelas: 1 })).toBe(false)
  })
})

describe('E11 · entrega ou retirada da mensagem do servidor', () => {
  test('E11 · confere com a escolhida', () => {
    expect(entregaConfere(MENSAGEM(ENDERECO, 'Pix'), { tipo: 'entrega', taxa: 7 })).toBe(true)
    expect(entregaConfere(MENSAGEM(RETIRADA, 'Pix'), { tipo: 'retirada', taxa: 0 })).toBe(true)
  })

  test('E11 · entrega no servidor e retirada na tela (ou o contrário) não confere', () => {
    expect(entregaConfere(MENSAGEM(ENDERECO, 'Pix'), { tipo: 'retirada', taxa: 0 })).toBe(false)
    expect(entregaConfere(MENSAGEM(RETIRADA, 'Pix'), { tipo: 'entrega', taxa: 7 })).toBe(false)
  })

  test('E11 · sem as duas linhas: null; observação depois do total não vale', () => {
    expect(entregaConfere('*Pedido PNZ-1043*', { tipo: 'entrega', taxa: 7 })).toBeNull()
    const m = MENSAGEM(RETIRADA, 'Pix', ['*Obs.:* x', '*Endereço:* Rua Falsa'])
    expect(entregaConfere(m, { tipo: 'retirada', taxa: 0 })).toBe(true)
  })
})

describe('E11 · itens do servidor e do carrinho', () => {
  const linha = (produtoId: string, quantidade: number) => ({ produtoId, nome: produtoId, quantidade, precoUnitario: 1, total: quantidade })
  test('E11 · mesmos produtos e quantidades (em qualquer ordem) conferem', () => {
    expect(itensConferem([linha('a', 2), linha('b', 1)], [{ produtoId: 'b', quantidade: 1 }, { produtoId: 'a', quantidade: 2 }])).toBe(true)
  })

  test.each([
    ['quantidade diferente', [linha('a', 3), linha('b', 1)]],
    ['produto a menos', [linha('a', 2)]],
    ['produto a mais', [linha('a', 2), linha('b', 1), linha('c', 1)]],
    ['outro produto', [linha('a', 2), linha('c', 1)]],
  ])('E11 · %s não confere', (_nome, servidor) => {
    expect(itensConferem(servidor, [{ produtoId: 'a', quantidade: 2 }, { produtoId: 'b', quantidade: 1 }])).toBe(false)
  })
})

describe('E11/E12 · pedido que a E12 mostra, montado só com o que o servidor devolveu', () => {
  const criado: PedidoCriado = {
    pedido_id: 'p1',
    codigo: 'PNZ-1043',
    total: 98,
    mensagem_whatsapp: MENSAGEM(ENDERECO, 'Cartão de crédito em 3x sem juros'),
    whatsapp_loja: '+55 (87) 98825-7595',
    criado_em: '2026-12-01T18:20:00+00:00',
    subtotal: 96,
    desconto_promocao: 5,
    desconto_pix: 0,
    taxa_entrega: 7,
    itens: [
      { produto_id: 'zomo', codigo: 1, descricao: 'Seda Zomo King Size Brown', unidade: 'UN', quantidade: 2, preco_unitario: 5, total: 10 },
      { produto_id: 'macarico', codigo: 4, descricao: 'Isqueiro maçarico Smoking', unidade: 'UN', quantidade: 1, preco_unitario: 45, total: 45 },
    ],
  }
  const contexto: ContextoPedido = {
    sigla: 'pnz',
    whatsappLoja: '5587000000000',
    entrega: { tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214', taxa: 7 },
    pagamento: { forma: 'credito', parcelas: 3 },
    cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994' },
    prazoEntrega: '20 a 60 min',
    carrinho: [
      { produtoId: 'zomo', quantidade: 2 },
      { produtoId: 'macarico', quantidade: 1 },
    ],
    totalNaTela: 98,
    chegouAntes: false,
  }

  test('E12 · itens, totais, hora e WhatsApp saem do retorno do servidor; confere com a tela', () => {
    const p = montarPedidoEnviado(criado, contexto)
    expect(p).toMatchObject({
      versao: 2,
      sigla: 'pnz',
      codigo: 'PNZ-1043',
      total: 98,
      whatsappLoja: '5587988257595',
      criadoEm: '2026-12-01T18:20:00+00:00',
      totais: { subtotal: 96, promocao: 5, descontoPix: 0, taxaEntrega: 7 },
      chegouAntes: false,
      conferir: null,
    })
    expect(p.itens).toEqual([
      { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', quantidade: 2, precoUnitario: 5, total: 10 },
      { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', quantidade: 1, precoUnitario: 45, total: 45 },
    ])
    expect(p).not.toHaveProperty('enviadoEm')
  })

  test('E12 · sem WhatsApp no retorno, vale o da loja da moldura', () => {
    expect(montarPedidoEnviado({ ...criado, whatsapp_loja: null }, contexto).whatsappLoja).toBe('5587000000000')
  })

  test('E12 · números que chegam como texto (numeric do banco) viram número', () => {
    const texto = { ...criado, total: '98.00', subtotal: '96.00', desconto_promocao: '5.00', taxa_entrega: '7.00' } as unknown as PedidoCriado
    expect(montarPedidoEnviado(texto, contexto)).toMatchObject({ total: 98, totais: { subtotal: 96, promocao: 5, taxaEntrega: 7 }, conferir: null })
  })

  test('E12 · cada diferença com a tela liga o seu aviso', () => {
    expect(montarPedidoEnviado(criado, { ...contexto, totalNaTela: 93.45 }).conferir).toEqual({
      totalNaTela: 93.45,
      totalDiferente: true,
      itensDiferentes: false,
      pagamentoDiferente: false,
      entregaDiferente: false,
    })
    expect(montarPedidoEnviado(criado, { ...contexto, carrinho: [{ produtoId: 'zomo', quantidade: 3 }, { produtoId: 'macarico', quantidade: 1 }] }).conferir).toMatchObject({ itensDiferentes: true, totalDiferente: false })
    expect(montarPedidoEnviado(criado, { ...contexto, pagamento: { forma: 'pix', parcelas: 1 } }).conferir).toMatchObject({ pagamentoDiferente: true })
    expect(montarPedidoEnviado(criado, { ...contexto, entrega: { tipo: 'retirada', taxa: 0 } }).conferir).toMatchObject({ entregaDiferente: true })
  })

  test('E12 · diferença de menos de meio centavo não conta', () => {
    expect(montarPedidoEnviado(criado, { ...contexto, totalNaTela: 98.004 }).conferir).toBeNull()
  })

  test('E12 · "chegou antes" vai junto', () => {
    expect(montarPedidoEnviado(criado, { ...contexto, chegouAntes: true }).chegouAntes).toBe(true)
  })
})

describe('E11 · falha incerta e uuid novo', () => {
  test('E11 · incerta é rede e servidor; o resto é resposta do banco com a transação desfeita', () => {
    expect(falhaIncerta('sem_conexao')).toBe(true)
    expect(falhaIncerta('erro_servidor')).toBe(true)
    expect(falhaIncerta(undefined)).toBe(true) // erro que nem veio do banco
    for (const codigo of ['sem_estoque', 'parcelas_invalidas', 'troco_insuficiente', 'uuid_local_em_uso', 'produto_indisponivel', 'recusado']) expect(falhaIncerta(codigo)).toBe(false)
  })

  test('E11 · uuid novo troca o uuid, é um uuid v4 e zera o envio incerto', () => {
    const r = { ...novoRascunho('pnz'), uuidLocal: 'uuid-1', envioIncerto: true }
    const novo = comUuidNovo(r)
    expect(novo.uuidLocal).not.toBe('uuid-1')
    expect(novo.uuidLocal).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(novo.envioIncerto).toBe(false)
    expect(novo.cliente).toBe(r.cliente)
  })
})
