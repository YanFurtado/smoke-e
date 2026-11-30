import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import type { SupabaseFalso } from '@/lib/sessao/supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})

import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ, reiniciarSessaoTeste } from '@/lib/sessao/testes'
import { MolduraHost } from './moldura'
import { destinoInicial, itemAtivo, montarMenu } from './menu'

const fake = () => f.atual!

function tela(codigo: string, caminho: string, titulo: string, permissao?: string, semMoldura?: boolean): RotaTela {
  return { codigo, app: 'host', caminho, titulo, permissao, semMoldura, Componente: () => <h1>{titulo}</h1> }
}

const TELAS: RotaTela[] = [
  tela('H01', 'entrar', 'Entrar', undefined, true),
  tela('DS-02', 'catalogo', 'Catálogo de componentes', undefined, true),
  tela('H02', '', 'Início', 'host.inicio'),
  tela('H03', 'caixas', 'Caixas', 'host.caixas'),
  tela('H04', 'clientes', 'Clientes', 'clientes.ver'),
  tela('H05', 'clientes/:id', 'Editar cliente', 'clientes.editar'),
  tela('H19', 'usuarios', 'Usuários e permissões', 'usuarios.gerenciar'),
  tela('H18', 'configuracoes', 'Configurações', 'config.editar'),
  tela('X99', 'contas-a-pagar', 'Contas a pagar', 'financeiro.pagar'),
]

// Mesma montagem do src/app/roteador.tsx: semMoldura fica solta, o resto dentro da moldura.
function montar(inicio: string, telas = TELAS) {
  const rotas: RouteObject[] = [
    ...telas.filter((t) => t.semMoldura).map((t) => ({ path: `/host/${t.caminho}`, element: <t.Componente /> })),
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.filter((t) => !t.semMoldura).map((t) => ({
        ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
        element: <t.Componente />,
        handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
      })),
    },
    { path: '/caixa', element: <p>caixa</p> },
  ]
  const router = createMemoryRouter(rotas, { initialEntries: [inicio] })
  render(<RouterProvider router={router} />)
  return router
}

const BASE = ['host.acessar', 'host.inicio', 'host.caixas', 'clientes.ver']

beforeEach(() => {
  fake().limpar()
  reiniciarSessaoTeste()
  localStorage.clear()
})

describe('RT-01 · moldura do HOST · menu (funções puras)', () => {
  const tem = (lista: string[]) => (c?: string | null) => !c || lista.includes(c)

  it('só itens com rota e com permissão, na ordem do desenho; grupo vazio some; telas soltas fora', () => {
    const menu = montarMenu(TELAS, tem([...BASE, 'usuarios.gerenciar']))
    expect(menu.map((g) => g.titulo)).toEqual([null, 'Cadastros'])
    expect(menu[0].itens.map((i) => i.rotulo)).toEqual(['Início', 'Caixas', 'Clientes'])
    expect(menu[1].itens.map((i) => i.para)).toEqual(['/host/usuarios'])
    expect(menu.flatMap((g) => g.itens).some((i) => i.codigo === 'H01' || i.codigo === 'DS-02')).toBe(false)
  })

  it('acha tela sem código no inventário pelo título (Contas a pagar)', () => {
    const menu = montarMenu(TELAS, tem(['financeiro.pagar']))
    expect(menu[0].itens).toEqual([expect.objectContaining({ rotulo: 'Contas a pagar', para: '/host/contas-a-pagar' })])
  })

  it('subtela acende o item do menu (clientes/123 → Clientes)', () => {
    const menu = montarMenu(TELAS, tem(BASE))
    expect(itemAtivo(menu, '/host/clientes/123')?.rotulo).toBe('Clientes')
    expect(itemAtivo(menu, '/host')?.rotulo).toBe('Início')
    expect(itemAtivo(menu, '/host/caixas/')?.rotulo).toBe('Caixas')
    expect(itemAtivo(menu, '/host/clientesx')).toBeUndefined()
  })

  it('destino inicial: Início se liberado, senão o primeiro item, senão nenhum', () => {
    expect(destinoInicial(TELAS, tem(BASE))).toBe('/host')
    expect(destinoInicial(TELAS, tem(['host.caixas']))).toBe('/host/caixas')
    expect(destinoInicial(TELAS, tem([]))).toBeNull()
    expect(destinoInicial(TELAS.filter((t) => t.codigo !== 'H02'), tem(BASE))).toBe('/host/caixas')
  })
})

describe('RT-01 · moldura do HOST · telas sem permissão não aparecem', () => {
  it('sem login vai para H01 guardando a tela pedida', async () => {
    definirSessaoTeste({ situacao: 'anonimo' })
    const router = montar('/host/caixas')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host/entrar')
    expect(router.state.location.search).toBe('?volta=%2Fhost%2Fcaixas')
  })

  it('H01 (semMoldura) abre sem menu e sem login', () => {
    definirSessaoTeste({ situacao: 'anonimo' })
    montar('/host/entrar')
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Menu da Retaguarda' })).not.toBeInTheDocument()
  })

  it('logado sem host.acessar volta para H01', async () => {
    definirSessaoTeste({ permissoes: ['caixa.vender'] })
    const router = montar('/host/caixas')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.state).toEqual({ semAcesso: true })
  })

  it('menu mostra só as telas liberadas', () => {
    definirSessaoTeste({ permissoes: BASE })
    montar('/host/caixas')
    const nav = screen.getByRole('navigation', { name: 'Menu da Retaguarda' })
    const links = within(nav).getAllByRole('link').map((a) => a.textContent?.trim())
    expect(links).toEqual(['Início', 'Caixas', 'Clientes'])
    expect(within(nav).queryByText('Usuários')).not.toBeInTheDocument()
    expect(within(nav).queryByText('Cadastros')).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Caixas' })).toHaveAttribute('aria-current', 'page')
  })

  it('tela sem permissão (digitada na barra) redireciona para o Início', async () => {
    definirSessaoTeste({ permissoes: BASE })
    const router = montar('/host/usuarios')
    expect(await screen.findByRole('heading', { name: 'Início' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host')
    expect(screen.queryByRole('heading', { name: 'Usuários e permissões' })).not.toBeInTheDocument()
  })

  it('sem Início liberado, /host abre o primeiro item do menu', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar', 'clientes.ver'] })
    const router = montar('/host')
    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host/clientes')
  })

  it('nenhuma tela liberada mostra o aviso dentro da moldura', () => {
    definirSessaoTeste({ permissoes: ['host.acessar'] })
    montar('/host')
    expect(screen.getByRole('heading', { name: 'Nenhuma tela liberada' })).toBeInTheDocument()
  })

  it('principal vê tudo', () => {
    definirSessaoTeste({ principal: true, permissoes: [] })
    montar('/host/configuracoes')
    expect(screen.getByRole('heading', { name: 'Configurações' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Menu da Retaguarda' })
    expect(within(nav).getByText('Sistema')).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Usuários' })).toBeInTheDocument()
  })
})

describe('RT-01 · moldura do HOST · acessos registrados', () => {
  it('grava cada tela aberta uma vez', async () => {
    definirSessaoTeste({ permissoes: BASE })
    const router = montar('/host/caixas')
    await act(async () => {
      await router.navigate('/host/clientes')
    })
    await act(async () => {
      await router.navigate('/host/clientes')
    })
    const telas = fake().supabase.rpc.mock.calls.filter((c) => c[0] === 'registrar_acesso').map((c) => (c[1] as { p_tela: string }).p_tela)
    expect(telas).toEqual(['H03', 'H04'])
  })

  it('Sair grava a saída, sai do Auth e volta para H01', async () => {
    definirSessaoTeste({ permissoes: BASE })
    const router = montar('/host/caixas')
    fireEvent.click(screen.getByRole('button', { name: 'Usuário: Lucas' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
    })
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(fake().supabase.rpc).toHaveBeenCalledWith('registrar_acesso', { p_tela: null, p_acao: 'sair' })
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/host/entrar')
  })
})

describe('RT-01 · moldura do HOST · topo e menu do celular', () => {
  it('topo com os três aplicativos, a loja e "Usuário: nome"', () => {
    definirSessaoTeste({ permissoes: BASE })
    montar('/host')
    const apps = screen.getByRole('navigation', { name: 'Aplicativos' })
    expect(within(apps).getAllByRole('link').map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Frente de caixa', '/caixa'],
      ['Cupom fiscal', '/caixa?modo=nfce'],
      ['Retaguarda', '/host'],
    ])
    expect(within(apps).getByRole('link', { name: 'Retaguarda' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Retaguarda · Loja PNZ')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Usuário: Lucas' })).toBeInTheDocument()
  })

  it('quem vê as duas lojas troca pelo menu do usuário', () => {
    definirSessaoTeste({ permissoes: BASE, loja: LOJA_PNZ, lojas: [LOJA_LEM, LOJA_PNZ] })
    montar('/host')
    fireEvent.click(screen.getByRole('button', { name: 'Usuário: Lucas' }))
    expect(screen.getByRole('menuitemradio', { name: 'Loja PNZ · Petrolina' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: 'Loja LEM · Luís Eduardo Magalhães' })).toHaveAttribute('aria-checked', 'false')
  })

  it('celular: ☰ abre o menu em folha com as mesmas telas; Esc fecha', () => {
    definirSessaoTeste({ permissoes: BASE })
    montar('/host/caixas')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o menu · Caixas' }))
    const folha = screen.getByRole('dialog', { name: 'Menu' })
    const lista = within(folha).getByRole('navigation', { name: 'Menu' })
    expect(within(lista).getAllByRole('link').map((a) => a.textContent?.trim())).toEqual(['Início', 'Caixas', 'Clientes'])
    expect(within(lista).getByRole('link', { name: 'Caixas' })).toHaveAttribute('aria-current', 'page')
    expect(within(folha).getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    fireEvent.keyDown(folha, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
  })

  it('escolher um item navega pelo roteador e fecha a folha', async () => {
    definirSessaoTeste({ permissoes: BASE })
    const router = montar('/host/caixas')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o menu · Caixas' }))
    const lista = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('navigation', { name: 'Menu' })
    fireEvent.click(within(lista).getByRole('link', { name: 'Clientes' }))
    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host/clientes')
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
  })
})
