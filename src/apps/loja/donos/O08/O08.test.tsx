import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ ajustes: vi.fn(), bairro: vi.fn(), financeiro: vi.fn(), pedidos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const ex = (await import('../_comum/exemplos-rpc')).rpcDonosExemplo()
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return {
    ...(await original<object>()),
    salvarAjustesLoja: rpc.ajustes,
    salvarBairroEntrega: rpc.bairro,
    donosFinanceiro: rpc.financeiro,
    donosPedidos: rpc.pedidos,
  }
})
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))

import { ErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { bairrosExemplo, configLojaExemplo, rpcDonosExemplo } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import {
  conferirAjustes,
  conferirBairro,
  formatarHora,
  lerPercentualEntre,
  lerTaxa,
  opcoesDeHora,
  percentualParaCampo,
  taxaParaCampo,
  validarBairros,
  validarConfig,
  type Bairro,
  type ConfigLoja,
} from './ajustes'
import Ajustes from './Tela'
import rota from './rota'

const URL = '/loja/donos/ajustes'
const SEM_CONEXAO = new ErroRpc('sem_conexao', 'Sem conexão com o servidor')

/** O que está "no banco" neste teste, por loja (o id da loja é o da sessão de teste). */
type Linha = Record<string, unknown>
const bd = {
  config: {} as Record<string, Linha>,
  bairros: {} as Record<string, Bairro[]>,
  /** Leitura que falha (a próxima chamada e as seguintes). */
  falhar: false,
  /** Resposta crua no lugar da leitura de loja_config. */
  configCrua: undefined as unknown,
  consultas: [] as { tabela: string; colunas: string; filtros: Record<string, string>; ordem?: string }[],
}
const SIGLA = { 'loja-pnz': 'PNZ', 'loja-lem': 'LEM' } as Record<string, string>

function falsoFrom(tabela: string) {
  const consulta = { tabela, colunas: '', filtros: {} as Record<string, string>, ordem: undefined as string | undefined }
  const q = {
    select: (colunas: string) => {
      consulta.colunas = colunas
      return q
    },
    eq: (coluna: string, valor: string) => {
      consulta.filtros[coluna] = valor
      return q
    },
    order: (coluna: string) => {
      consulta.ordem = coluna
      return q
    },
    then: (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) => {
      bd.consultas.push(consulta)
      const sigla = SIGLA[consulta.filtros.loja_id]
      let resposta: { data: unknown; error: unknown }
      if (bd.falhar) resposta = { data: null, error: { code: '', message: 'Failed to fetch' } }
      else if (tabela === 'loja_config') resposta = { data: bd.configCrua !== undefined ? bd.configCrua : [bd.config[sigla]], error: null }
      else resposta = { data: [...bd.bairros[sigla]].sort((a, b) => a.nome.localeCompare(b.nome)), error: null }
      return Promise.resolve(resposta).then(ok, erro)
    },
  }
  return q
}

const abrirRaw = (o: Partial<Parameters<typeof montarDonos>[1]> = {}) => montarDonos(<Ajustes />, { url: URL, ...o })
async function abrir(o: Partial<Parameters<typeof montarDonos>[1]> = {}) {
  const r = abrirRaw(o)
  await screen.findByRole('heading', { level: 1, name: 'Ajustes' })
  await screen.findByRole('form', { name: 'Comissão e custos' })
  return r
}
const comissao = () => within(screen.getByRole('form', { name: 'Comissão e custos' }))
const vitrine = () => within(screen.getByRole('form', { name: 'Vitrine e entrega' }))
const bairrosLista = () => within(screen.getByRole('list', { name: 'Bairros atendidos' }))
const novoBairro = () => within(screen.getByRole('form', { name: 'Novo bairro' }))

const aplicar = (sigla: string, dados: Linha) => {
  bd.config[sigla] = { ...bd.config[sigla], ...dados }
}

beforeEach(() => {
  const ex = rpcDonosExemplo()
  bd.config = { PNZ: configLojaExemplo('PNZ'), LEM: configLojaExemplo('LEM') }
  bd.bairros = { PNZ: bairrosExemplo('PNZ'), LEM: bairrosExemplo('LEM') }
  bd.falhar = false
  bd.configCrua = undefined
  bd.consultas = []
  vi.spyOn(supabase, 'from').mockImplementation(falsoFrom as never)
  rpc.ajustes.mockReset().mockImplementation(async (a: { p_loja: string; p_dados: Linha }) => {
    aplicar(a.p_loja, a.p_dados)
  })
  rpc.bairro.mockReset().mockImplementation(async (a: { p_id: string | null; p_loja: string; p_nome: string; p_taxa: number; p_ativo: boolean }) => {
    const lista = bd.bairros[a.p_loja]
    const id = a.p_id ?? `b-novo-${lista.length + 1}`
    const linha = { id, nome: a.p_nome, taxa: a.p_taxa, ativo: a.p_ativo, provisorio: false }
    bd.bairros[a.p_loja] = a.p_id ? lista.map((b) => (b.id === id ? { ...b, ...linha, provisorio: b.provisorio } : b)) : [...lista, linha]
    return id
  })
  rpc.financeiro.mockReset().mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
})

describe('O08 · Ajustes', () => {
  it('O08 · rota /loja/donos/ajustes pede loja.painel', () => {
    expect(rota).toMatchObject({ codigo: 'O08', app: 'loja', caminho: 'donos/ajustes', permissao: 'loja.painel' })
  })

  it('O08 · mostra os valores do banco da loja (comissão, margem, Pix, 3 por 2, prazo, horários e bairros)', async () => {
    await abrir()
    expect(comissao().getByLabelText('Comissão dos colaboradores')).toHaveValue('5')
    expect(comissao().getByLabelText('Margem bruta média estimada')).toHaveValue('45')
    expect(vitrine().getByLabelText('Desconto no Pix')).toHaveValue('5')
    expect(vitrine().getByRole('switch', { name: /Promoção 3 por 2/ })).toHaveAttribute('aria-checked', 'true')
    expect(vitrine().getByLabelText('Prazo de entrega')).toHaveValue('20 a 60 min')
    const semana = within(vitrine().getByRole('group', { name: 'Segunda a sábado' }))
    expect(semana.getByLabelText('Abre')).toHaveValue('8')
    expect(semana.getByLabelText('Fecha')).toHaveValue('23')
    expect(within(vitrine().getByRole('group', { name: 'Domingo' })).getByLabelText('Abre')).toHaveValue('10')
    expect(bairrosLista().getAllByRole('listitem')).toHaveLength(9)
    expect(bairrosLista().getByText('Centro')).toBeInTheDocument()
    expect(screen.getByText('9 de 9 ativos')).toBeInTheDocument()
  })

  it('O08 · lê as tabelas da loja escolhida: colunas, filtro pela loja e bairros em ordem de nome', async () => {
    await abrir()
    const config = bd.consultas.find((c) => c.tabela === 'loja_config')
    expect(config).toMatchObject({ filtros: { loja_id: 'loja-pnz' } })
    expect(config?.colunas).toContain('margem_estimada_pct')
    expect(bd.consultas.find((c) => c.tabela === 'bairros_entrega')).toMatchObject({ filtros: { loja_id: 'loja-pnz' }, ordem: 'nome' })
  })

  it('O08 · o aviso de provisório só aparece quando o banco marca a loja ou o bairro como provisório', async () => {
    await abrir()
    expect(screen.getByText(/Estes valores vieram do protótipo/)).toBeInTheDocument()
    expect(screen.getByText(/As taxas marcadas como provisórias/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    await screen.findByText('Nenhum bairro cadastrado para esta loja.')
    expect(screen.queryByText(/Estes valores vieram do protótipo/)).not.toBeInTheDocument()
    expect(screen.queryByText(/As taxas marcadas como provisórias/)).not.toBeInTheDocument()
  })

  it('O08 · trocar de loja lê a outra e mostra os valores dela', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    await waitFor(() => expect(vitrine().getByLabelText('Prazo de entrega')).toHaveValue('no mesmo dia'))
    expect(within(vitrine().getByRole('group', { name: 'Segunda a sábado' })).getByLabelText('Fecha')).toHaveValue('24')
    expect(screen.getByText('Nenhum bairro cadastrado para esta loja.')).toBeInTheDocument()
    expect(bd.consultas.some((c) => c.filtros.loja_id === 'loja-lem')).toBe(true)
  })

  it('O08 · a loja da URL abre direto; quem vê uma loja só não escolhe e grava na dela', async () => {
    await abrir({ url: `${URL}?loja=lem` })
    expect(screen.getByRole('button', { name: 'LEM' })).toHaveAttribute('aria-pressed', 'true')
    expect(vitrine().getByLabelText('Prazo de entrega')).toHaveValue('no mesmo dia')
  })

  it('O08 · quem vê uma loja só não tem o seletor de loja', async () => {
    await abrir({ umaLoja: true })
    expect(screen.queryByRole('group', { name: 'Loja' })).not.toBeInTheDocument()
    expect(bd.consultas.every((c) => c.filtros.loja_id === 'loja-pnz')).toBe(true)
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '7' } })
    fireEvent.click(comissao().getByRole('button', { name: 'Salvar ajustes' }))
    await waitFor(() => expect(rpc.ajustes).toHaveBeenCalledWith({ p_loja: 'PNZ', p_dados: { comissao_pct: 7, margem_estimada_pct: 45 } }))
  })

  it('O08 · "Duas lojas" da URL (ou uma loja que não é sua) vira a primeira loja que a pessoa vê', async () => {
    await abrir({ url: `${URL}?loja=ALL` })
    expect(screen.getByRole('button', { name: 'PNZ' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Duas lojas' })).not.toBeInTheDocument()
  })

  it('O08 · sem loja.painel não abre e não lê nada', async () => {
    abrirRaw({ permissoes: ['loja.pedidos'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(bd.consultas).toHaveLength(0)
  })

  it('O08 · anônimo vai para a entrada dos donos', async () => {
    abrirRaw({ logado: false })
    expect(await screen.findByText('tela de entrar')).toBeInTheDocument()
    expect(bd.consultas).toHaveLength(0)
  })
})

describe('O08 · leitura com erro nunca vira valor', () => {
  it('O08 · falha ao ler: erro com "Tentar de novo" e nenhum campo, nem zero nem valor de exemplo', async () => {
    bd.falhar = true
    abrirRaw()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.queryByRole('form', { name: 'Comissão e custos' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Comissão dos colaboradores')).not.toBeInTheDocument()
    bd.falhar = false
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('form', { name: 'Comissão e custos' })).toBeInTheDocument()
    expect(comissao().getByLabelText('Comissão dos colaboradores')).toHaveValue('5')
  })

  it('O08 · loja_config sem a linha, com duas ou com campo que não é número é erro de leitura', async () => {
    bd.configCrua = []
    abrirRaw()
    expect(await screen.findByRole('alert')).toHaveTextContent('ajustes da loja incompletos')
    expect(screen.queryByLabelText('Comissão dos colaboradores')).not.toBeInTheDocument()
  })

  it('O08 · horário que não é [abre, fecha] é erro de leitura', async () => {
    bd.configCrua = [{ ...configLojaExemplo('PNZ'), horarios: { semana: [8], domingo: [10, 22] } }]
    abrirRaw()
    expect(await screen.findByRole('alert')).toHaveTextContent('ajustes da loja incompletos')
  })

  it('O08 · a troca de loja que falha não deixa a outra loja na tela (gravar mexeria na loja errada)', async () => {
    await abrir()
    bd.falhar = true
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.queryByRole('form', { name: 'Comissão e custos' })).not.toBeInTheDocument()
  })
})

describe('O08 · comissão e custos', () => {
  const salvar = () => fireEvent.click(comissao().getByRole('button', { name: 'Salvar ajustes' }))

  it('O08 · grava comissão e margem para a loja pela RPC e lê o banco de novo', async () => {
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    fireEvent.change(comissao().getByLabelText('Margem bruta média estimada'), { target: { value: '47,5' } })
    const antes = bd.consultas.length
    salvar()
    expect(await comissao().findByText('Ajustes salvos para a loja PNZ')).toBeInTheDocument()
    expect(rpc.ajustes).toHaveBeenCalledWith({ p_loja: 'PNZ', p_dados: { comissao_pct: 6, margem_estimada_pct: 47.5 } })
    await waitFor(() => expect(bd.consultas.length).toBeGreaterThan(antes))
    await waitFor(() => expect(comissao().getByLabelText('Margem bruta média estimada')).toHaveValue('47,5'))
  })

  it('O08 · comissão fora de 0 a 50, margem fora de 1 a 99 ou texto não chamam a RPC', async () => {
    await abrir()
    for (const [c, m] of [
      ['51', '45'],
      ['-1', '45'],
      ['abc', '45'],
      ['5', '100'],
      ['5', '0'],
      ['5', ''],
    ]) {
      fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: c } })
      fireEvent.change(comissao().getByLabelText('Margem bruta média estimada'), { target: { value: m } })
      salvar()
      expect(await comissao().findByRole('alert')).toHaveTextContent('Use comissão entre 0 e 50% e margem entre 1 e 99%')
    }
    expect(rpc.ajustes).not.toHaveBeenCalled()
    expect(comissao().getByLabelText('Margem bruta média estimada')).toHaveAttribute('aria-invalid', 'true')
  })

  it('O08 · aceita os limites (0% e 50% de comissão, 1% e 99% de margem)', async () => {
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '0' } })
    fireEvent.change(comissao().getByLabelText('Margem bruta média estimada'), { target: { value: '99' } })
    salvar()
    await waitFor(() => expect(rpc.ajustes).toHaveBeenCalledWith({ p_loja: 'PNZ', p_dados: { comissao_pct: 0, margem_estimada_pct: 99 } }))
  })

  it('O08 · sem mudar nada, não chama a RPC', async () => {
    await abrir()
    salvar()
    expect(await comissao().findByText('Nenhuma alteração para salvar.')).toBeInTheDocument()
    expect(rpc.ajustes).not.toHaveBeenCalled()
  })

  it('O08 · dois cliques seguidos gravam uma vez só', async () => {
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    const form = screen.getByRole('form', { name: 'Comissão e custos' })
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)
    await comissao().findByText('Ajustes salvos para a loja PNZ')
    expect(rpc.ajustes).toHaveBeenCalledTimes(1)
  })

  it('O08 · recusa do banco aparece e os campos continuam como estavam', async () => {
    rpc.ajustes.mockRejectedValue(new ErroRpc('valor_fora_do_limite', 'Valor fora do limite (comissão até 50%, Pix até 30%)'))
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    salvar()
    expect(await comissao().findByRole('alert')).toHaveTextContent('Valor fora do limite')
    expect(comissao().getByLabelText('Comissão dos colaboradores')).toHaveValue('6')
  })

  it('O08 · resposta perdida e o banco gravou: confere e diz "conferido no banco"', async () => {
    rpc.ajustes.mockImplementation(async (a: { p_loja: string; p_dados: Linha }) => {
      aplicar(a.p_loja, a.p_dados)
      throw SEM_CONEXAO
    })
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    salvar()
    expect(await comissao().findByText('Ajustes salvos para a loja PNZ (conferido no banco)')).toBeInTheDocument()
  })

  it('O08 · resposta perdida e o banco não gravou: diz que o banco continua diferente', async () => {
    rpc.ajustes.mockRejectedValue(SEM_CONEXAO)
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    salvar()
    expect(await comissao().findByRole('alert')).toHaveTextContent('o banco continua com valores diferentes dos enviados')
  })

  it('O08 · resposta perdida e a releitura também falhou: não afirma nada', async () => {
    rpc.ajustes.mockImplementation(async () => {
      bd.falhar = true
      throw SEM_CONEXAO
    })
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '6' } })
    salvar()
    expect(await comissao().findByRole('alert')).toHaveTextContent('não foi possível confirmar se foi gravado')
    expect(comissao().queryByText(/Ajustes salvos/)).not.toBeInTheDocument()
  })
})

describe('O08 · vitrine e entrega', () => {
  const salvar = () => fireEvent.click(vitrine().getByRole('button', { name: 'Salvar ajustes' }))
  const horario = (grupo: string, qual: 'Abre' | 'Fecha') => within(vitrine().getByRole('group', { name: grupo })).getByLabelText(qual)

  it('O08 · grava Pix, 3 por 2, prazo e horários juntos', async () => {
    await abrir()
    fireEvent.change(vitrine().getByLabelText('Desconto no Pix'), { target: { value: '7,5' } })
    fireEvent.click(vitrine().getByRole('switch', { name: /Promoção 3 por 2/ }))
    fireEvent.change(vitrine().getByLabelText('Prazo de entrega'), { target: { value: '  30 a 70 min ' } })
    fireEvent.change(horario('Segunda a sábado', 'Fecha'), { target: { value: '22.5' } })
    fireEvent.change(horario('Domingo', 'Abre'), { target: { value: '11' } })
    salvar()
    expect(await vitrine().findByText('Vitrine e entrega salvos para a loja PNZ')).toBeInTheDocument()
    expect(rpc.ajustes).toHaveBeenCalledWith({
      p_loja: 'PNZ',
      p_dados: { desconto_pix_pct: 7.5, promo_3por2: false, horarios: { semana: [8, 22.5], domingo: [11, 22] }, eta: '30 a 70 min' },
    })
  })

  it('O08 · o que já existia em horarios (outras chaves) vai junto, porque o banco troca o objeto inteiro', async () => {
    bd.config.PNZ = { ...bd.config.PNZ, horarios: { semana: [8, 23], domingo: [10, 22], feriado: [9, 13] } }
    await abrir()
    fireEvent.change(horario('Domingo', 'Fecha'), { target: { value: '21' } })
    salvar()
    await waitFor(() =>
      expect(rpc.ajustes).toHaveBeenCalledWith({
        p_loja: 'PNZ',
        p_dados: expect.objectContaining({ horarios: { semana: [8, 23], domingo: [10, 21], feriado: [9, 13] } }),
      }),
    )
  })

  it('O08 · prazo vazio apaga o prazo (null)', async () => {
    await abrir()
    fireEvent.change(vitrine().getByLabelText('Prazo de entrega'), { target: { value: '   ' } })
    salvar()
    await waitFor(() => expect(rpc.ajustes).toHaveBeenCalledWith({ p_loja: 'PNZ', p_dados: expect.objectContaining({ eta: null }) }))
  })

  it('O08 · loja sem prazo no banco mostra o campo vazio, não um prazo inventado', async () => {
    bd.config.PNZ = { ...bd.config.PNZ, eta: null }
    await abrir()
    expect(vitrine().getByLabelText('Prazo de entrega')).toHaveValue('')
  })

  it('O08 · Pix acima de 30% não grava', async () => {
    await abrir()
    fireEvent.change(vitrine().getByLabelText('Desconto no Pix'), { target: { value: '31' } })
    salvar()
    expect(await vitrine().findByRole('alert')).toHaveTextContent('Use um desconto no Pix entre 0 e 30%.')
    expect(vitrine().getByLabelText('Desconto no Pix')).toHaveAttribute('aria-invalid', 'true')
    expect(rpc.ajustes).not.toHaveBeenCalled()
  })

  it('O08 · fechar antes ou na hora de abrir não grava', async () => {
    await abrir()
    fireEvent.change(horario('Domingo', 'Fecha'), { target: { value: '10' } })
    salvar()
    expect(await vitrine().findByRole('alert')).toHaveTextContent('O horário de fechar precisa ser depois do de abrir, em cada dia.')
    expect(rpc.ajustes).not.toHaveBeenCalled()
  })

  it('O08 · horário do banco fora da meia hora continua aparecendo (não vira outro horário sem querer)', async () => {
    bd.config.PNZ = { ...bd.config.PNZ, horarios: { semana: [8, 22.25], domingo: [10, 22] } }
    await abrir()
    expect(horario('Segunda a sábado', 'Fecha')).toHaveValue('22.25')
    expect(within(horario('Segunda a sábado', 'Fecha')).getByRole('option', { name: '22:15' })).toBeInTheDocument()
    fireEvent.change(vitrine().getByLabelText('Desconto no Pix'), { target: { value: '6' } })
    salvar()
    await waitFor(() => expect(rpc.ajustes).toHaveBeenCalledWith({ p_loja: 'PNZ', p_dados: expect.objectContaining({ horarios: { semana: [8, 22.25], domingo: [10, 22] } }) }))
  })

  it('O08 · sem mudar nada, não chama a RPC', async () => {
    await abrir()
    salvar()
    expect(await vitrine().findByText('Nenhuma alteração para salvar.')).toBeInTheDocument()
    expect(rpc.ajustes).not.toHaveBeenCalled()
  })

  it('O08 · resposta perdida e o banco gravou: confere nos horários também', async () => {
    rpc.ajustes.mockImplementation(async (a: { p_loja: string; p_dados: Linha }) => {
      aplicar(a.p_loja, a.p_dados)
      throw SEM_CONEXAO
    })
    await abrir()
    fireEvent.change(horario('Domingo', 'Fecha'), { target: { value: '21' } })
    salvar()
    expect(await vitrine().findByText('Vitrine e entrega salvos para a loja PNZ (conferido no banco)')).toBeInTheDocument()
  })

  it('O08 · o que foi digitado no cartão da comissão não se perde quando o cartão da vitrine grava', async () => {
    await abrir()
    fireEvent.change(comissao().getByLabelText('Comissão dos colaboradores'), { target: { value: '9' } })
    fireEvent.change(vitrine().getByLabelText('Desconto no Pix'), { target: { value: '6' } })
    salvar()
    await vitrine().findByText('Vitrine e entrega salvos para a loja PNZ')
    await waitFor(() => expect(bd.consultas.filter((c) => c.tabela === 'loja_config').length).toBeGreaterThan(1))
    expect(comissao().getByLabelText('Comissão dos colaboradores')).toHaveValue('9')
  })
})

describe('O08 · bairros', () => {
  it('O08 · cadastra o bairro com nome e taxa, pela RPC, e ele entra na lista', async () => {
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: '  Vila Nova ' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '6,5' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Bairro cadastrado: Vila Nova, R$ 6,50')).toBeInTheDocument()
    expect(rpc.bairro).toHaveBeenCalledWith({ p_id: null, p_loja: 'PNZ', p_nome: 'Vila Nova', p_taxa: 6.5, p_ativo: true })
    await waitFor(() => expect(bairrosLista().getByText('Vila Nova')).toBeInTheDocument())
    expect(novoBairro().getByLabelText('Novo bairro')).toHaveValue('')
  })

  it('O08 · taxa zero vale (entrega grátis); sem taxa ou sem nome não chamam a RPC', async () => {
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Retirada combinada' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Informe a taxa de entrega (use 0 para entrega grátis).')).toBeInTheDocument()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: '  ' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '5' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Informe o nome do bairro.')).toBeInTheDocument()
    expect(rpc.bairro).not.toHaveBeenCalled()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Retirada combinada' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '0' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    await waitFor(() => expect(rpc.bairro).toHaveBeenCalledWith({ p_id: null, p_loja: 'PNZ', p_nome: 'Retirada combinada', p_taxa: 0, p_ativo: true }))
    await waitFor(() => expect(bairrosLista().getByText('Entrega grátis')).toBeInTheDocument())
  })

  it('O08 · nome que já existe (mesmo com outra caixa) é recusado antes de chamar a RPC', async () => {
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'centro' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '5' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Já existe o bairro centro nesta loja.')).toBeInTheDocument()
    expect(rpc.bairro).not.toHaveBeenCalled()
  })

  it('O08 · o banco recusa nome repetido (outro aparelho): a mensagem diz o bairro', async () => {
    rpc.bairro.mockRejectedValue(new ErroRpc('repetido', 'Já existe um registro com esses dados'))
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Vila Nova' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '5' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Já existe o bairro Vila Nova nesta loja.')).toBeInTheDocument()
    expect(novoBairro().getByLabelText('Novo bairro')).toHaveValue('Vila Nova')
  })

  it('O08 · dois cliques seguidos cadastram uma vez só', async () => {
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Vila Nova' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '6' } })
    const form = screen.getByRole('form', { name: 'Novo bairro' })
    fireEvent.submit(form)
    fireEvent.submit(form)
    await screen.findByText(/Bairro cadastrado: Vila Nova/)
    expect(rpc.bairro).toHaveBeenCalledTimes(1)
  })

  it('O08 · pausar manda ativo falso com o mesmo nome e taxa; reativar volta', async () => {
    await abrir()
    fireEvent.click(bairrosLista().getByRole('switch', { name: /Atende o bairro Centro/ }))
    expect(await screen.findByText('Centro pausado: a vitrine não entrega mais nesse bairro')).toBeInTheDocument()
    expect(rpc.bairro).toHaveBeenCalledWith({ p_id: 'b-2', p_loja: 'PNZ', p_nome: 'Centro', p_taxa: 5, p_ativo: false })
    await waitFor(() => expect(bairrosLista().getByRole('switch', { name: /Atende o bairro Centro/ })).toHaveAttribute('aria-checked', 'false'))
    expect(screen.getByText('8 de 9 ativos')).toBeInTheDocument()
    fireEvent.click(bairrosLista().getByRole('switch', { name: /Atende o bairro Centro/ }))
    expect(await screen.findByText('Centro reativado')).toBeInTheDocument()
    expect(rpc.bairro).toHaveBeenLastCalledWith({ p_id: 'b-2', p_loja: 'PNZ', p_nome: 'Centro', p_taxa: 5, p_ativo: true })
  })

  it('O08 · edita nome e taxa; sem mudar nada só fecha; Cancelar não grava', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar o bairro Dom Avelar' }))
    const f = () => within(screen.getByRole('form', { name: 'Editar o bairro Dom Avelar' }))
    fireEvent.click(f().getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('form', { name: 'Editar o bairro Dom Avelar' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Editar o bairro Dom Avelar' }))
    fireEvent.click(f().getByRole('button', { name: 'Salvar bairro' }))
    expect(screen.queryByRole('form', { name: 'Editar o bairro Dom Avelar' })).not.toBeInTheDocument()
    expect(rpc.bairro).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Editar o bairro Dom Avelar' }))
    fireEvent.change(f().getByLabelText('Nome do bairro'), { target: { value: 'Dom Avelar II' } })
    fireEvent.change(f().getByLabelText('Taxa (R$)'), { target: { value: '10' } })
    fireEvent.click(f().getByRole('button', { name: 'Salvar bairro' }))
    expect(await screen.findByText('Bairro atualizado: Dom Avelar II, R$ 10,00')).toBeInTheDocument()
    expect(rpc.bairro).toHaveBeenCalledWith({ p_id: 'b-4', p_loja: 'PNZ', p_nome: 'Dom Avelar II', p_taxa: 10, p_ativo: true })
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar o bairro Dom Avelar' })).not.toBeInTheDocument())
  })

  it('O08 · editar para o nome de outro bairro é recusado antes de chamar a RPC', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar o bairro Dom Avelar' }))
    const f = within(screen.getByRole('form', { name: 'Editar o bairro Dom Avelar' }))
    fireEvent.change(f.getByLabelText('Nome do bairro'), { target: { value: 'centro' } })
    fireEvent.click(f.getByRole('button', { name: 'Salvar bairro' }))
    expect(await screen.findByText('Já existe o bairro centro nesta loja.')).toBeInTheDocument()
    expect(rpc.bairro).not.toHaveBeenCalled()
  })

  it('O08 · resposta perdida e o banco gravou: confere na lista e diz "conferido no banco"', async () => {
    rpc.bairro.mockImplementation(async (a: { p_id: string | null; p_loja: string; p_nome: string; p_taxa: number; p_ativo: boolean }) => {
      bd.bairros[a.p_loja] = [...bd.bairros[a.p_loja], { id: 'b-novo', nome: a.p_nome, taxa: a.p_taxa, ativo: a.p_ativo, provisorio: false }]
      throw SEM_CONEXAO
    })
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Vila Nova' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '6' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Bairro cadastrado: Vila Nova, R$ 6,00 (conferido no banco)')).toBeInTheDocument()
    expect(rpc.bairro).toHaveBeenCalledTimes(1)
  })

  it('O08 · resposta perdida e o banco não gravou: diz que não gravou e deixa tentar de novo', async () => {
    rpc.bairro.mockRejectedValueOnce(SEM_CONEXAO)
    await abrir()
    fireEvent.change(novoBairro().getByLabelText('Novo bairro'), { target: { value: 'Vila Nova' } })
    fireEvent.change(novoBairro().getByLabelText('Taxa (R$)'), { target: { value: '6' } })
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('A conexão falhou e o bairro não foi gravado. Pode tentar de novo.')).toBeInTheDocument()
    expect(novoBairro().getByLabelText('Novo bairro')).toHaveValue('Vila Nova')
    fireEvent.click(novoBairro().getByRole('button', { name: 'Adicionar bairro' }))
    expect(await screen.findByText('Bairro cadastrado: Vila Nova, R$ 6,00')).toBeInTheDocument()
  })

  it('O08 · resposta perdida e a releitura também falhou: não afirma que gravou', async () => {
    rpc.bairro.mockImplementation(async () => {
      bd.falhar = true
      throw SEM_CONEXAO
    })
    await abrir()
    fireEvent.click(bairrosLista().getByRole('switch', { name: /Atende o bairro Centro/ }))
    expect(await screen.findByText(/Sem resposta do servidor\. Atualizei a lista para você conferir/)).toBeInTheDocument()
    expect(screen.queryByText(/pausado: a vitrine/)).not.toBeInTheDocument()
  })

  it('O08 · loja sem bairros diz isso, e o aviso de provisório não aparece', async () => {
    await abrir({ url: `${URL}?loja=lem` })
    expect(screen.getByText('Nenhum bairro cadastrado para esta loja.')).toBeInTheDocument()
    expect(screen.queryByText(/As taxas marcadas como provisórias/)).not.toBeInTheDocument()
  })
})

describe('O08 · regras dos ajustes', () => {
  const linha = { comissao_pct: 5, margem_estimada_pct: 45, desconto_pix_pct: 5, promo_3por2: true, horarios: { semana: [8, 23], domingo: [10, 22] }, eta: '20 a 60 min', provisorio: false }

  it('validarConfig: aceita números e texto numérico (numeric do banco); recusa o que não é uma linha completa', () => {
    expect(validarConfig([linha])).toMatchObject({ comissao_pct: 5, horarios: { semana: [8, 23], domingo: [10, 22] }, eta: '20 a 60 min', provisorio: false })
    expect(validarConfig([{ ...linha, comissao_pct: '5.50', eta: null }])).toMatchObject({ comissao_pct: 5.5, eta: null })
    expect(validarConfig([{ ...linha, horarios: { semana: [8, 24], domingo: [10, 22], feriado: [9, 13] } }]).horarios).toEqual({ semana: [8, 24], domingo: [10, 22], feriado: [9, 13] })
    expect(() => validarConfig([])).toThrow('incompletos')
    expect(() => validarConfig([linha, linha])).toThrow('incompletos')
    expect(() => validarConfig(null)).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, comissao_pct: null }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, desconto_pix_pct: 'x' }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, promo_3por2: 'sim' }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, provisorio: undefined }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, horarios: null }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, horarios: { semana: [8, 23] } }])).toThrow('incompletos')
    expect(() => validarConfig([{ ...linha, eta: 30 }])).toThrow('incompletos')
  })

  it('validarBairros: lista de bairros com taxa de número; taxa negativa ou texto é erro', () => {
    const b = { id: 'b-1', nome: 'Centro', taxa: '5.00', ativo: true, provisorio: false }
    expect(validarBairros([b])).toEqual([{ id: 'b-1', nome: 'Centro', taxa: 5, ativo: true, provisorio: false }])
    expect(validarBairros([])).toEqual([])
    expect(() => validarBairros(null)).toThrow('incompletos')
    expect(() => validarBairros([{ ...b, taxa: -1 }])).toThrow('incompletos')
    expect(() => validarBairros([{ ...b, taxa: 'cinco' }])).toThrow('incompletos')
    expect(() => validarBairros([{ ...b, ativo: 1 }])).toThrow('incompletos')
    expect(() => validarBairros([null])).toThrow('incompletos')
  })

  it('lerPercentualEntre: vírgula, ponto, %, até duas casas e os limites', () => {
    expect(lerPercentualEntre('5', 0, 50)).toBe(5)
    expect(lerPercentualEntre(' 7,5 % ', 0, 50)).toBe(7.5)
    expect(lerPercentualEntre('12.25', 0, 50)).toBe(12.25)
    expect(lerPercentualEntre('0', 0, 50)).toBe(0)
    expect(lerPercentualEntre('50', 0, 50)).toBe(50)
    expect(lerPercentualEntre('50,01', 0, 50)).toBeNull()
    expect(lerPercentualEntre('1,234', 0, 50)).toBeNull()
    expect(lerPercentualEntre('-1', 0, 50)).toBeNull()
    expect(lerPercentualEntre('', 0, 50)).toBeNull()
    expect(lerPercentualEntre('abc', 0, 50)).toBeNull()
    expect(lerPercentualEntre('0', 1, 99)).toBeNull()
  })

  it('lerTaxa: reais com vírgula ou ponto, zero vale, vazio e texto não', () => {
    expect(lerTaxa('5')).toBe(5)
    expect(lerTaxa('7,5')).toBe(7.5)
    expect(lerTaxa('R$ 7,00')).toBe(7)
    expect(lerTaxa('1.234,56')).toBe(1234.56)
    expect(lerTaxa('1.234')).toBe(1234)
    expect(lerTaxa('6.5')).toBe(6.5)
    expect(lerTaxa('0')).toBe(0)
    expect(lerTaxa('0,00')).toBe(0)
    expect(lerTaxa('')).toBeNull()
    expect(lerTaxa('grátis')).toBeNull()
    expect(lerTaxa('1,2,3')).toBeNull()
  })

  it('campos: percentual e taxa de volta para o campo; hora em HH:MM; passos de meia hora', () => {
    expect(percentualParaCampo(5)).toBe('5')
    expect(percentualParaCampo(7.5)).toBe('7,5')
    expect(taxaParaCampo(7)).toBe('7,00')
    expect(formatarHora(8)).toBe('08:00')
    expect(formatarHora(22.5)).toBe('22:30')
    expect(formatarHora(24)).toBe('24:00')
    expect(opcoesDeHora(8)).toHaveLength(49)
    expect(opcoesDeHora(8)[0]).toBe(0)
    expect(opcoesDeHora(8).at(-1)).toBe(24)
    expect(opcoesDeHora(8.25)).toContain(8.25)
    expect(opcoesDeHora(8.25)).toHaveLength(50)
  })

  const config: ConfigLoja = { comissao_pct: 5, margem_estimada_pct: 45, desconto_pix_pct: 5, promo_3por2: true, horarios: { semana: [8, 23], domingo: [10, 22] }, eta: '20 a 60 min', provisorio: false }

  it('conferirAjustes: gravou se o banco tem tudo o que foi enviado; só compara o que foi enviado', () => {
    expect(conferirAjustes({ comissao_pct: 5, margem_estimada_pct: 45 }, config)).toBe('gravado')
    expect(conferirAjustes({ comissao_pct: 6, margem_estimada_pct: 45 }, config)).toBe('diferente')
    expect(conferirAjustes({ comissao_pct: 6 }, { ...config, comissao_pct: 6 })).toBe('gravado')
    expect(conferirAjustes({ promo_3por2: false }, config)).toBe('diferente')
    expect(conferirAjustes({ eta: null }, { ...config, eta: null })).toBe('gravado')
    expect(conferirAjustes({ eta: null }, config)).toBe('diferente')
    expect(conferirAjustes({ eta: '20 a 60 min' }, config)).toBe('gravado')
    expect(conferirAjustes({ horarios: { semana: [8, 22], domingo: [10, 22] } }, config)).toBe('diferente')
    expect(conferirAjustes({ horarios: { semana: [8, 23], domingo: [10, 22] } }, config)).toBe('gravado')
    expect(conferirAjustes({ comissao_pct: 6 }, null)).toBe('indefinida')
  })

  const b = (id: string, nome: string, taxa = 5, ativo = true): Bairro => ({ id, nome, taxa, ativo, provisorio: false })

  it('conferirBairro: bairro novo gravou se agora existe um igual que não existia; edição pela linha', () => {
    const novo = { id: null, nome: 'Vila Nova', taxa: 6, ativo: true }
    expect(conferirBairro(novo, [b('1', 'Centro')], [b('1', 'Centro'), b('2', 'Vila Nova', 6)])).toBe('gravado')
    expect(conferirBairro(novo, [b('1', 'Centro')], [b('1', 'Centro')])).toBe('nao_gravou')
    expect(conferirBairro(novo, [b('1', 'Centro'), b('2', 'Vila Nova', 9)], [b('1', 'Centro'), b('2', 'Vila Nova', 9)])).toBe('nao_gravou') // já existia com outra taxa
    expect(conferirBairro(novo, [], null)).toBe('indefinida')
    const edicao = { id: '1', nome: 'Centro', taxa: 8, ativo: true }
    expect(conferirBairro(edicao, [b('1', 'Centro', 5)], [b('1', 'Centro', 8)])).toBe('gravado')
    expect(conferirBairro(edicao, [b('1', 'Centro', 5)], [b('1', 'Centro', 5)])).toBe('nao_gravou')
    expect(conferirBairro(edicao, [b('1', 'Centro', 5)], [b('1', 'Centro', 7)])).toBe('indefinida') // alguém mexeu no meio
    expect(conferirBairro(edicao, [b('1', 'Centro', 5)], [])).toBe('indefinida')
    expect(conferirBairro({ id: '1', nome: 'Centro', taxa: 5, ativo: false }, [b('1', 'Centro')], [b('1', 'Centro', 5, false)])).toBe('gravado')
  })
})
