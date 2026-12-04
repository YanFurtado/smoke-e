import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderTela } from '@testes/unit/utilitarios/render'
import { ErroRpc, type PedidoSite } from '@/lib/rpc'
import { caminhoColaborador } from '../_comum/caminhos'
import { limparCache } from '../_comum/dados'
import { comissoesExemplo, inicioExemplo, ESTOQUE_EXEMPLO, PEDIDO_SEM_DONO, PEDIDOS_EXEMPLO, pedidoExemplo, TOKEN_EXEMPLO } from '../_comum/exemplos'
import { zerarRelogio } from '../_comum/formato'
import { gravarSessao } from '../_comum/sessao'
import rota from './rota'

const rpc = vi.hoisted(() => ({
  colaboradorInicio: vi.fn(),
  colaboradorPedidos: vi.fn(),
  colaboradorEstoque: vi.fn(),
  colaboradorComissoes: vi.fn(),
  colaboradorAvancarPedido: vi.fn(),
  colaboradorAssumirPedido: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...rpc }))

let meus: PedidoSite[] = PEDIDOS_EXEMPLO
let semDono: PedidoSite[] = []

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  limparCache()
  zerarRelogio()
  Object.values(rpc).forEach((f) => f.mockReset())
  meus = PEDIDOS_EXEMPLO
  semDono = []
  gravarSessao({ token: TOKEN_EXEMPLO, expiraEm: new Date(Date.now() + 12 * 3600_000).toISOString(), id: 'c1', nome: 'Carla', slug: 'carla', sigla: 'pnz' })
  rpc.colaboradorInicio.mockImplementation(async () => inicioExemplo({ pedidos_sem_dono: semDono.length }))
  rpc.colaboradorPedidos.mockImplementation(async ({ p_filtro }: { p_filtro: string }) => (p_filtro === 'sem_dono' ? semDono : meus))
  rpc.colaboradorEstoque.mockResolvedValue(ESTOQUE_EXEMPLO)
  rpc.colaboradorComissoes.mockResolvedValue(comissoesExemplo())
  rpc.colaboradorAvancarPedido.mockResolvedValue(undefined)
  rpc.colaboradorAssumirPedido.mockResolvedValue(undefined)
})

async function abrir(url: string = caminhoColaborador.pedidos, espera = 'PNZ-1048') {
  const r = renderTela(rota, { url })
  await screen.findByRole('heading', { level: 1 })
  await screen.findByText(espera)
  return r
}

const cartao = (codigo: string) => document.querySelector(`[data-pedido="${codigo}"]`) as HTMLElement
const abrirCartao = (codigo: string) => fireEvent.click(within(cartao(codigo)).getAllByRole('button')[0])
const chip = (rotulo: RegExp) => screen.getByRole('button', { name: rotulo })
const normal = (t: string | null) => (t ?? '').replace(/ /g, ' ')

describe('C03 · Pedidos', () => {
  test('C03 · rota /loja/colaborador/pedidos com a guarda de sessão', () => {
    expect(rota.codigo).toBe('C03')
    expect(rota.caminho).toBe('colaborador/pedidos')
  })

  test('C03 · sem sessão volta para a C01', async () => {
    localStorage.clear()
    const r = renderTela(rota)
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.entrar))
  })

  test('C03 · começa em "Em andamento" com 3 pedidos e as contagens de cada filtro', async () => {
    await abrir()
    expect(chip(/Em andamento/)).toHaveAttribute('aria-pressed', 'true')
    expect(chip(/Em andamento/)).toHaveTextContent('3')
    expect(chip(/Sem atendente/)).toHaveTextContent('0')
    expect(chip(/Concluídos/)).toHaveTextContent('10')
    expect(chip(/Cancelados/)).toHaveTextContent('1')
    expect(chip(/Todos/)).toHaveTextContent('14')
    expect(['PNZ-1048', 'PNZ-1047', 'PNZ-1039'].every((c) => !!cartao(c))).toBe(true)
    expect(cartao('PNZ-1044')).toBeNull()
  })

  test('C03 · linha do pedido: cliente, quando (hora do servidor), itens, tipo, situação e total', async () => {
    await abrir()
    const c = cartao('PNZ-1048')
    expect(normal(c.textContent)).toContain('PNZ-1048')
    expect(normal(c.textContent)).toContain('Site')
    expect(normal(c.textContent)).toContain('Mariana Alves · hoje, 16:24 · 8 itens · Retirada')
    expect(normal(c.textContent)).toContain('Novo')
    expect(normal(c.textContent)).toContain('R$ 212,00')
    expect(normal(cartao('PNZ-1039').textContent)).toContain('Link')
    expect(normal(cartao('PNZ-1039').textContent)).toContain('23/11, 09:56')
  })

  test('C03 · abrir o pedido mostra itens, total do servidor, cliente, pagamento e a comissão prevista', async () => {
    await abrir()
    abrirCartao('PNZ-1048')
    const c = cartao('PNZ-1048')
    expect(within(c).getByText('1× Dichavador de metal 4 partes 55 mm')).toBeInTheDocument()
    expect(within(c).getByText('4× Seda Raw KS Slim Organic Hemp')).toBeInTheDocument()
    expect(normal(within(c).getByText('Total').parentElement!.textContent)).toBe('TotalR$ 212,00')
    expect(normal(c.textContent)).toContain('(87) 98812-4470')
    expect(normal(c.textContent)).toContain('Cartão de crédito em 2x sem juros')
    expect(normal(c.textContent)).toContain('R$ 10,60 · prevista')
    expect(within(c).getByRole('button', { name: /^PNZ-1048/ })).toHaveAttribute('aria-expanded', 'true')
    expect(within(c).getByText('Etapa 1 de 5 · Novo')).toBeInTheDocument()
    expect(within(c).getByText('Próxima: Confirmado')).toBeInTheDocument()
  })

  test('C03 · pedido de entrega mostra o endereço, a taxa e a etapa "Saiu"', async () => {
    await abrir()
    abrirCartao('PNZ-1047')
    const c = cartao('PNZ-1047')
    expect(normal(c.textContent)).toContain('Rua Dr. Pacífico da Luz, 214')
    expect(normal(c.textContent)).toContain('Areia Branca')
    expect(within(c).getByText('Entrega').nextElementSibling).toHaveTextContent('R$ 7,00')
    expect(within(c).getAllByText('Saiu').length).toBeGreaterThan(0)
  })

  test('C03 · próximo passo: "Confirmar pedido" chama colaborador_avancar_pedido e atualiza a lista', async () => {
    await abrir()
    abrirCartao('PNZ-1048')
    fireEvent.click(within(cartao('PNZ-1048')).getByRole('button', { name: 'Confirmar pedido' }))
    await waitFor(() => expect(rpc.colaboradorAvancarPedido).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO, p_pedido_id: PEDIDOS_EXEMPLO[0].id, p_situacao: 'confirmado' }))
    expect(await screen.findByText('PNZ-1048: Confirmado')).toBeInTheDocument()
    // depois do passo, a tela busca de novo
    await waitFor(() => expect(rpc.colaboradorPedidos.mock.calls.length).toBeGreaterThan(2))
  })

  test('C03 · concluir pede confirmação no botão antes de chamar o banco (baixa o estoque, não desfaz)', async () => {
    meus = [pedidoExemplo({ codigo: 'PNZ-1050', cliente: 'Bruno Lima', total: 30, situacao: 'pronto', criado: '2026-11-25T12:00:00-03:00' })]
    await abrir().catch(() => undefined)
    await screen.findByText('PNZ-1050')
    abrirCartao('PNZ-1050')
    const c = cartao('PNZ-1050')
    fireEvent.click(within(c).getByRole('button', { name: 'Concluir pedido' }))
    expect(rpc.colaboradorAvancarPedido).not.toHaveBeenCalled()
    expect(within(c).getByRole('status')).toHaveTextContent('baixa o estoque da Frente')
    fireEvent.click(within(c).getByRole('button', { name: 'Confirmar: concluir pedido' }))
    await waitFor(() => expect(rpc.colaboradorAvancarPedido).toHaveBeenCalledWith(expect.objectContaining({ p_situacao: 'concluido' })))
  })

  test('C03 · cancelar também confirma; o aviso diz que a reserva foi solta', async () => {
    await abrir()
    abrirCartao('PNZ-1047')
    const c = cartao('PNZ-1047')
    fireEvent.click(within(c).getByRole('button', { name: 'Cancelar' }))
    expect(rpc.colaboradorAvancarPedido).not.toHaveBeenCalled()
    fireEvent.click(within(c).getByRole('button', { name: 'Confirmar cancelamento' }))
    await waitFor(() => expect(rpc.colaboradorAvancarPedido).toHaveBeenCalledWith(expect.objectContaining({ p_situacao: 'cancelado', p_pedido_id: PEDIDOS_EXEMPLO[1].id })))
    expect(await screen.findByText('PNZ-1047 cancelado. A reserva do estoque foi solta.')).toBeInTheDocument()
  })

  test('C03 · recusa do banco aparece no cartão, com o texto dele', async () => {
    rpc.colaboradorAvancarPedido.mockRejectedValue(new ErroRpc('situacao_invalida', 'O pedido já passou dessa etapa'))
    await abrir()
    abrirCartao('PNZ-1048')
    fireEvent.click(within(cartao('PNZ-1048')).getByRole('button', { name: 'Confirmar pedido' }))
    expect(await within(cartao('PNZ-1048')).findByRole('alert')).toHaveTextContent('O pedido já passou dessa etapa')
  })

  test('C03 · WhatsApp: abre a conversa com o cliente e a mensagem da situação', async () => {
    await abrir()
    abrirCartao('PNZ-1048')
    const a = within(cartao('PNZ-1048')).getAllByRole('link', { name: /WhatsApp/ })[0]
    expect(a).toHaveAttribute('target', '_blank')
    expect(a.getAttribute('rel')).toContain('noopener')
    const href = a.getAttribute('href') ?? ''
    expect(href).toContain('https://api.whatsapp.com/send?phone=5587988124470&text=')
    expect(decodeURIComponent(href)).toContain('Olá, Mariana! Aqui é Carla, da Smoke House PNZ. recebemos seu pedido PNZ-1048')
  })

  test('C03 · filtro Concluídos e Cancelados: sem botão de passo, só o WhatsApp', async () => {
    await abrir()
    fireEvent.click(chip(/Concluídos/))
    expect(cartao('PNZ-1044')).not.toBeNull()
    expect(cartao('PNZ-1048')).toBeNull()
    abrirCartao('PNZ-1044')
    const c = cartao('PNZ-1044')
    expect(within(c).queryByRole('button', { name: /Confirmar|Concluir|Cancelar/ })).not.toBeInTheDocument()
    expect(within(c).getByText('Etapa 5 de 5 · Concluído')).toBeInTheDocument()
    fireEvent.click(chip(/Cancelados/))
    expect(cartao('PNZ-1045')).not.toBeNull()
    abrirCartao('PNZ-1045')
    expect(normal(cartao('PNZ-1045').textContent)).toContain('Sua comissão—')
  })

  test('C03 · sem atendente: lista os da loja e "Assumir este pedido" chama o banco e leva para Em andamento', async () => {
    semDono = [PEDIDO_SEM_DONO]
    await abrir()
    expect(chip(/Sem atendente/)).toHaveTextContent('1')
    fireEvent.click(chip(/Sem atendente/))
    abrirCartao('PNZ-1049')
    fireEvent.click(within(cartao('PNZ-1049')).getByRole('button', { name: 'Assumir este pedido' }))
    await waitFor(() => expect(rpc.colaboradorAssumirPedido).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO, p_pedido_id: PEDIDO_SEM_DONO.id }))
    expect(await screen.findByText('Pedido PNZ-1049 agora é seu')).toBeInTheDocument()
    expect(chip(/Em andamento/)).toHaveAttribute('aria-pressed', 'true')
  })

  test('C03 · outro colaborador assumiu primeiro: mostra o texto do banco', async () => {
    semDono = [PEDIDO_SEM_DONO]
    rpc.colaboradorAssumirPedido.mockRejectedValue(new ErroRpc('pedido_indisponivel', 'Este pedido já tem um responsável'))
    await abrir('/loja/colaborador/pedidos?filtro=sem', 'PNZ-1049')
    abrirCartao('PNZ-1049')
    fireEvent.click(within(cartao('PNZ-1049')).getByRole('button', { name: 'Assumir este pedido' }))
    expect(await within(cartao('PNZ-1049')).findByRole('alert')).toHaveTextContent('Este pedido já tem um responsável')
  })

  test('C03 · ?pedido=PNZ-1048 abre o pedido; ?pedido de um concluído troca o filtro', async () => {
    await abrir('/loja/colaborador/pedidos?pedido=PNZ-1048')
    await waitFor(() => expect(within(cartao('PNZ-1048')).getByRole('button', { name: /^PNZ-1048/ })).toHaveAttribute('aria-expanded', 'true'))
  })

  test('C03 · ?pedido de um pedido concluído muda para o filtro Concluídos', async () => {
    const r = renderTela(rota, { url: '/loja/colaborador/pedidos?pedido=PNZ-1044' })
    await screen.findByText('PNZ-1044')
    expect(chip(/Concluídos/)).toHaveAttribute('aria-pressed', 'true')
    expect(r.rotaAtual()).toBe('/loja/colaborador/pedidos?pedido=PNZ-1044&filtro=concluidos')
  })

  test('C03 · filtro da URL inválido cai em "Em andamento"', async () => {
    await abrir('/loja/colaborador/pedidos?filtro=banana')
    expect(chip(/Em andamento/)).toHaveAttribute('aria-pressed', 'true')
  })

  test('C03 · lista vazia mostra o texto do filtro', async () => {
    meus = []
    renderTela(rota)
    expect(await screen.findByText('Nada por aqui.')).toBeInTheDocument()
    expect(screen.getByText(/assim que alguém compra pelo seu link/)).toBeInTheDocument()
  })

  test('C03 · "Venda no balcão" leva para a C04', async () => {
    await abrir()
    expect(screen.getByRole('link', { name: /Venda no balcão/ })).toHaveAttribute('href', caminhoColaborador.balcao)
  })

  test('C03 · falha ao carregar: erro com "Tentar de novo"', async () => {
    rpc.colaboradorPedidos.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    renderTela(rota)
    const erro = await screen.findByRole('alert')
    expect(erro).toHaveTextContent('Sem conexão com o servidor')
    fireEvent.click(within(erro).getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('PNZ-1048')).toBeInTheDocument()
  })
})
