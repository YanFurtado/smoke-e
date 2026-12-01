import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SupabaseFalso } from '@/lib/sessao/supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})
const leitura = vi.hoisted(() => ({ relatorio: null as null | ((codigo: string, f: { inicio: string; fim: string; operadorId?: string | null }) => unknown) }))
vi.mock('../_motor/leituras', async (original) => {
  const real = await original<typeof import('../_motor/leituras')>()
  const { OPERADORES_EXEMPLO, respostaRpcDoExemplo } = await import('../_motor/definicoes/vendas-por-periodo.exemplo')
  leitura.relatorio = (_c, f) => respostaRpcDoExemplo(f)
  return {
    ...real,
    agoraDoServidor: vi.fn(async () => '2026-11-24T14:40:00-03:00'),
    listarOperadores: vi.fn(async () => OPERADORES_EXEMPLO.map((o) => ({ ...o }))),
    lerRelatorio: vi.fn(async (codigo: string, f: { inicio: string; fim: string; operadorId?: string | null }) => leitura.relatorio!(codigo, f)),
    empresaDaLoja: vi.fn(async (l: { sigla: string; cidade: string | null; uf: string }) => ({
      nomeFantasia: 'Smoke House Tabacaria',
      loja: l.sigla,
      cidade: l.cidade ?? '',
      uf: l.uf,
      cnpj: null,
    })),
  }
})

import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import * as stub from '../_motor/leituras'
import rota from './rota'

const URL_OK = '/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-24'
const anterior = { path: '/host/relatorios', element: <p>Lista de relatórios</p> }
const entrar = { path: '/host/entrar', element: <p>Tela de entrar</p> }

function abrir(url: string | string[] = URL_OK) {
  return renderTela(rota, { url, rotas: [anterior, entrar] })
}

const tecla = (key: string, extra: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key, ...extra })

// a tela é lazy: carrega o módulo uma vez antes, para o primeiro teste não esperar a transformação
// a paginação roda no jsdom: com a suíte inteira em paralelo, 1 s de espera não basta
configure({ asyncUtilTimeout: 8000 })
vi.setConfig({ testTimeout: 20_000 })

beforeAll(async () => {
  await import('./Tela')
}, 30_000)

beforeEach(() => {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'gerente', permissoes: ['host.acessar', 'relatorios.ver'], loja: LOJA_PNZ })
  vi.mocked(stub.agoraDoServidor).mockResolvedValue('2026-11-24T14:40:00-03:00')
  vi.mocked(stub.lerRelatorio).mockClear()
})
afterEach(() => vi.restoreAllMocks())

describe('RL-01 · H24 Pré-visualizar relatório', () => {
  test('RL-01 · abre Vendas por período em "1 de 3" e troca de folha pelas setas e pelo teclado', async () => {
    abrir()
    const indicador = await screen.findByTestId('indicador-pagina')
    expect(indicador).toHaveTextContent('1 de 3')
    expect(screen.getByRole('heading', { name: 'Vendas por período' })).toBeInTheDocument()
    const folha = screen.getByRole('document', { name: 'Página 1 de 3' })
    expect(within(folha).getByText('01/11/2026 a 24/11/2026 · Operador: Todos')).toBeInTheDocument()
    expect(screen.getAllByText('01/11/2026 a 24/11/2026 · Operador: Todos')).toHaveLength(2) // barra e folha
    expect(within(folha).getByText('Emitido por Lucas em 24/11/2026 14:40')).toBeInTheDocument()
    expect(within(folha).getByText('Faturado por forma de pagamento')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(indicador).toHaveTextContent('2 de 3')
    tecla('ArrowRight')
    expect(indicador).toHaveTextContent('3 de 3')
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
    tecla('PageUp')
    expect(indicador).toHaveTextContent('2 de 3')
    tecla('Home')
    expect(indicador).toHaveTextContent('1 de 3')
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
  })

  test('RL-01 · zoom 100% → 125% → 75% pelos botões e pelas teclas + e -', async () => {
    abrir()
    const zoom = await screen.findByTestId('indicador-zoom')
    expect(zoom).toHaveTextContent('100%')
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar zoom' }))
    expect(zoom).toHaveTextContent('125%')
    expect(screen.getByTestId('folha-zoom').style.width).toMatch(/^992\./)
    tecla('-')
    tecla('-')
    expect(zoom).toHaveTextContent('75%')
    tecla('0')
    expect(zoom).toHaveTextContent('100%')
  })

  test('RL-01 · Esc volta para a tela anterior', async () => {
    const { rotaAtual } = abrir(['/host/relatorios', URL_OK])
    await screen.findByTestId('indicador-pagina')
    tecla('Escape')
    await waitFor(() => expect(rotaAtual()).toBe('/host/relatorios'))
    expect(screen.getByText('Lista de relatórios')).toBeInTheDocument()
  })

  test('RL-01 · aberto direto pelo endereço, Esc vai para Relatórios', async () => {
    const { rotaAtual } = abrir()
    await screen.findByTestId('indicador-pagina')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(rotaAtual()).toBe('/host/relatorios'))
  })

  test('RL-01 · data futura (pelo servidor) é recusada e os dados nem são lidos', async () => {
    abrir('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-25')
    expect(await screen.findByText('Período inválido')).toBeInTheDocument()
    expect(screen.getByText('Data futura')).toBeInTheDocument()
    expect(stub.lerRelatorio).not.toHaveBeenCalled()
    expect(screen.queryByTestId('indicador-pagina')).not.toBeInTheDocument()
  })

  test('RL-01 · fim antes do início é recusado; corrigido pelo atalho, abre a pré-visualização', async () => {
    const { rotaAtual } = abrir('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-20&ate=2026-11-10')
    expect(await screen.findByText('O fim é antes do início')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Este mês' }))
    fireEvent.click(screen.getByRole('button', { name: /Pré-visualizar/ }))
    await waitFor(() => expect(rotaAtual()).toBe(URL_OK))
    expect(await screen.findByTestId('indicador-pagina')).toHaveTextContent('1 de 3')
    expect(stub.lerRelatorio).toHaveBeenCalledTimes(1)
  })

  test('RL-01 · data digitada inexistente (31/02) continua recusada', async () => {
    abrir('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-20&ate=2026-11-10')
    await screen.findByText('O fim é antes do início')
    const de = screen.getByLabelText('De')
    fireEvent.change(de, { target: { value: '31022026' } })
    expect(de).toHaveValue('31/02/2026')
    fireEvent.click(screen.getByRole('button', { name: /Pré-visualizar/ }))
    expect(await screen.findByText('Data inválida')).toBeInTheDocument()
    expect(stub.lerRelatorio).not.toHaveBeenCalled()
  })

  test('RL-01 · sem a hora do servidor não abre e oferece tentar de novo', async () => {
    vi.mocked(stub.agoraDoServidor).mockRejectedValueOnce(new Error('offline'))
    abrir()
    expect(await screen.findByText('Sem conexão com o servidor')).toBeInTheDocument()
    expect(stub.lerRelatorio).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByTestId('indicador-pagina')).toHaveTextContent('1 de 3')
  })

  test('RL-01 · PDF e Excel baixam arquivos com o nome do relatório e do período', async () => {
    const criados: Blob[] = []
    const nomes: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      criados.push(b as Blob)
      return 'blob:teste'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      nomes.push(this.download)
    })
    abrir()
    await screen.findByTestId('indicador-pagina')
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }))
    expect(nomes).toEqual(['vendas-por-periodo_2026-11-01_a_2026-11-24.pdf', 'vendas-por-periodo_2026-11-01_a_2026-11-24.xlsx'])
    expect(criados[0].type).toBe('application/pdf')
    expect(criados[0].size).toBeGreaterThan(5000)
    expect(criados[1].type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  })

  test('RL-01 · Imprimir manda todas as folhas para a impressão', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    abrir()
    await screen.findByTestId('indicador-pagina')
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }))
    expect(print).toHaveBeenCalledTimes(1)
    const camada = document.querySelector('.rl-impressao')!
    expect(camada.querySelectorAll('.rl-folha')).toHaveLength(3)
    expect(camada.textContent).toContain('@page { size: A4 portrait; margin: 0; }')
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(document.querySelector('.rl-impressao')).toBeNull()
    vi.unstubAllGlobals()
  })

  test('RL-01 · sem login vai para Entrar e guarda a volta', async () => {
    definirSessaoTeste({ situacao: 'anonimo' })
    const { rotaAtual } = abrir()
    await waitFor(() => expect(rotaAtual()).toBe(`/host/entrar?volta=${encodeURIComponent(URL_OK)}`))
    expect(stub.lerRelatorio).not.toHaveBeenCalled()
  })

  test('RL-01 · sem a permissão Relatórios não lê nada', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar'] })
    abrir()
    expect(await screen.findByText('Relatórios não liberados para o seu usuário')).toBeInTheDocument()
    expect(stub.agoraDoServidor).not.toHaveBeenCalled()
    expect(stub.lerRelatorio).not.toHaveBeenCalled()
  })

  test('RL-01 · o cabeçalho leva a loja e o usuário da sessão; a leitura recebe a loja', async () => {
    abrir()
    const folha = await screen.findByRole('document', { name: 'Página 1 de 3' })
    expect(within(folha).getByText('Loja PNZ · Petrolina-PE · CNPJ a informar')).toBeInTheDocument()
    expect(screen.getByText('Usuário: Lucas')).toBeInTheDocument()
    expect(stub.lerRelatorio).toHaveBeenCalledWith('vendas_periodo', expect.objectContaining({ inicio: '2026-11-01', fim: '2026-11-24' }), LOJA_PNZ.id)
  })
})
