import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ equipe: vi.fn(), colaborador: vi.fn(), tarefa: vi.fn(), comissoes: vi.fn(), financeiro: vi.fn(), pedidos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const ex = (await import('../_comum/exemplos-rpc')).rpcDonosExemplo()
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return {
    ...(await original<object>()),
    donosEquipe: rpc.equipe,
    salvarColaborador: rpc.colaborador,
    salvarTarefa: rpc.tarefa,
    pagarComissoes: rpc.comissoes,
    donosFinanceiro: rpc.financeiro,
    donosPedidos: rpc.pedidos,
  }
})
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))
vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))

import { ErroRpc } from '@/lib/rpc'
import { equipeExemplo, rpcDonosExemplo } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import {
  conferirColaboradorNovo,
  conferirComissao,
  conferirTarefaNova,
  formatarPercentual,
  lerPercentual,
  ordenarPorVendas,
  percentualDaMeta,
  PIN_VALIDO,
  validarEquipe,
} from './equipe'
import Equipe from './Tela'
import rota from './rota'

const URL = '/loja/donos/equipe'
const SEM_CONEXAO = new ErroRpc('sem_conexao', 'Sem conexão com o servidor')

async function abrir(o: Partial<Parameters<typeof montarDonos>[1]> = {}) {
  const r = montarDonos(<Equipe />, { url: URL, ...o })
  await screen.findByRole('heading', { level: 1, name: 'Equipe' })
  await screen.findAllByRole('article')
  return r
}
const cartao = (nome: string) => screen.getByRole('article', { name: nome })

beforeEach(() => {
  const ex = rpcDonosExemplo()
  rpc.equipe.mockReset().mockImplementation(async () => equipeExemplo())
  rpc.colaborador.mockReset().mockResolvedValue('c-novo')
  rpc.tarefa.mockReset().mockResolvedValue('t-novo')
  rpc.comissoes.mockReset().mockResolvedValue(29.57)
  rpc.financeiro.mockReset().mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
})

describe('O06 · Equipe', () => {
  it('O06 · rota /loja/donos/equipe pede loja.painel', () => {
    expect(rota).toMatchObject({ codigo: 'O06', app: 'loja', caminho: 'donos/equipe', permissao: 'loja.painel' })
  })

  it('O06 · cada colaborador com vendido, pedidos, comissão e meta do mês, do mais vendido para o menos', async () => {
    await abrir()
    expect(screen.getAllByRole('article').map((a) => within(a).getByRole('heading', { level: 2 }).textContent)).toEqual(['João', 'Bia', 'Carla'])
    const joao = within(cartao('João'))
    expect(joao.getByText('R$ 2.547,40')).toBeInTheDocument()
    expect(joao.getByText('18')).toBeInTheDocument()
    expect(joao.getByText('5%')).toBeInTheDocument()
    expect(joao.getByText('Meta do mês · 102%')).toBeInTheDocument()
    expect(joao.getByText(/R\$\s2\.547,40 de R\$\s2\.500,00/)).toBeInTheDocument()
    expect(joao.getByText('1º')).toBeInTheDocument()
    expect(within(cartao('Carla')).getByText('3º')).toBeInTheDocument()
    expect(joao.getByText(/Comissão a pagar: R\$\s29,57/)).toBeInTheDocument()
    expect(joao.getByRole('progressbar', { name: 'Meta do mês de João' })).toHaveAttribute('aria-valuenow', '100')
    expect(rpc.equipe).toHaveBeenCalledWith({ p_periodo: 'mes' })
  })

  it('O06 · o PIN não aparece em lugar nenhum (o banco só guarda o hash)', async () => {
    await abrir()
    expect(screen.queryByText(/PIN/)).not.toBeInTheDocument()
  })

  it('O06 · filtro de loja é só da tela; filtro de período vai para o banco e a meta continua pelo mês', async () => {
    const r = await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1))
    expect(within(cartao('Bia')).getByText('Loja LEM')).toBeInTheDocument()
    rpc.equipe.mockImplementation(async ({ p_periodo }: { p_periodo: string }) =>
      equipeExemplo().map((c) => (p_periodo === 'hoje' ? { ...c, vendido: 100, pedidos: 1 } : c)),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }))
    await waitFor(() => expect(rpc.equipe).toHaveBeenCalledWith({ p_periodo: 'hoje' }))
    const bia = await screen.findByText('R$ 100,00')
    expect(bia).toBeInTheDocument()
    // meta do mês: o vendido do mês (2.042,15), não o de hoje
    expect(within(cartao('Bia')).getByText('Meta do mês · 82%')).toBeInTheDocument()
    expect(rpc.equipe).toHaveBeenCalledWith({ p_periodo: 'mes' })
    expect(r.rotaAtual()).toBe(`${URL}?loja=lem&periodo=hoje`)
  })

  it('O06 · colaborador inativo aparece sem posição e com o selo', async () => {
    rpc.equipe.mockImplementation(async () => equipeExemplo().map((c) => (c.id === 'c-carla' ? { ...c, ativo: false } : c)))
    await abrir()
    const carla = within(cartao('Carla'))
    expect(carla.getByText('Inativo')).toBeInTheDocument()
    expect(carla.queryByText('3º')).not.toBeInTheDocument()
    expect(screen.getAllByRole('article').map((a) => within(a).getByRole('heading', { level: 2 }).textContent)).toEqual(['João', 'Bia', 'Carla'])
  })

  it('O06 · sem colaboradores', async () => {
    rpc.equipe.mockImplementation(async () => [])
    montarDonos(<Equipe />, { url: URL })
    expect(await screen.findByText(/Nenhum colaborador cadastrado/)).toBeInTheDocument()
  })

  it('O06 · erro do banco: mostra o texto e "Tentar de novo", nenhum cartão', async () => {
    rpc.equipe.mockRejectedValueOnce(SEM_CONEXAO)
    montarDonos(<Equipe />, { url: URL })
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Tentar de novo' })[0])
    expect(await screen.findByRole('article', { name: 'João' })).toBeInTheDocument()
  })

  it('O06 · resposta incompleta do banco é erro, não equipe vazia nem R$ 0,00', async () => {
    rpc.equipe.mockImplementation(async () => equipeExemplo().map((c) => ({ ...c, vendido: null as unknown as number })))
    montarDonos(<Equipe />, { url: URL })
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('O banco devolveu a equipe incompleta')
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.queryByText(/Nenhum colaborador/)).not.toBeInTheDocument()
  })

  it('O06 · sem loja.equipe só vê: nenhum botão ou campo que grava', async () => {
    await abrir({ permissoes: ['loja.painel'] })
    expect(screen.queryByRole('button', { name: /Novo colaborador/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Editar / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pagar comissão/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adicionar' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Meta mensal/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Excluir a tarefa/ })).not.toBeInTheDocument()
    // mas os números e as tarefas continuam à vista
    expect(within(cartao('João')).getByText('R$ 2.547,40')).toBeInTheDocument()
    expect(within(cartao('João')).getByText('Receber o distribuidor de sedas e conferir a nota')).toBeInTheDocument()
  })

  it('O06 · sem loja.painel: "Sem acesso" e nada é consultado', async () => {
    montarDonos(<Equipe />, { url: URL, permissoes: ['loja.pedidos'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.equipe).not.toHaveBeenCalled()
  })
})

describe('O06 · meta mensal', () => {
  it('O06 · o botão Salvar só aparece quando a meta muda; grava com nome e link para o banco não refazer o link', async () => {
    await abrir()
    const joao = within(cartao('João'))
    expect(joao.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument()
    fireEvent.change(joao.getByLabelText('Meta mensal (R$)'), { target: { value: '3.000' } })
    const antes = rpc.equipe.mock.calls.length
    fireEvent.click(joao.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(rpc.colaborador).toHaveBeenCalledWith({ p_id: 'c-joao', p_dados: { nome: 'João', loja: 'PNZ', slug: 'joao', meta_mensal: 3000 } }),
    )
    expect(await joao.findByText(/Meta de João atualizada para R\$\s3\.000,00/)).toBeInTheDocument()
    await waitFor(() => expect(rpc.equipe.mock.calls.length).toBeGreaterThan(antes)) // lê de novo depois de gravar
  })

  it('O06 · meta ilegível ou zero não chama a RPC', async () => {
    await abrir()
    const joao = within(cartao('João'))
    const campo = joao.getByLabelText('Meta mensal (R$)')
    fireEvent.change(campo, { target: { value: 'abc' } })
    expect(campo).toHaveAttribute('aria-invalid', 'true')
    fireEvent.submit(campo.closest('form')!)
    expect(await joao.findByText('Informe uma meta maior que zero')).toBeInTheDocument()
    expect(rpc.colaborador).not.toHaveBeenCalled()
  })

  it('O06 · recusa do banco aparece no cartão', async () => {
    rpc.colaborador.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    await abrir()
    const joao = within(cartao('João'))
    fireEvent.change(joao.getByLabelText('Meta mensal (R$)'), { target: { value: '3000' } })
    fireEvent.click(joao.getByRole('button', { name: 'Salvar' }))
    expect(await joao.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  it('O06 · resposta perdida ao gravar a meta: a lista é lida de novo e a tela não afirma que gravou', async () => {
    rpc.colaborador.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    const joao = within(cartao('João'))
    fireEvent.change(joao.getByLabelText('Meta mensal (R$)'), { target: { value: '3000' } })
    const antes = rpc.equipe.mock.calls.length
    fireEvent.click(joao.getByRole('button', { name: 'Salvar' }))
    expect(await joao.findByText(/Sem resposta do servidor\. Atualizei a lista/)).toBeInTheDocument()
    await waitFor(() => expect(rpc.equipe.mock.calls.length).toBeGreaterThan(antes))
    expect(joao.queryByText(/atualizada para/)).not.toBeInTheDocument()
  })
})

describe('O06 · pagar comissão', () => {
  const abrirPergunta = async () => {
    await abrir()
    fireEvent.click(within(cartao('João')).getByRole('button', { name: /Pagar comissão de João, R\$\s29,57/ }))
    return await screen.findByRole('dialog', { name: 'Pagar comissão' })
  }

  it('O06 · pergunta antes, avisa que não mexe no Financeiro e só grava no "Sim, pagar"', async () => {
    const j = await abrirPergunta()
    expect(j).toHaveTextContent('Pagar a comissão de João?')
    expect(j).toHaveTextContent('Isto não movimenta nenhuma conta do Financeiro')
    expect(rpc.comissoes).not.toHaveBeenCalled()
    fireEvent.click(within(j).getByRole('button', { name: /Voltar/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(rpc.comissoes).not.toHaveBeenCalled()
  })

  it('O06 · paga pela RPC com o id e mostra o total que o banco devolveu', async () => {
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    await waitFor(() => expect(rpc.comissoes).toHaveBeenCalledWith({ p_colaborador_id: 'c-joao' }))
    expect(await within(cartao('João')).findByText('Comissão de R$ 29,57 paga para João')).toBeInTheDocument()
  })

  it('O06 · se o total mudou desde que a tela abriu, o aviso mostra os dois valores', async () => {
    rpc.comissoes.mockResolvedValue(45.1)
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    expect(await within(cartao('João')).findByText(/Comissão de R\$\s45,10 paga para João \(na tela estava R\$\s29,57\)/)).toBeInTheDocument()
  })

  it('O06 · enquanto grava, o botão Pagar fica travado', async () => {
    let solta: (v: number) => void = () => undefined
    rpc.comissoes.mockImplementation(() => new Promise<number>((r) => (solta = r)))
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    await waitFor(() => expect(within(cartao('João')).getByRole('button', { name: /Pagar comissão de João/ })).toBeDisabled())
    expect(rpc.comissoes).toHaveBeenCalledTimes(1)
    solta(29.57)
    await within(cartao('João')).findByText(/paga para João/)
  })

  it('O06 · resposta perdida e comissão zerada no banco: foi paga', async () => {
    rpc.comissoes.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPergunta()
    rpc.equipe.mockImplementation(async () => equipeExemplo().map((c) => (c.id === 'c-joao' ? { ...c, comissao_a_pagar: 0 } : c)))
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    expect(await within(cartao('João')).findByText('Comissão paga para João (conferido no banco)')).toBeInTheDocument()
    expect(rpc.comissoes).toHaveBeenCalledTimes(1)
  })

  it('O06 · resposta perdida e comissão igual no banco: não foi paga, pode tentar de novo', async () => {
    rpc.comissoes.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    expect(await within(cartao('João')).findByText(/a comissão não foi paga\. Pode tentar de novo/)).toBeInTheDocument()
  })

  it('O06 · resposta perdida sem conseguir ler o banco: não afirma nada', async () => {
    rpc.comissoes.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPergunta()
    rpc.equipe.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    expect(await screen.findByText(/Não foi possível confirmar se foi gravado/)).toBeInTheDocument()
  })

  it('O06 · recusa de regra do banco aparece no cartão', async () => {
    rpc.comissoes.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, pagar/ }))
    expect(await within(cartao('João')).findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  it('O06 · comissão em dia mostra "Em dia" e nenhum botão', async () => {
    rpc.equipe.mockImplementation(async () => equipeExemplo().map((c) => (c.id === 'c-joao' ? { ...c, comissao_a_pagar: 0 } : c)))
    await abrir()
    expect(within(cartao('João')).getByText('Em dia')).toBeInTheDocument()
    expect(within(cartao('João')).queryByRole('button', { name: /Pagar comissão/ })).not.toBeInTheDocument()
  })
})

describe('O06 · tarefas', () => {
  it('O06 · adicionar manda o texto e o colaborador; o campo esvazia', async () => {
    await abrir()
    const bia = within(cartao('Bia'))
    fireEvent.change(bia.getByLabelText('Nova tarefa para Bia'), { target: { value: '  Conferir o estoque da vitrine ' } })
    fireEvent.click(bia.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(rpc.tarefa).toHaveBeenCalledWith({ p_id: null, p_colaborador_id: 'c-bia', p_texto: 'Conferir o estoque da vitrine' }))
    expect(await bia.findByText('Tarefa enviada para Bia')).toBeInTheDocument()
    expect(bia.getByLabelText('Nova tarefa para Bia')).toHaveValue('')
  })

  it('O06 · tarefa vazia não chama a RPC', async () => {
    await abrir()
    const bia = within(cartao('Bia'))
    fireEvent.click(bia.getByRole('button', { name: 'Adicionar' }))
    expect(await bia.findByText('Descreva a tarefa')).toBeInTheDocument()
    expect(rpc.tarefa).not.toHaveBeenCalled()
  })

  it('O06 · excluir manda o id da tarefa com p_excluir', async () => {
    await abrir()
    const carla = within(cartao('Carla'))
    fireEvent.click(carla.getByRole('button', { name: 'Excluir a tarefa: Repor vitrine de isqueiros' }))
    await waitFor(() => expect(rpc.tarefa).toHaveBeenCalledWith({ p_id: 't-4', p_colaborador_id: 'c-carla', p_texto: '', p_excluir: true }))
    expect(await carla.findByText('Tarefa excluída: Repor vitrine de isqueiros')).toBeInTheDocument()
  })

  it('O06 · o dono não marca tarefa como feita (só o colaborador, na área dele): sem caixa de marcar', async () => {
    await abrir()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(within(cartao('Carla')).getByText('Repor vitrine de isqueiros')).toHaveTextContent('(feita)')
    expect(within(cartao('Carla')).getByText(/Conferir validade das pomadas/)).toHaveTextContent('(pendente)')
  })

  it('O06 · adicionar com resposta perdida e a tarefa está no banco: gravou', async () => {
    rpc.tarefa.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    const bia = within(cartao('Bia'))
    fireEvent.change(bia.getByLabelText('Nova tarefa para Bia'), { target: { value: 'Conferir o estoque' } })
    rpc.equipe.mockImplementation(async () =>
      equipeExemplo().map((c) => (c.id === 'c-bia' ? { ...c, tarefas: [...c.tarefas, { id: 't-9', texto: 'Conferir o estoque', feita: false }] } : c)),
    )
    fireEvent.click(bia.getByRole('button', { name: 'Adicionar' }))
    expect(await bia.findByText('Tarefa enviada para Bia (conferido no banco)')).toBeInTheDocument()
    expect(rpc.tarefa).toHaveBeenCalledTimes(1)
  })

  it('O06 · adicionar com resposta perdida e nada novo no banco: não gravou, o texto continua no campo', async () => {
    rpc.tarefa.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    const bia = within(cartao('Bia'))
    fireEvent.change(bia.getByLabelText('Nova tarefa para Bia'), { target: { value: 'Conferir o estoque' } })
    fireEvent.click(bia.getByRole('button', { name: 'Adicionar' }))
    expect(await bia.findByText(/a tarefa não foi gravada\. Pode adicionar de novo/)).toBeInTheDocument()
    expect(bia.getByLabelText('Nova tarefa para Bia')).toHaveValue('Conferir o estoque')
  })

  it('O06 · dois envios seguidos da mesma tarefa gravam uma só', async () => {
    let solta: (id: string) => void = () => undefined
    rpc.tarefa.mockImplementation(() => new Promise<string>((r) => (solta = r)))
    await abrir()
    const bia = within(cartao('Bia'))
    const campo = bia.getByLabelText('Nova tarefa para Bia')
    fireEvent.change(campo, { target: { value: 'Conferir o estoque' } })
    const form = campo.closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(rpc.tarefa).toHaveBeenCalledTimes(1))
    solta('t-novo')
    await bia.findByText('Tarefa enviada para Bia')
    expect(rpc.tarefa).toHaveBeenCalledTimes(1)
  })
})

describe('O06 · novo colaborador e edição', () => {
  const abrirNovo = async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Novo colaborador/ }))
    const j = await screen.findByRole('dialog', { name: 'Novo colaborador' })
    fireEvent.change(within(j).getByLabelText('Nome'), { target: { value: 'Davi' } })
    fireEvent.change(within(j).getByLabelText('Loja'), { target: { value: 'PNZ' } })
    return j
  }

  it('O06 · cadastra com nome, loja e PIN; o banco recebe a cor e o PIN e o PIN não fica na tela', async () => {
    const j = await abrirNovo()
    const pin = within(j).getByLabelText('PIN')
    expect(pin).toHaveAttribute('type', 'password')
    fireEvent.change(pin, { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(rpc.colaborador).toHaveBeenCalledWith({ p_id: null, p_dados: { nome: 'Davi', loja: 'PNZ', cor: '#34925e', pin: '1234' } }))
    expect(await screen.findByText('Davi cadastrado(a) na loja PNZ')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo colaborador' })).not.toBeInTheDocument())
    expect(screen.queryByText('1234')).not.toBeInTheDocument()
  })

  it.each(['1234', '12345', '123456'])('O06 · PIN de %s números vale (4 a 6, a regra do banco)', async (valor) => {
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: valor } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(rpc.colaborador).toHaveBeenCalledTimes(1))
    expect(rpc.colaborador.mock.calls[0][0].p_dados.pin).toBe(valor)
  })

  it('O06 · PIN com menos de 4 números não grava; letras e mais de 6 dígitos são cortados ao digitar', async () => {
    const j = await abrirNovo()
    const pin = within(j).getByLabelText('PIN')
    fireEvent.change(pin, { target: { value: '123' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('PIN com 4 a 6 números')).toBeInTheDocument()
    expect(rpc.colaborador).not.toHaveBeenCalled()
    fireEvent.change(pin, { target: { value: '12ab3456789' } })
    expect(pin).toHaveValue('123456')
  })

  it('O06 · nome, loja e PIN são obrigatórios', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Novo colaborador/ }))
    const j = await screen.findByRole('dialog', { name: 'Novo colaborador' })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('Informe o nome')).toBeInTheDocument()
    expect(within(j).getByText('Escolha a loja')).toBeInTheDocument()
    expect(within(j).getByText('Informe o PIN (4 a 6 números)')).toBeInTheDocument()
    expect(rpc.colaborador).not.toHaveBeenCalled()
  })

  it('O06 · mostrar o PIN troca o tipo do campo', async () => {
    const j = await abrirNovo()
    fireEvent.click(within(j).getByRole('button', { name: 'Mostrar o PIN' }))
    expect(within(j).getByLabelText('PIN')).toHaveAttribute('type', 'text')
  })

  it('O06 · meta, comissão e link opcionais vão ao banco quando preenchidos', async () => {
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '4321' } })
    fireEvent.change(within(j).getByLabelText('Meta mensal (R$)'), { target: { value: '3.200,50' } })
    fireEvent.change(within(j).getByLabelText('Comissão própria (%)'), { target: { value: '6,5' } })
    fireEvent.change(within(j).getByLabelText('Link de venda (opcional)'), { target: { value: 'Davi-PNZ' } })
    fireEvent.click(within(j).getByRole('radio', { name: 'Vermelho' }))
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() =>
      expect(rpc.colaborador).toHaveBeenCalledWith({
        p_id: null,
        p_dados: { nome: 'Davi', loja: 'PNZ', cor: '#c62f32', pin: '4321', meta_mensal: 3200.5, comissao_pct: 6.5, slug: 'davi-pnz' },
      }),
    )
  })

  it('O06 · comissão acima de 50% e link inválido não gravam', async () => {
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '4321' } })
    fireEvent.change(within(j).getByLabelText('Comissão própria (%)'), { target: { value: '51' } })
    fireEvent.change(within(j).getByLabelText('Link de venda (opcional)'), { target: { value: 'a' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('Comissão de 0 a 50%')).toBeInTheDocument()
    expect(within(j).getByText('Link com 2 a 30 letras, números ou traço')).toBeInTheDocument()
    expect(rpc.colaborador).not.toHaveBeenCalled()
  })

  it('O06 · recusa do banco (link repetido) aparece na janela, que continua aberta com o que foi digitado', async () => {
    rpc.colaborador.mockRejectedValue(new ErroRpc('slug_repetido', 'Já existe colaborador com esse link nesta loja'))
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('Já existe colaborador com esse link nesta loja')).toBeInTheDocument()
    expect(within(j).getByLabelText('Nome')).toHaveValue('Davi')
  })

  it('O06 · resposta perdida e o colaborador está no banco: gravou', async () => {
    rpc.colaborador.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '1234' } })
    rpc.equipe.mockImplementation(async () => [...equipeExemplo(), { ...equipeExemplo()[0], id: 'c-davi', nome: 'Davi', slug: 'davi', loja: 'PNZ' }])
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await screen.findByText('Davi cadastrado(a) na loja PNZ (conferido no banco)')).toBeInTheDocument()
    expect(rpc.colaborador).toHaveBeenCalledTimes(1)
  })

  it('O06 · resposta perdida e nada novo no banco: não gravou, pode cadastrar de novo', async () => {
    rpc.colaborador.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText(/o colaborador não foi gravado\. Pode cadastrar de novo/)).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: 'Cadastrar' })).toBeEnabled()
  })

  it('O06 · resposta perdida sem conseguir ler o banco: só deixa conferir', async () => {
    rpc.colaborador.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '1234' } })
    rpc.equipe.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText(/Não foi possível confirmar se foi gravado/)).toBeInTheDocument()
    expect(within(j).getByLabelText('Nome')).toBeDisabled()
    rpc.equipe.mockImplementation(async () => [...equipeExemplo(), { ...equipeExemplo()[0], id: 'c-davi', nome: 'Davi', slug: 'davi', loja: 'PNZ' }])
    fireEvent.click(within(j).getByRole('button', { name: 'Conferir de novo' }))
    expect(await screen.findByText('Davi cadastrado(a) na loja PNZ (conferido no banco)')).toBeInTheDocument()
    expect(rpc.colaborador).toHaveBeenCalledTimes(1)
  })

  it('O06 · editar: vem preenchido, sem PIN, e salvar sem mexer em nada não manda PIN, cor nem comissão', async () => {
    await abrir()
    fireEvent.click(within(cartao('João')).getByRole('button', { name: 'Editar João' }))
    const j = await screen.findByRole('dialog', { name: 'Editar João' })
    expect(within(j).getByLabelText('Nome')).toHaveValue('João')
    expect(within(j).getByLabelText('Loja')).toHaveValue('PNZ')
    expect(within(j).getByLabelText('Meta mensal (R$)')).toHaveValue('2500,00')
    expect(within(j).getByLabelText('Link de venda (opcional)')).toHaveValue('joao')
    expect(within(j).getByLabelText('Novo PIN (vazio mantém o de hoje)')).toHaveValue('')
    expect(within(j).getByText('Hoje: 5%. Vazio: não muda.')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(rpc.colaborador).toHaveBeenCalledWith({ p_id: 'c-joao', p_dados: { nome: 'João', loja: 'PNZ', slug: 'joao', meta_mensal: 2500, ativo: true } }),
    )
    expect(await screen.findByText('Dados de João salvos')).toBeInTheDocument()
  })

  it('O06 · editar: novo PIN, comissão própria e inativar vão ao banco', async () => {
    await abrir()
    fireEvent.click(within(cartao('João')).getByRole('button', { name: 'Editar João' }))
    const j = await screen.findByRole('dialog', { name: 'Editar João' })
    fireEvent.change(within(j).getByLabelText('Novo PIN (vazio mantém o de hoje)'), { target: { value: '5678' } })
    fireEvent.change(within(j).getByLabelText('Comissão própria (%)'), { target: { value: '7' } })
    fireEvent.click(within(j).getByRole('checkbox', { name: /Ativo/ }))
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(rpc.colaborador).toHaveBeenCalledWith({
        p_id: 'c-joao',
        p_dados: { nome: 'João', loja: 'PNZ', slug: 'joao', meta_mensal: 2500, pin: '5678', comissao_pct: 7, ativo: false },
      }),
    )
  })

  it('O06 · editar com resposta perdida: atualiza a lista e não afirma que gravou', async () => {
    rpc.colaborador.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    fireEvent.click(within(cartao('João')).getByRole('button', { name: 'Editar João' }))
    const j = await screen.findByRole('dialog', { name: 'Editar João' })
    const antes = rpc.equipe.mock.calls.length
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await within(j).findByText(/Sem resposta do servidor\. Atualizei a lista/)).toBeInTheDocument()
    await waitFor(() => expect(rpc.equipe.mock.calls.length).toBeGreaterThan(antes))
    expect(screen.queryByText('Dados de João salvos')).not.toBeInTheDocument()
  })

  it('O06 · dois cliques em Cadastrar gravam um colaborador só', async () => {
    let solta: (id: string) => void = () => undefined
    rpc.colaborador.mockImplementation(() => new Promise<string>((r) => (solta = r)))
    const j = await abrirNovo()
    fireEvent.change(within(j).getByLabelText('PIN'), { target: { value: '1234' } })
    const form = j.querySelector('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.click(within(j).getByRole('button', { name: /Cadastrar|Salvando/ }))
    await waitFor(() => expect(rpc.colaborador).toHaveBeenCalledTimes(1))
    solta('c-novo')
    await screen.findByText('Davi cadastrado(a) na loja PNZ')
    expect(rpc.colaborador).toHaveBeenCalledTimes(1)
  })

  it('O06 · gerente de uma loja só: a loja já vem marcada', async () => {
    montarDonos(<Equipe />, { url: URL, umaLoja: true })
    await screen.findAllByRole('article')
    fireEvent.click(screen.getByRole('button', { name: /Novo colaborador/ }))
    const j = await screen.findByRole('dialog', { name: 'Novo colaborador' })
    expect(within(j).getByLabelText('Loja')).toHaveValue('PNZ')
  })
})

describe('O06 · regras puras', () => {
  const lista = equipeExemplo()

  it('O06 · ordena ativos pelo vendido e deixa inativos no fim, sem posição', () => {
    const r = ordenarPorVendas(lista.map((c) => (c.id === 'c-joao' ? { ...c, ativo: false } : c)))
    expect(r.map((x) => [x.colaborador.nome, x.posicao])).toEqual([['Bia', 1], ['Carla', 2], ['João', null]])
  })

  it('O06 · percentual da meta: sem meta é null, pode passar de 100', () => {
    expect(percentualDaMeta(2547.4, 2500)).toBe(102)
    expect(percentualDaMeta(1836.75, 2500)).toBe(73)
    expect(percentualDaMeta(100, 0)).toBeNull()
  })

  it('O06 · percentual de comissão e PIN', () => {
    expect(formatarPercentual(5)).toBe('5')
    expect(formatarPercentual(5.5)).toBe('5,5')
    expect(lerPercentual('6,5')).toBe(6.5)
    expect(lerPercentual('')).toBeUndefined()
    expect(lerPercentual('51')).toBeNull()
    expect(lerPercentual('-1')).toBeNull()
    expect(lerPercentual('abc')).toBeNull()
    expect(['123', '1234', '12345', '123456', '1234567', '12a4'].map((p) => PIN_VALIDO.test(p))).toEqual([false, true, true, true, false, false])
  })

  it('O06 · validarEquipe recusa o que não é lista ou tem número que não é número', () => {
    expect(validarEquipe(lista)).toEqual(lista)
    expect(() => validarEquipe(null)).toThrow()
    expect(() => validarEquipe({})).toThrow()
    expect(() => validarEquipe([{ ...lista[0], meta_mensal: Number.NaN }])).toThrow()
    expect(() => validarEquipe([{ ...lista[0], tarefas: undefined }])).toThrow()
  })

  it('O06 · conferências depois de uma resposta perdida', () => {
    const davi = { ...lista[0], id: 'c-davi', nome: 'Davi', loja: 'LEM' }
    expect(conferirColaboradorNovo({ nome: 'davi ', loja: 'LEM' }, lista, [...lista, davi])).toBe('gravado')
    expect(conferirColaboradorNovo({ nome: 'Davi', loja: 'PNZ' }, lista, [...lista, davi])).toBe('nao_gravou')
    expect(conferirColaboradorNovo({ nome: 'Davi', loja: 'LEM' }, lista, null)).toBe('indefinida')
    expect(conferirComissao(29.57, 'c-joao', lista.map((c) => (c.id === 'c-joao' ? { ...c, comissao_a_pagar: 0 } : c)))).toBe('paga')
    expect(conferirComissao(29.57, 'c-joao', lista)).toBe('nao_gravou')
    expect(conferirComissao(10, 'c-joao', lista)).toBe('indefinida')
    expect(conferirComissao(29.57, 'c-joao', null)).toBe('indefinida')
    const com = lista.map((c) => (c.id === 'c-bia' ? { ...c, tarefas: [...c.tarefas, { id: 'x', texto: 'Limpar', feita: false }] } : c))
    expect(conferirTarefaNova('limpar', 'c-bia', lista, com)).toBe('gravada')
    expect(conferirTarefaNova('limpar', 'c-bia', lista, lista)).toBe('nao_gravou')
    expect(conferirTarefaNova('limpar', 'c-bia', lista, null)).toBe('indefinida')
  })
})
