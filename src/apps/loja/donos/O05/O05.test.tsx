import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ pedido: vi.fn(), atualizar: vi.fn(), equipe: vi.fn(), pedidos: vi.fn(), comissao: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const { rpcDonosExemplo } = await import('../_comum/exemplos-rpc')
  const ex = rpcDonosExemplo()
  rpc.pedido.mockImplementation(ex.donosPedido)
  rpc.equipe.mockImplementation(ex.donosEquipe)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return {
    ...(await original<object>()),
    donosPedido: rpc.pedido,
    donosEquipe: rpc.equipe,
    donosPedidos: rpc.pedidos,
    donosFinanceiro: ex.donosFinanceiro,
    atualizarPedido: rpc.atualizar,
  }
})
vi.mock('../_comum/dados', async (original) => ({ ...(await original<object>()), comissaoDoPedido: rpc.comissao }))
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))
vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))

import { ErroRpc } from '@/lib/rpc'
import { pedidoAbertoExemplo, PEDIDOS_EXEMPLO, rpcDonosExemplo } from '../_comum/exemplos-rpc'
import { enderecoDoPedido, formaDePagamento, linkWhatsAppCliente, proximaEtapa } from '../_comum/pedido'
import { montarDonos } from '../_comum/testes'
import PedidoAbertoRota from './Tela'
import rota from './rota'

const URL = '/loja/donos/pedidos/p-1001'
const CAMINHO = '/loja/donos/pedidos/:pedidoId'

async function abrir(id = 'p-1001', o: Partial<Parameters<typeof montarDonos>[1]> & { busca?: string } = {}) {
  const { busca = '', ...resto } = o
  const r = montarDonos(<PedidoAbertoRota />, {
    url: `/loja/donos/pedidos/${id}${busca}`,
    caminho: CAMINHO,
    rotas: [{ path: '/loja/donos/pedidos', element: <p>lista dos pedidos</p> }],
    ...resto,
  })
  await screen.findByRole('dialog', { name: /Pedido PNZ-|Pedido LEM-/ })
  return r
}
const janela = () => screen.getByRole('dialog', { name: /Pedido PNZ-/ })

beforeEach(() => {
  const ex = rpcDonosExemplo()
  rpc.pedido.mockReset().mockImplementation(ex.donosPedido)
  rpc.equipe.mockReset().mockImplementation(ex.donosEquipe)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
  rpc.atualizar.mockReset().mockResolvedValue(undefined)
  rpc.comissao.mockReset().mockResolvedValue(null)
})

describe('O05 · Pedido aberto', () => {
  it('O05 · rota /loja/donos/pedidos/:pedidoId pede loja.pedidos', () => {
    expect(rota).toMatchObject({ codigo: 'O05', app: 'loja', caminho: 'donos/pedidos/:pedidoId', permissao: 'loja.pedidos' })
  })

  it('O05 · mostra itens, total, cliente, retirada, pagamento e a situação do banco', async () => {
    await abrir()
    const j = within(janela())
    expect(rpc.pedido).toHaveBeenCalledWith({ p_pedido_id: 'p-1001' })
    expect(j.getAllByText('Novo')[0]).toBeInTheDocument()
    expect(j.getByText(/hoje, 09:24 · Loja PNZ · Site/)).toBeInTheDocument()
    expect(j.getByText('3× Seda Smoking King Size Deluxe')).toBeInTheDocument()
    expect(j.getByText('2× Bandeja Raw média')).toBeInTheDocument()
    expect(j.getByText('R$ 138,00')).toBeInTheDocument()
    expect(j.getByText('Total').nextSibling).toHaveTextContent('R$ 212,00')
    expect(j.getByText('Cliente').closest('div')).toHaveTextContent('Mariana Lima(87) 98812-4410')
    expect(j.getByText('Retirada na loja').closest('div')).toHaveTextContent('O quanto antes')
    expect(j.getByText('Pagamento').closest('div')).toHaveTextContent('Cartão de crédito')
    expect(j.getByText('Comissão de Carla').closest('div')).toHaveTextContent('Prevista')
  })

  it('O05 · pedido de entrega mostra o endereço, a taxa e o desconto do Pix', async () => {
    await abrir('p-1028')
    const j = within(janela())
    expect(j.getByText('Entrega', { selector: 'dt' }).closest('div')).toHaveTextContent('Rua Dr. Pacífico da Luz, 214 · Areia Branca')
    expect(j.getByText('Desconto Pix').nextSibling).toHaveTextContent('-R$ 7,00')
    expect(j.getByText('Entrega', { selector: 'span' }).nextSibling).toHaveTextContent('R$ 7,00')
    expect(j.getByText('Pagamento').closest('div')).toHaveTextContent('Pix')
  })

  it('O05 · a lista do O04 fica por trás e o X, o Esc e o Fechar voltam para ela com o mesmo filtro', async () => {
    const r = await abrir('p-1001', { busca: '?loja=pnz&situacao=ativos' })
    expect(await screen.findByRole('table')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(await screen.findByText('lista dos pedidos')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos/pedidos?loja=pnz&situacao=ativos')
  })

  it('O05 · "Fechar" também volta', async () => {
    const r = await abrir()
    fireEvent.click(within(janela()).getAllByRole('button', { name: 'Fechar' }).at(-1)!)
    expect(await screen.findByText('lista dos pedidos')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos/pedidos')
  })

  it('O05 · "Falar com o cliente" abre o WhatsApp do cliente com o nome e o pedido', async () => {
    await abrir()
    const link = within(janela()).getByRole('link', { name: 'Falar com o cliente' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('href')).toContain('phone=5587988124410')
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('Olá, Mariana! Aqui é da Smoke House PNZ, sobre o pedido PNZ-1001.')
  })

  it('O05 · Confirmar pedido chama atualizar_pedido, avisa e lê o pedido de novo (próxima etapa: separado)', async () => {
    const ex = rpcDonosExemplo()
    rpc.atualizar.mockImplementation(async (a: { p_pedido_id: string; p_situacao?: string }) => {
      if (a.p_situacao) ex.situacoes.set(a.p_pedido_id, a.p_situacao)
    })
    rpc.pedido.mockImplementation(ex.donosPedido)
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Confirmar pedido' }))
    await waitFor(() => expect(rpc.atualizar).toHaveBeenCalledWith({ p_pedido_id: 'p-1001', p_situacao: 'confirmado', p_colaborador_id: undefined, p_motivo: undefined }))
    expect(await within(janela()).findByRole('button', { name: 'Marcar como separado' })).toBeInTheDocument()
    expect(within(janela()).getByRole('status')).toHaveTextContent('Confirmar pedido: feito')
    expect(rpc.pedido).toHaveBeenCalledTimes(2)
  })

  it('O05 · concluir pede confirmação (baixa a Frente) e só grava no "Sim, concluir"', async () => {
    rpc.pedido.mockImplementation(async () => ({ ...pedidoAbertoExemplo('p-1001'), situacao: 'pronto' }))
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Concluir pedido' }))
    const confirmar = await screen.findByRole('dialog', { name: 'Concluir pedido' })
    expect(within(confirmar).getByText('Concluir o pedido PNZ-1001?')).toBeInTheDocument()
    expect(within(confirmar).getByText(/Baixa o estoque da Frente/)).toBeInTheDocument()
    expect(rpc.atualizar).not.toHaveBeenCalled()
    fireEvent.click(within(confirmar).getByRole('button', { name: /Voltar/ }))
    expect(rpc.atualizar).not.toHaveBeenCalled()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Concluir pedido' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Concluir pedido' })).getByRole('button', { name: /Sim, concluir/ }))
    await waitFor(() => expect(rpc.atualizar).toHaveBeenCalledWith(expect.objectContaining({ p_pedido_id: 'p-1001', p_situacao: 'concluido' })))
  })

  it('O05 · no confirmar, S grava e N volta (teclado)', async () => {
    rpc.pedido.mockImplementation(async () => ({ ...pedidoAbertoExemplo('p-1001'), situacao: 'a_caminho' }))
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Concluir pedido' }))
    await screen.findByRole('dialog', { name: 'Concluir pedido' })
    fireEvent.keyDown(window, { key: 'n' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Concluir pedido' })).not.toBeInTheDocument())
    expect(rpc.atualizar).not.toHaveBeenCalled()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Concluir pedido' }))
    await screen.findByRole('dialog', { name: 'Concluir pedido' })
    fireEvent.keyDown(window, { key: 's' })
    await waitFor(() => expect(rpc.atualizar).toHaveBeenCalledWith(expect.objectContaining({ p_situacao: 'concluido' })))
  })

  it('O05 · cancelar pede confirmação com motivo e manda o motivo para o banco', async () => {
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Cancelar pedido' }))
    const confirmar = await screen.findByRole('dialog', { name: 'Cancelar pedido' })
    expect(within(confirmar).getByText(/Solta a reserva do estoque da Frente/)).toBeInTheDocument()
    fireEvent.change(within(confirmar).getByLabelText(/Motivo/), { target: { value: ' cliente desistiu ' } })
    fireEvent.click(within(confirmar).getByRole('button', { name: /Sim, cancelar/ }))
    await waitFor(() => expect(rpc.atualizar).toHaveBeenCalledWith({ p_pedido_id: 'p-1001', p_situacao: 'cancelado', p_colaborador_id: undefined, p_motivo: 'cliente desistiu' }))
  })

  it('O05 · recusa do banco aparece na janela, sem aviso de sucesso', async () => {
    rpc.atualizar.mockRejectedValue(new ErroRpc('pedido_ja_fechado', 'Este pedido já foi concluído ou cancelado'))
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Confirmar pedido' }))
    expect(await within(janela()).findByRole('alert')).toHaveTextContent('Este pedido já foi concluído ou cancelado')
    expect(within(janela()).queryByRole('status')).not.toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled()
  })

  it('O05 · dois cliques no mesmo quadro gravam uma vez só', async () => {
    rpc.atualizar.mockImplementation(() => new Promise<void>(() => undefined))
    await abrir()
    const botao = within(janela()).getByRole('button', { name: 'Confirmar pedido' })
    act(() => {
      botao.click()
      botao.click()
    })
    expect(rpc.atualizar).toHaveBeenCalledTimes(1)
  })

  it('O05 · resposta perdida, mas o banco gravou: lê o pedido e só então avisa', async () => {
    const ex = rpcDonosExemplo()
    rpc.pedido.mockImplementation(ex.donosPedido)
    rpc.atualizar.mockImplementation(async () => {
      ex.situacoes.set('p-1001', 'confirmado')
      throw new ErroRpc('sem_conexao', 'Sem conexão')
    })
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Confirmar pedido' }))
    expect(await within(janela()).findByRole('status')).toHaveTextContent('Confirmar pedido: feito')
    expect(await within(janela()).findByRole('button', { name: 'Marcar como separado' })).toBeInTheDocument()
    expect(rpc.atualizar).toHaveBeenCalledTimes(1)
  })

  it('O05 · resposta perdida e o banco não gravou: diz que o pedido não mudou e deixa tentar de novo', async () => {
    rpc.atualizar.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão'))
    await abrir()
    fireEvent.click(within(janela()).getByRole('button', { name: 'Confirmar pedido' }))
    expect(await within(janela()).findByRole('alert')).toHaveTextContent('O pedido não mudou: tente de novo.')
    expect(within(janela()).queryByRole('status')).not.toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled()
  })

  it('O05 · resposta perdida e a releitura também falha: não afirma nada', async () => {
    await abrir()
    rpc.atualizar.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão'))
    rpc.pedido.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão'))
    fireEvent.click(within(janela()).getByRole('button', { name: 'Confirmar pedido' }))
    expect(await within(janela()).findByRole('alert')).toHaveTextContent('Não foi possível confirmar se o pedido mudou')
    expect(within(janela()).queryByRole('status')).not.toBeInTheDocument()
  })

  it('O05 · troca o colaborador responsável pela RPC (só da loja do pedido)', async () => {
    await abrir()
    const seletor = within(janela()).getByRole('combobox', { name: 'Colaborador responsável' })
    expect(seletor).toHaveValue('c-carla')
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Carla', 'João']) // Bia é da LEM
    fireEvent.change(seletor, { target: { value: 'c-joao' } })
    await waitFor(() => expect(rpc.atualizar).toHaveBeenCalledWith({ p_pedido_id: 'p-1001', p_situacao: undefined, p_colaborador_id: 'c-joao', p_motivo: undefined }))
  })

  it('O05 · sem loja.painel não lê a equipe e o responsável atual continua à vista', async () => {
    await abrir('p-1001', { permissoes: ['loja.pedidos'] })
    expect(rpc.equipe).not.toHaveBeenCalled()
    expect(within(janela()).getByRole('combobox', { name: 'Colaborador responsável' })).toHaveValue('c-carla')
  })

  it('O05 · pedido concluído: sem botões de etapa, com o DAV, a comissão do banco e o responsável travado', async () => {
    rpc.comissao.mockResolvedValue({ valor: 1.5, pct: 5, situacao: 'a_receber' })
    await abrir('p-1035')
    const j = within(janela())
    expect(j.getByText(/Concluído .*· DAV 4821/)).toBeInTheDocument()
    expect(j.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    expect(j.queryByRole('button', { name: /Confirmar|Concluir/ })).not.toBeInTheDocument()
    expect(await j.findByText('R$ 1,50 · a pagar')).toBeInTheDocument()
    expect(rpc.comissao).toHaveBeenCalledWith('p-1035')
    expect(j.getByRole('combobox', { name: 'Colaborador responsável' })).toBeDisabled()
  })

  it('O05 · pedido cancelado: avisa que a reserva foi solta', async () => {
    await abrir('p-1017')
    expect(within(janela()).getByText('Pedido cancelado. A reserva do estoque da Frente foi solta.')).toBeInTheDocument()
    expect(within(janela()).getByText('Comissão de Carla').closest('div')).toHaveTextContent('Sem comissão')
  })

  it('O05 · histórico das situações com quem mudou', async () => {
    await abrir('p-1028')
    const historico = within(janela()).getByText('Histórico').closest('details')!
    expect(within(historico).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Novo · hoje, 07:54', 'Confirmado · hoje, 08:02 · João'])
  })

  it('O05 · pedido que não existe: mostra o erro do banco e "Tentar de novo"', async () => {
    rpc.pedido.mockRejectedValueOnce(new ErroRpc('pedido_inexistente', 'Pedido não encontrado'))
    montarDonos(<PedidoAbertoRota />, { url: '/loja/donos/pedidos/nao-existe', caminho: CAMINHO })
    expect(await screen.findByText('Pedido não encontrado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('O05 · mudança vinda do tempo real (outra pessoa mexeu) atualiza a lista de trás', async () => {
    const { avisarMudanca } = await import('../_comum/mudancas')
    await abrir()
    await screen.findByRole('table')
    const antes = rpc.pedidos.mock.calls.length
    act(() => avisarMudanca('pedidos'))
    await waitFor(() => expect(rpc.pedidos.mock.calls.length).toBeGreaterThan(antes))
  })

  it('O05 · sem permissão de pedidos: "Sem acesso" e nenhum pedido é lido', async () => {
    montarDonos(<PedidoAbertoRota />, { url: URL, caminho: CAMINHO, permissoes: ['loja.equipe'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.pedido).not.toHaveBeenCalled()
  })
})

describe('O05 · regras de tela do pedido', () => {
  const p = (situacao: string, tipo: string) => ({ situacao, tipo_entrega: tipo }) as Parameters<typeof proximaEtapa>[0]

  it('O05 · o fluxo segue novo, confirmado, separado, pronto (retirada) ou saiu (entrega), concluído', () => {
    expect(proximaEtapa(p('novo', 'retirada'))).toMatchObject({ para: 'confirmado' })
    expect(proximaEtapa(p('confirmado', 'entrega'))).toMatchObject({ para: 'separado' })
    expect(proximaEtapa(p('separado', 'retirada'))).toMatchObject({ para: 'pronto', rotulo: 'Pronto para retirada' })
    expect(proximaEtapa(p('separado', 'entrega'))).toMatchObject({ para: 'a_caminho', rotulo: 'Saiu para entrega' })
    expect(proximaEtapa(p('pronto', 'retirada'))).toMatchObject({ para: 'concluido', confirma: true })
    expect(proximaEtapa(p('a_caminho', 'entrega'))).toMatchObject({ para: 'concluido', confirma: true })
    expect(proximaEtapa(p('concluido', 'retirada'))).toBeNull()
    expect(proximaEtapa(p('cancelado', 'retirada'))).toBeNull()
  })

  it('O05 · forma de pagamento, endereço e link do WhatsApp', () => {
    expect(formaDePagamento({ forma_pagamento: 'credito', parcelas: 3, troco_para: null })).toBe('Cartão de crédito em 3x')
    expect(formaDePagamento({ forma_pagamento: 'dinheiro', parcelas: 1, troco_para: 100 })).toBe('Dinheiro, troco para R$ 100,00')
    expect(enderecoDoPedido({ rua: 'Rua A', numero_endereco: '10', complemento: 'apto 2', bairro: 'Centro' })).toBe('Rua A, 10 · apto 2 · Centro')
    expect(linkWhatsAppCliente({ ...PEDIDOS_EXEMPLO[0], cliente_whatsapp: '123' })).toBeNull()
  })
})
