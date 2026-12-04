import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ agenda: vi.fn(), salvar: vi.fn(), excluir: vi.fn(), agora: vi.fn(), financeiro: vi.fn(), pedidos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const ex = (await import('../_comum/exemplos-rpc')).rpcDonosExemplo()
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return {
    ...(await original<object>()),
    donosAgenda: rpc.agenda,
    salvarEventoAgenda: rpc.salvar,
    excluirEventoAgenda: rpc.excluir,
    donosFinanceiro: rpc.financeiro,
    donosPedidos: rpc.pedidos,
  }
})
vi.mock('@/lib/sessao', async (original) => ({ ...(await original<object>()), agoraServidor: rpc.agora }))
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))

import { ErroRpc } from '@/lib/rpc'
import type { CompromissoAgenda } from '../_comum/dados'
import { agendaExemplo, filtrarAgenda, rpcDonosExemplo } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import {
  agruparPorDia,
  conferirExclusao,
  conferirNovo,
  diaValido,
  gradeDoMes,
  horaValida,
  ordenarDoDia,
  rotuloDaLoja,
  somarMeses,
  validarAgenda,
  type DadosCompromisso,
} from './agenda'
import Agenda from './Tela'
import rota from './rota'

const URL = '/loja/donos/agenda'
const SEM_CONEXAO = new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
const GRADE_NOVEMBRO = { p_de: '2026-11-01', p_ate: '2026-12-05', p_loja: 'ALL' }

/** O que está "no banco" neste teste: agendar e excluir mexem nesta lista. */
let banco: CompromissoAgenda[]

async function abrir(o: Partial<Parameters<typeof montarDonos>[1]> = {}) {
  const r = montarDonos(<Agenda />, { url: URL, ...o })
  await screen.findByRole('heading', { level: 1, name: 'Agenda' })
  await screen.findByRole('heading', { level: 2, name: 'segunda-feira, 30 de novembro' })
  await waitFor(() => expect(screen.queryByText('Carregando…')).not.toBeInTheDocument())
  return r
}
const dia = (nome: RegExp | string) => screen.getByRole('button', { name: nome })
const formulario = () => within(screen.getByRole('form', { name: 'Novo compromisso' }))

function preencher(o: { titulo?: string; data?: string; hora?: string; tipo?: string; loja?: string; responsavel?: string }) {
  const f = formulario()
  if (o.titulo !== undefined) fireEvent.change(f.getByLabelText('Título'), { target: { value: o.titulo } })
  if (o.data !== undefined) fireEvent.change(f.getByLabelText('Data'), { target: { value: o.data } })
  if (o.hora !== undefined) fireEvent.change(f.getByLabelText('Horário (opcional)'), { target: { value: o.hora } })
  if (o.tipo !== undefined) fireEvent.change(f.getByLabelText('Tipo'), { target: { value: o.tipo } })
  if (o.loja !== undefined) fireEvent.change(f.getByLabelText('Loja'), { target: { value: o.loja } })
  if (o.responsavel !== undefined) fireEvent.change(f.getByLabelText('Responsável'), { target: { value: o.responsavel } })
}

beforeEach(() => {
  const ex = rpcDonosExemplo()
  banco = agendaExemplo()
  rpc.agenda.mockReset().mockImplementation(async (a) => filtrarAgenda(banco, a))
  rpc.salvar.mockReset().mockImplementation(async (a: { p_dados: Record<string, string | null> }) => {
    const d = a.p_dados
    banco.push({ id: `ag-novo-${banco.length}`, titulo: d.titulo!, tipo: d.tipo!, data: d.data!, hora: d.hora ? `${d.hora}:00` : null, loja: d.loja!, responsavel: d.responsavel })
    return 'ag-novo'
  })
  rpc.excluir.mockReset().mockImplementation(async (a: { p_id: string }) => {
    banco = banco.filter((e) => e.id !== a.p_id)
  })
  rpc.agora.mockReset().mockResolvedValue('2026-11-30T10:00:00-03:00')
  rpc.financeiro.mockReset().mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
})

describe('O07 · Agenda', () => {
  it('O07 · rota /loja/donos/agenda pede loja.painel', () => {
    expect(rota).toMatchObject({ codigo: 'O07', app: 'loja', caminho: 'donos/agenda', permissao: 'loja.painel' })
  })

  it('O07 · abre no mês e no dia de hoje (hora do servidor), pedindo ao banco as semanas inteiras do mês', async () => {
    await abrir()
    expect(screen.getByRole('heading', { level: 2, name: 'novembro de 2026' })).toBeInTheDocument()
    expect(rpc.agenda).toHaveBeenCalledWith(GRADE_NOVEMBRO)
    const hoje = dia(/segunda-feira, 30 de novembro/)
    expect(hoje).toHaveAttribute('aria-current', 'date')
    expect(hoje).toHaveAttribute('aria-pressed', 'true')
    expect(dia(/terça-feira, 3 de novembro/)).not.toHaveAttribute('aria-current')
  })

  it('O07 · os compromissos do dia: hora, título, tipo, loja e responsável, sem hora como "Dia todo"', async () => {
    await abrir()
    const lista = screen.getByRole('list', { name: 'segunda-feira, 30 de novembro' })
    const itens = within(lista).getAllByRole('listitem')
    expect(itens).toHaveLength(2)
    expect(itens[0]).toHaveTextContent('08:30')
    expect(itens[0]).toHaveTextContent('Reunião de equipe')
    expect(itens[0]).toHaveTextContent('seg., 30/11 · Duas lojas · Todos')
    expect(itens[1]).toHaveTextContent('17:00')
    expect(itens[1]).toHaveTextContent('Pagamento')
    fireEvent.click(dia(/sábado, 14 de novembro/))
    expect(await screen.findByRole('heading', { level: 2, name: 'sábado, 14 de novembro' })).toBeInTheDocument()
    const folga = within(screen.getByRole('list', { name: 'sábado, 14 de novembro' }))
    expect(folga.getByText('Dia todo')).toBeInTheDocument()
    expect(folga.getByText('Folga · Carla')).toBeInTheDocument()
    expect(folga.getByText(/sáb\., 14\/11 · Loja PNZ · Carla/)).toBeInTheDocument()
  })

  it('O07 · cada dia diz quantos compromissos tem e o mês mostra as etiquetas com a hora', async () => {
    await abrir()
    expect(dia(/segunda-feira, 30 de novembro, 2 compromissos/)).toHaveTextContent('08:30 Reunião de equipe')
    expect(dia(/segunda-feira, 30 de novembro, 2 compromissos/)).toHaveTextContent('17:00 Pagamento de comissões')
    expect(dia(/sábado, 14 de novembro, 1 compromisso$/)).toHaveTextContent('Folga · Carla')
    expect(dia(/terça-feira, 3 de novembro, sem compromissos/)).toBeInTheDocument()
  })

  it('O07 · próximo mês e Hoje', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'dezembro de 2026' })).toBeInTheDocument()
    expect(rpc.agenda).toHaveBeenCalledWith({ p_de: '2026-11-29', p_ate: '2027-01-02', p_loja: 'ALL' })
    expect(await screen.findByRole('heading', { level: 2, name: 'terça-feira, 1 de dezembro' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /segunda-feira, 7 de dezembro, 2 compromissos/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'outubro de 2026' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'novembro de 2026' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'segunda-feira, 30 de novembro' })).toBeInTheDocument()
  })

  it('O07 · voltar ao mês de hoje pelas setas cai no dia de hoje', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await screen.findByRole('heading', { level: 2, name: 'dezembro de 2026' })
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'segunda-feira, 30 de novembro' })).toBeInTheDocument()
  })

  it('O07 · clicar num dia de fora do mês leva para o mês dele', async () => {
    await abrir()
    fireEvent.click(dia(/sábado, 5 de dezembro/))
    expect(await screen.findByRole('heading', { level: 2, name: 'dezembro de 2026' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'sábado, 5 de dezembro' })).toBeInTheDocument()
  })

  it('O07 · a loja do filtro vai para o banco e para o formulário; a outra loja só aparece nos compromissos das duas', async () => {
    await abrir({ url: `${URL}?loja=pnz` })
    expect(rpc.agenda).toHaveBeenCalledWith({ ...GRADE_NOVEMBRO, p_loja: 'PNZ' })
    expect(dia(/quarta-feira, 18 de novembro, sem compromissos/)).toBeInTheDocument() // era da LEM
    expect(formulario().getByLabelText('Loja')).toHaveValue('PNZ')
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    expect(await screen.findByRole('button', { name: /quarta-feira, 18 de novembro, 1 compromisso$/ })).toBeInTheDocument()
    expect(rpc.agenda).toHaveBeenCalledWith({ ...GRADE_NOVEMBRO, p_loja: 'LEM' })
  })

  it('O07 · quem vê uma loja só pede e agenda só para ela', async () => {
    await abrir({ umaLoja: true })
    expect(rpc.agenda).toHaveBeenCalledWith({ ...GRADE_NOVEMBRO, p_loja: 'PNZ' })
    const loja = formulario().getByLabelText('Loja') as HTMLSelectElement
    expect([...loja.options].map((o) => o.value)).toEqual(['PNZ'])
    expect(screen.queryByRole('group', { name: 'Loja' })).not.toBeInTheDocument()
  })
})

describe('O07 · leitura com erro nunca vira agenda vazia', () => {
  it('O07 · falha ao ler: erro com "Tentar de novo", dias sem contagem e nenhum "Nenhum compromisso"', async () => {
    rpc.agenda.mockRejectedValueOnce(SEM_CONEXAO)
    montarDonos(<Agenda />, { url: URL })
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.getByText('Não foi possível ler os compromissos deste dia.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum compromisso neste dia.')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /sem compromissos/ })).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'terça-feira, 3 de novembro' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Reunião de equipe', { selector: 'b' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('O07 · resposta que não é lista é erro de leitura', async () => {
    rpc.agenda.mockResolvedValue({ erro: true })
    montarDonos(<Agenda />, { url: URL })
    expect(await screen.findByRole('alert')).toHaveTextContent('O banco devolveu a agenda incompleta')
    expect(screen.queryByText('Nenhum compromisso neste dia.')).not.toBeInTheDocument()
  })

  it('O07 · compromisso sem data ou com hora estranha é erro de leitura', async () => {
    rpc.agenda.mockResolvedValue([{ id: 'x', titulo: 'Sem data', tipo: 'reuniao', loja: 'ALL', hora: null, responsavel: null }])
    montarDonos(<Agenda />, { url: URL })
    expect(await screen.findByRole('alert')).toHaveTextContent('O banco devolveu a agenda incompleta')
  })

  it('O07 · mês que falhou depois de outro que deu certo não mostra os dias do anterior como vazios', async () => {
    await abrir()
    rpc.agenda.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.queryAllByRole('button', { name: /sem compromissos/ })).toHaveLength(0)
    expect(screen.queryByText('Nenhum compromisso neste dia.')).not.toBeInTheDocument()
  })

  it('O07 · sem a hora do servidor não há "hoje": erro com "Tentar de novo", nunca a data do aparelho', async () => {
    rpc.agora.mockRejectedValueOnce(SEM_CONEXAO)
    montarDonos(<Agenda />, { url: URL })
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível ler a data do servidor. Sem conexão com o servidor')
    expect(rpc.agenda).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { level: 2, name: /de 2026$/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'novembro de 2026' })).toBeInTheDocument()
  })

  it('O07 · hora ilegível do servidor também é erro', async () => {
    rpc.agora.mockResolvedValueOnce('ontem')
    montarDonos(<Agenda />, { url: URL })
    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor devolveu uma hora que não dá para ler')
  })
})

describe('O07 · agendar', () => {
  it('O07 · a data do formulário é o dia escolhido; título ou data em branco não chamam a RPC', async () => {
    await abrir()
    expect(formulario().getByLabelText('Data')).toHaveValue('2026-11-30')
    fireEvent.click(dia(/sábado, 14 de novembro/))
    await waitFor(() => expect(formulario().getByLabelText('Data')).toHaveValue('2026-11-14'))
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('Informe o título do compromisso.')
    preencher({ titulo: 'Qualquer coisa', data: '' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('Informe a data do compromisso.')
    expect(rpc.salvar).not.toHaveBeenCalled()
  })

  it('O07 · grava título, tipo, data, hora, loja e responsável; vai para o dia e mostra o novo compromisso', async () => {
    await abrir()
    preencher({ titulo: '  Fotos da vitrine de Natal ', data: '2026-12-03', hora: '14:30', tipo: 'campanha', loja: 'LEM', responsavel: ' Bia ' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByText('Compromisso agendado para 03/12: Fotos da vitrine de Natal')).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledWith({
      p_id: null,
      p_dados: { titulo: 'Fotos da vitrine de Natal', tipo: 'campanha', data: '2026-12-03', hora: '14:30', loja: 'LEM', responsavel: 'Bia' },
    })
    expect(await screen.findByRole('heading', { level: 2, name: 'dezembro de 2026' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'quinta-feira, 3 de dezembro' })).toBeInTheDocument()
    const lista = await screen.findByRole('list', { name: 'quinta-feira, 3 de dezembro' })
    expect(lista).toHaveTextContent('14:30')
    expect(lista).toHaveTextContent('Fotos da vitrine de Natal')
    expect(lista).toHaveTextContent('Loja LEM · Bia')
    expect(formulario().getByLabelText('Título')).toHaveValue('')
  })

  it('O07 · hora e responsável vazios vão como null (dia todo, sem responsável)', async () => {
    await abrir()
    preencher({ titulo: 'Inventário', data: '2026-11-30' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    await waitFor(() =>
      expect(rpc.salvar).toHaveBeenCalledWith({
        p_id: null,
        p_dados: { titulo: 'Inventário', tipo: 'captacao', data: '2026-11-30', hora: null, loja: 'ALL', responsavel: null },
      }),
    )
  })

  it('O07 · dois cliques seguidos gravam uma vez só', async () => {
    await abrir()
    preencher({ titulo: 'Inventário' })
    const form = screen.getByRole('form', { name: 'Novo compromisso' })
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)
    await formulario().findByText(/Compromisso agendado para 30\/11: Inventário/)
    expect(rpc.salvar).toHaveBeenCalledTimes(1)
  })

  it('O07 · recusa do banco aparece no formulário e não afirma que gravou', async () => {
    rpc.salvar.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    await abrir()
    preencher({ titulo: 'Inventário' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('Você não tem permissão para esta função')
    expect(formulario().queryByText(/agendado para/)).not.toBeInTheDocument()
    expect(formulario().getByLabelText('Título')).toHaveValue('Inventário')
  })

  it('O07 · não consegue ler o dia antes de enviar: nada é enviado', async () => {
    await abrir()
    preencher({ titulo: 'Inventário' })
    rpc.agenda.mockRejectedValueOnce(SEM_CONEXAO)
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('Nada foi agendado: tente de novo')
    expect(rpc.salvar).not.toHaveBeenCalled()
  })

  it('O07 · resposta perdida e o banco gravou: a releitura confirma e a tela diz "conferido no banco"', async () => {
    rpc.salvar.mockImplementation(async (a: { p_dados: Record<string, string | null> }) => {
      const d = a.p_dados
      banco.push({ id: 'ag-novo', titulo: d.titulo!, tipo: d.tipo!, data: d.data!, hora: null, loja: d.loja!, responsavel: null })
      throw SEM_CONEXAO
    })
    await abrir()
    preencher({ titulo: 'Inventário' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByText(/Compromisso agendado para 30\/11: Inventário \(conferido no banco\)/)).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledTimes(1)
  })

  it('O07 · resposta perdida e o banco não gravou: diz que não gravou e deixa agendar de novo', async () => {
    rpc.salvar.mockRejectedValueOnce(SEM_CONEXAO)
    await abrir()
    preencher({ titulo: 'Inventário' })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('A conexão falhou e o compromisso não foi gravado. Pode agendar de novo.')
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByText(/Compromisso agendado para 30\/11: Inventário$/)).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledTimes(2)
  })

  it('O07 · resposta perdida e a releitura também falhou: não afirma nada e só deixa conferir, nunca repetir às cegas', async () => {
    rpc.salvar.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    preencher({ titulo: 'Inventário' })
    let lidasDeUmDia = 0
    rpc.agenda.mockImplementation(async (a: { p_de: string; p_ate: string; p_loja?: string }) => {
      if (a.p_de === a.p_ate && ++lidasDeUmDia === 2) throw SEM_CONEXAO // a releitura de depois
      return filtrarAgenda(banco, a)
    })
    fireEvent.click(formulario().getByRole('button', { name: 'Agendar' }))
    expect(await formulario().findByRole('alert')).toHaveTextContent('Não foi possível confirmar se foi gravado')
    expect(formulario().getByText(/Enviado: Inventário, 30\/11, Duas lojas/)).toBeInTheDocument()
    expect(formulario().getByLabelText('Título')).toBeDisabled()
    const conferir = formulario().getByRole('button', { name: 'Conferir de novo' })
    fireEvent.click(conferir)
    expect(await formulario().findByText(/A conexão falhou e o compromisso não foi gravado/)).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledTimes(1) // conferir não envia de novo
    expect(formulario().getByLabelText('Título')).toBeEnabled()
  })
})

describe('O07 · excluir', () => {
  const abrirPergunta = async (nome = 'Pagamento de comissões') => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: `Excluir compromisso: ${nome}` }))
    return await screen.findByRole('dialog', { name: 'Excluir compromisso' })
  }

  it('O07 · pergunta antes, com o compromisso na pergunta, e Voltar não apaga', async () => {
    const j = await abrirPergunta()
    expect(j).toHaveTextContent('Excluir este compromisso?')
    expect(j).toHaveTextContent('Pagamento de comissões')
    expect(j).toHaveTextContent('seg., 30/11, 17:00 · Duas lojas')
    fireEvent.click(within(j).getByRole('button', { name: /Voltar/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(rpc.excluir).not.toHaveBeenCalled()
  })

  it('O07 · "Sim, excluir" chama a RPC com o id, avisa e tira da lista', async () => {
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, excluir/ }))
    expect(await screen.findByText('Compromisso excluído: Pagamento de comissões')).toBeInTheDocument()
    expect(rpc.excluir).toHaveBeenCalledWith({ p_id: 'ag-12' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' })).not.toBeInTheDocument())
    expect(dia(/segunda-feira, 30 de novembro, 1 compromisso$/)).toBeInTheDocument()
  })

  it('O07 · recusa do banco aparece e o compromisso continua na lista', async () => {
    rpc.excluir.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, excluir/ }))
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' })).toBeInTheDocument()
  })

  it('O07 · resposta perdida e o banco excluiu: confere no banco e diz', async () => {
    rpc.excluir.mockImplementation(async (a: { p_id: string }) => {
      banco = banco.filter((e) => e.id !== a.p_id)
      throw SEM_CONEXAO
    })
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, excluir/ }))
    expect(await screen.findByText('Compromisso excluído: Pagamento de comissões (conferido no banco)')).toBeInTheDocument()
  })

  it('O07 · resposta perdida e o compromisso continua no banco: diz que não excluiu', async () => {
    rpc.excluir.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPergunta()
    fireEvent.click(within(j).getByRole('button', { name: /Sim, excluir/ }))
    expect(await screen.findByText('A conexão falhou e o compromisso não foi excluído. Pode excluir de novo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' })).toBeInTheDocument()
  })

  it('O07 · resposta perdida e a releitura também falhou: não afirma nada', async () => {
    rpc.excluir.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPergunta()
    rpc.agenda.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(within(j).getByRole('button', { name: /Sim, excluir/ }))
    expect(await screen.findByText(/Sem resposta do servidor\. Não foi possível confirmar se foi gravado/)).toBeInTheDocument()
    expect(screen.queryByText(/Compromisso excluído/)).not.toBeInTheDocument()
  })
})

describe('O07 · acesso', () => {
  it('O07 · sem loja.painel não abre e não lê nada', async () => {
    montarDonos(<Agenda />, { url: URL, permissoes: ['loja.pedidos'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.agenda).not.toHaveBeenCalled()
  })

  it('O07 · anônimo vai para a entrada dos donos', async () => {
    montarDonos(<Agenda />, { url: URL, logado: false })
    expect(await screen.findByText('tela de entrar')).toBeInTheDocument()
    expect(rpc.agenda).not.toHaveBeenCalled()
  })
})

describe('O07 · regras da agenda', () => {
  it('gradeDoMes: semanas inteiras de domingo a sábado (5 linhas em novembro de 2026, 6 em agosto de 2026, 4 em fevereiro de 2026)', () => {
    const nov = gradeDoMes('2026-11')
    expect(nov).toMatchObject({ de: '2026-11-01', ate: '2026-12-05' })
    expect(nov.celulas).toHaveLength(35)
    expect(nov.celulas.filter((c) => c.doMes)).toHaveLength(30)
    const ago = gradeDoMes('2026-08')
    expect(ago).toMatchObject({ de: '2026-07-26', ate: '2026-09-05' })
    expect(ago.celulas).toHaveLength(42)
    const fev = gradeDoMes('2026-02')
    expect(fev).toMatchObject({ de: '2026-02-01', ate: '2026-02-28' })
    expect(fev.celulas).toHaveLength(28)
    expect(gradeDoMes('2028-02').celulas.filter((c) => c.doMes)).toHaveLength(29) // bissexto
  })

  it('somarMeses: vira o ano nos dois sentidos', () => {
    expect(somarMeses('2026-11', 1)).toBe('2026-12')
    expect(somarMeses('2026-12', 1)).toBe('2027-01')
    expect(somarMeses('2026-01', -1)).toBe('2025-12')
    expect(somarMeses('2026-03', -14)).toBe('2025-01')
  })

  it('diaValido e horaValida', () => {
    expect(diaValido('2026-11-30')).toBe(true)
    expect(diaValido('2026-02-29')).toBe(false)
    expect(diaValido('2026-13-01')).toBe(false)
    expect(diaValido('')).toBe(false)
    expect(diaValido('30/11/2026')).toBe(false)
    expect(horaValida('')).toBe(true)
    expect(horaValida('08:30')).toBe(true)
    expect(horaValida('23:59')).toBe(true)
    expect(horaValida('24:00')).toBe(false)
    expect(horaValida('8:30')).toBe(false)
    expect(horaValida('12:60')).toBe(false)
  })

  it('validarAgenda: aceita hora com segundos, null ou ausente; recusa o que não é lista ou não tem data', () => {
    const e = { id: 'a', titulo: 'x', tipo: 'reuniao', loja: 'ALL', data: '2026-11-30' }
    expect(validarAgenda([{ ...e, hora: '08:30:00', responsavel: 'Todos' }])).toEqual([{ ...e, hora: '08:30:00', responsavel: 'Todos' }])
    expect(validarAgenda([e])).toEqual([{ ...e, hora: null, responsavel: null }])
    expect(validarAgenda([])).toEqual([])
    expect(() => validarAgenda(null)).toThrow('agenda incompleta')
    expect(() => validarAgenda([{ ...e, data: '30/11' }])).toThrow('agenda incompleta')
    expect(() => validarAgenda([{ ...e, hora: 830 }])).toThrow('agenda incompleta')
    expect(() => validarAgenda([null])).toThrow('agenda incompleta')
  })

  it('ordenarDoDia e agruparPorDia: sem hora primeiro, depois pela hora e pelo título', () => {
    const base = { tipo: 'reuniao', loja: 'ALL', data: '2026-11-30', responsavel: null }
    const lista: CompromissoAgenda[] = [
      { ...base, id: '1', titulo: 'B', hora: '17:00:00' },
      { ...base, id: '2', titulo: 'A', hora: '08:30:00' },
      { ...base, id: '3', titulo: 'Dia todo', hora: null },
      { ...base, id: '4', titulo: 'A', hora: '17:00:00' },
    ]
    expect(ordenarDoDia(lista).map((e) => e.id)).toEqual(['3', '2', '4', '1'])
    expect(agruparPorDia([...lista, { ...base, id: '5', titulo: 'Outro dia', hora: null, data: '2026-12-01' }]).get('2026-11-30')?.map((e) => e.id)).toEqual(['3', '2', '4', '1'])
  })

  it('rotuloDaLoja', () => {
    expect(rotuloDaLoja('ALL')).toBe('Duas lojas')
    expect(rotuloDaLoja('LEM')).toBe('Loja LEM')
  })

  const dados: DadosCompromisso = { titulo: 'Inventário', tipo: 'campanha', data: '2026-11-30', hora: '14:30', loja: 'PNZ', responsavel: 'Bia' }
  const igual: CompromissoAgenda = { id: 'n', titulo: 'Inventário', tipo: 'campanha', data: '2026-11-30', hora: '14:30:00', loja: 'PNZ', responsavel: 'Bia' }

  it('conferirNovo: gravou se há mais iguais do que antes; compromisso igual que já existia não prova nada', () => {
    expect(conferirNovo(dados, [], [igual])).toBe('gravado')
    expect(conferirNovo(dados, [igual], [igual])).toBe('nao_gravou')
    expect(conferirNovo(dados, [igual], [igual, { ...igual, id: 'o' }])).toBe('gravado')
    expect(conferirNovo(dados, [], [{ ...igual, hora: null }])).toBe('nao_gravou')
    expect(conferirNovo(dados, [], [{ ...igual, loja: 'LEM' }])).toBe('nao_gravou')
    expect(conferirNovo(dados, [], null)).toBe('indefinida')
    expect(conferirNovo({ ...dados, hora: '', responsavel: '' }, [], [{ ...igual, hora: null, responsavel: null }])).toBe('gravado')
  })

  it('conferirExclusao: sumiu do dia, continua ou não deu para ler', () => {
    expect(conferirExclusao('n', [])).toBe('excluido')
    expect(conferirExclusao('n', [igual])).toBe('nao_excluiu')
    expect(conferirExclusao('n', null)).toBe('indefinida')
  })
})
