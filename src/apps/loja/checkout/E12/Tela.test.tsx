import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '@/apps/loja/_moldura/armazenamento'
import { gravarPedidoEnviado, type PedidoEnviado } from '../_comum/pedido'
import { CHAVE_CLIENTE_SALVO } from '../_comum/rascunho'
import rota from './rota'
import { dataHoraDoPedido, linkWhatsAppPedido } from './Tela'

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  return { ...real, ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo }
})

const MENSAGEM =
  '*Pedido PNZ-1043* · Smoke House PNZ\n\n*Cliente:* Mariana Albuquerque\n*WhatsApp:* 87988412207\n\n*Itens*\n• 2x Seda Zomo King Size Brown — R$ 10,00\n\n*Total: R$ 98,00*\n*Pagamento:* Cartão de crédito em 3x sem juros'

const TOTAIS = { subtotal: 96, promocao: 5, descontoPix: 0, taxaEntrega: 7 }

const PEDIDO: PedidoEnviado = {
  versao: 2,
  sigla: 'pnz',
  codigo: 'PNZ-1043',
  total: 98,
  mensagemWhatsApp: MENSAGEM,
  whatsappLoja: '5587988257595',
  criadoEm: '2026-12-01T18:20:00+00:00',
  itens: [
    { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', quantidade: 2, precoUnitario: 5, total: 10 },
    { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', quantidade: 1, precoUnitario: 45, total: 45 },
  ],
  totais: TOTAIS,
  chegouAntes: false,
  conferir: null,
  entrega: { tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214', taxa: 7 },
  pagamento: { forma: 'credito', parcelas: 3 },
  cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994' },
  prazoEntrega: '20 a 60 min',
}
const CONFERE = { totalNaTela: 98, totalDiferente: false, itensDiferentes: false, pagamentoDiferente: false, entregaDiferente: false }

function preparar(pedido: PedidoEnviado | null = PEDIDO) {
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
  localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  if (pedido) gravarPedidoEnviado(pedido)
}

async function abrir(codigo = 'PNZ-1043') {
  const r = renderApp(`/loja/pnz/pedido/${codigo}`)
  await screen.findByRole('heading', { level: 1 }, { timeout: 4000 })
  return r
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('E12 · Pedido enviado', () => {
  test('E12 · rota /loja/<sigla>/pedido/<código>, pública', () => {
    expect(rota.caminho).toBe(':sigla/pedido/:codigo')
    expect(rota.permissao).toBeUndefined()
  })

  test('E12 · número do pedido, resumo com total do servidor e forma de pagamento', async () => {
    preparar()
    await abrir()
    expect(screen.getByRole('heading', { level: 1, name: /Pedido registrado!/i })).toBeInTheDocument()
    expect(screen.getByText('PNZ-1043')).toBeInTheDocument()
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText('2× Seda Zomo King Size Brown')).toBeInTheDocument()
    expect(within(resumo).getByText('Promoção 3 por 2')).toBeInTheDocument()
    expect(within(resumo).getByText('Entrega · Areia Branca')).toBeInTheDocument()
    expect(within(resumo).getByText('R$ 98,00')).toBeInTheDocument()
    expect(within(resumo).getByText(/Cartão de crédito em 3x de R\$\s32,67 sem juros/)).toBeInTheDocument()
  })

  test('E12 · "Enviar pelo WhatsApp" abre o wa.me da loja com a mensagem do servidor', async () => {
    preparar()
    await abrir()
    const links = screen.getAllByRole('link', { name: 'Enviar pelo WhatsApp' })
    const url = new URL(links[0].getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://wa.me/5587988257595')
    expect(url.searchParams.get('text')).toBe(MENSAGEM)
    expect(links[0]).toHaveAttribute('target', '_blank')
  })

  test('E12 · prévia da mensagem com o negrito do WhatsApp', async () => {
    preparar()
    await abrir()
    const previa = screen.getByRole('complementary', { name: 'Mensagem que vai para a loja' })
    expect(within(previa).getByText('Pedido PNZ-1043').tagName).toBe('B')
    expect(within(previa).getByText(/Seda Zomo King Size Brown — R\$ 10,00/)).toBeInTheDocument()
  })

  test('E12 · próximos passos pela forma e pela entrega', async () => {
    preparar()
    await abrir()
    expect(screen.getByText('Link seguro do cartão no WhatsApp ou maquininha na entrega')).toBeInTheDocument()
    expect(screen.getByText('Entrega em 20 a 60 min')).toBeInTheDocument()
  })

  test('E12 · retirada com Pix: passos de retirada e chave Pix pelo WhatsApp', async () => {
    preparar({ ...PEDIDO, entrega: { tipo: 'retirada', horario: 'Hoje, 18h', taxa: 0 }, pagamento: { forma: 'pix', parcelas: 1 }, totais: { ...TOTAIS, taxaEntrega: 0, descontoPix: 4.55 } })
    await abrir()
    expect(screen.getByText('A loja manda a chave Pix pelo WhatsApp')).toBeInTheDocument()
    expect(screen.getByText('Retirada · Hoje, 18h', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('Desconto Pix')).toBeInTheDocument()
  })

  test('E12 · "Copiar pedido" copia a mensagem e avisa', async () => {
    const escrever = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true })
    preparar()
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar pedido' }))
    await waitFor(() => expect(escrever).toHaveBeenCalledWith(MENSAGEM))
    expect(await screen.findByText('Pedido copiado. Cole no WhatsApp da loja.')).toBeInTheDocument()
  })

  test('E12 · só guarda os dados para a próxima compra com a caixa marcada; desmarcar apaga', async () => {
    preparar()
    await abrir()
    const caixa = screen.getByRole('checkbox', { name: /Lembrar meu nome, WhatsApp e data de nascimento/ })
    expect(caixa).not.toBeChecked()
    expect(localStorage.getItem(CHAVE_CLIENTE_SALVO)).toBeNull()
    fireEvent.click(caixa)
    expect(JSON.parse(localStorage.getItem(CHAVE_CLIENTE_SALVO)!)).toEqual({ nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994' })
    fireEvent.click(caixa)
    expect(localStorage.getItem(CHAVE_CLIENTE_SALVO)).toBeNull()
  })

  test('E12 · cliente já guardado aparece marcado', async () => {
    localStorage.setItem(CHAVE_CLIENTE_SALVO, JSON.stringify(PEDIDO.cliente))
    preparar()
    await abrir()
    expect(screen.getByRole('checkbox', { name: /Lembrar meu nome/ })).toBeChecked()
  })

  test('E12 · pedido que não está neste aparelho: número e WhatsApp da loja', async () => {
    preparar(null)
    await abrir('PNZ-2000')
    expect(screen.getByRole('heading', { level: 1, name: /Pedido PNZ-2000/i })).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Falar com a loja' })
    expect(new URL(link.getAttribute('href')!).searchParams.get('text')).toBe('Olá, Smoke House PNZ! Quero saber do meu pedido PNZ-2000.')
    expect(screen.getByRole('link', { name: 'Voltar para a loja' })).toHaveAttribute('href', '/loja/pnz')
  })

  test('E12 · dinheiro na retirada: passo mostra o troco e o resumo a retirada grátis', async () => {
    preparar({
      ...PEDIDO,
      entrega: { tipo: 'retirada', horario: 'O quanto antes (até 20 min)', taxa: 0 },
      pagamento: { forma: 'dinheiro', parcelas: 1, troco_para: 100 },
      totais: { ...TOTAIS, taxaEntrega: 0 },
      total: 91,
    })
    await abrir()
    expect(screen.getByText('Em dinheiro na retirada, com troco para R$ 100,00')).toBeInTheDocument()
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText('Grátis')).toBeInTheDocument()
    expect(within(resumo).getByText('Dinheiro · troco para R$ 100,00')).toBeInTheDocument()
    expect(within(resumo).getByText('R$ 91,00')).toBeInTheDocument()
  })

  test('E12 · pedido de outra loja no mesmo aparelho não aparece: só número e WhatsApp da loja da URL', async () => {
    preparar()
    localStorage.setItem(CHAVES.sigla, JSON.stringify('lem'))
    renderApp('/loja/lem/pedido/PNZ-1043')
    await screen.findByRole('heading', { level: 1, name: /Pedido PNZ-1043/i }, { timeout: 4000 })
    expect(screen.queryByRole('region', { name: 'Resumo do pedido' })).not.toBeInTheDocument()
    expect(screen.queryByText('Mariana Albuquerque')).not.toBeInTheDocument()
  })

  test('E12 · cada linha mostra o total que o servidor gravou, sem refazer a conta com preço velho', async () => {
    preparar({ ...PEDIDO, itens: [{ produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', quantidade: 2, precoUnitario: 55, total: 110 }], totais: { subtotal: 110, promocao: 0, descontoPix: 0, taxaEntrega: 7 }, total: 117 })
    await abrir()
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText('2× Isqueiro maçarico Smoking')).toBeInTheDocument()
    expect(within(resumo).getByText('R$ 110,00')).toBeInTheDocument()
    expect(within(resumo).getByText('R$ 117,00')).toBeInTheDocument()
  })

  test('E12 · mostra a hora do servidor (criado_em) na hora da loja', async () => {
    preparar()
    await abrir()
    const hora = screen.getByText('01/12/2026 às 15:20')
    expect(hora.tagName).toBe('TIME')
    expect(hora).toHaveAttribute('datetime', '2026-12-01T18:20:00+00:00')
  })

  test('E12 · hora: UTC-3 sem horário de verão, meia-noite e data inválida', () => {
    expect(dataHoraDoPedido('2026-12-01T18:20:00+00:00')).toBe('01/12/2026 às 15:20')
    expect(dataHoraDoPedido('2026-12-02T02:05:00Z')).toBe('01/12/2026 às 23:05')
    expect(dataHoraDoPedido('2026-12-01T03:00:00Z')).toBe('01/12/2026 às 00:00')
    expect(dataHoraDoPedido('ontem')).toBeNull()
  })

  test('E12 · pedido que confere com a tela: sem aviso e sem "já tinha chegado"', async () => {
    preparar()
    await abrir()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Seu pedido anterior já tinha chegado/)).not.toBeInTheDocument()
  })

  test('E12 · pedido que já tinha chegado: avisa "Seu pedido anterior já tinha chegado"', async () => {
    preparar({ ...PEDIDO, chegouAntes: true })
    await abrir()
    expect(screen.getByText('Seu pedido anterior já tinha chegado.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('E12 · total do servidor diferente do da tela: avisa os dois valores antes de enviar', async () => {
    preparar({ ...PEDIDO, total: 108, conferir: { ...CONFERE, totalDiferente: true } })
    await abrir()
    const aviso = screen.getByRole('alert')
    expect(aviso).toHaveTextContent('Confira antes de enviar')
    expect(aviso).toHaveTextContent(/O total deste pedido é R\$\s108,00, e a tela de pagamento mostrava R\$\s98,00\./)
    expect(aviso).not.toHaveTextContent(/forma de pagamento do pedido registrado/)
  })

  test('E12 · itens do servidor diferentes do carrinho: avisa', async () => {
    preparar({ ...PEDIDO, conferir: { ...CONFERE, itensDiferentes: true } })
    await abrir()
    expect(screen.getByRole('alert')).toHaveTextContent('Os itens do pedido registrado não são os do seu carrinho.')
  })

  test('E12 · forma de pagamento do servidor diferente da escolhida: avisa e não repete a forma da tela', async () => {
    preparar({ ...PEDIDO, conferir: { ...CONFERE, pagamentoDiferente: true } })
    await abrir()
    expect(screen.getByRole('alert')).toHaveTextContent(/forma de pagamento do pedido registrado não é a que você escolheu agora/)
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).queryByText(/Cartão de crédito em 3x/)).not.toBeInTheDocument()
    expect(screen.getByText('Pela forma de pagamento escrita na mensagem do pedido')).toBeInTheDocument()
    expect(screen.queryByText(/Link seguro do cartão/)).not.toBeInTheDocument()
  })

  test('E12 · entrega ou retirada do servidor diferente da escolhida: avisa e usa texto neutro no resumo e nos passos', async () => {
    preparar({ ...PEDIDO, conferir: { ...CONFERE, entregaDiferente: true } })
    await abrir()
    expect(screen.getByRole('alert')).toHaveTextContent('A entrega ou retirada do pedido registrado não é a que você escolheu agora.')
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText('Entrega ou retirada')).toBeInTheDocument()
    expect(within(resumo).queryByText(/Areia Branca/)).not.toBeInTheDocument()
    expect(within(resumo).getByText('R$ 7,00')).toBeInTheDocument() // a taxa é a que o servidor gravou
    expect(screen.queryByText('Entrega em 20 a 60 min')).not.toBeInTheDocument()
    expect(screen.getByText('Como está na mensagem do pedido. Tenha um documento com foto de maior de 18 anos')).toBeInTheDocument()
  })

  test('E12 · a taxa vem do servidor: retirada sem taxa é "Grátis", entrega com taxa mostra o valor', async () => {
    preparar({ ...PEDIDO, entrega: { tipo: 'retirada', horario: 'Hoje, 18h', taxa: 0 }, totais: { ...TOTAIS, taxaEntrega: 0 }, total: 91 })
    await abrir()
    const resumo = screen.getByRole('region', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText('Retirada · Hoje, 18h')).toBeInTheDocument()
    expect(within(resumo).getByText('Grátis')).toBeInTheDocument()
  })

  test('E12 · Esc volta para a loja', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
  })

  test('E12 · link do WhatsApp só com dígitos do número da loja', () => {
    expect(linkWhatsAppPedido('+55 (87) 98825-7595', 'oi')).toBe('https://wa.me/5587988257595?text=oi')
  })
})
