import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { SupabaseFalso } from '@/lib/sessao/supabase-falso'
import { minhaSessaoFalsa } from '@/lib/sessao/supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})

import { definirSessaoTeste, reiniciarSessaoTeste } from '@/lib/sessao/testes'
import { usuariosLembrados, ultimaLoja } from '@/lib/sessao/aparelho'
import TelaEntrar, { destinoDepoisDeEntrar, podeEntrarEm } from './Tela'
import rota from './rota'

const fake = () => f.atual!

function montar(inicio = '/host/entrar') {
  const router = createMemoryRouter(
    [
      { path: '/host/entrar', element: <TelaEntrar /> },
      { path: '/host', element: <p>início do host</p> },
      { path: '/host/caixas', element: <p>caixas do host</p> },
      { path: '/caixa', element: <p>caixa livre</p> },
      { path: '/caixa/venda', element: <p>venda no caixa</p> },
    ],
    { initialEntries: [inicio] },
  )
  render(<RouterProvider router={router} />)
  return router
}

function prepararBanco(permissoes = ['host.acessar', 'host.inicio', 'host.caixas']) {
  fake().contas.push({ email: 'lucas@exemplo.test', senha: '123456', authId: 'auth-1' })
  fake().rpcs.set('email_do_login', (a) => ({ data: String(a?.p_login).toLowerCase() === 'lucas' ? 'lucas@exemplo.test' : null, error: null }))
  fake().rpcs.set('minha_sessao', () => ({ data: minhaSessaoFalsa({ permissoes }), error: null }))
  fake().rpcs.set('agora', () => ({ data: '2026-11-30T10:00:00-03:00', error: null }))
  fake().tabelas.set('lojas', [{ id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', cidade: 'Petrolina', uf: 'PE' }])
}

const usuario = () => screen.getByRole('combobox', { name: 'Usuário' })
const senha = () => screen.getByLabelText('Senha')
const botaoEntrar = () => screen.getByRole('button', { name: /Entrar/ })

beforeEach(() => {
  fake().limpar()
  reiniciarSessaoTeste()
  definirSessaoTeste({ situacao: 'anonimo' })
  localStorage.clear()
})

describe('RT-01 · H01 · login por usuário', () => {
  it('rota livre em /host/entrar, fora da moldura', () => {
    expect(rota).toMatchObject({ codigo: 'H01', app: 'host', caminho: 'entrar', semMoldura: true })
    expect(rota.permissao).toBeUndefined()
  })

  it('mostra usuário, senha, Entrar com a tecla Enter e a versão; foco no usuário', async () => {
    prepararBanco()
    montar()
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(usuario()).toHaveFocus()
    expect(senha()).toHaveAttribute('type', 'password')
    expect(botaoEntrar()).toHaveTextContent('Enter')
    expect(screen.getByText('Versão 1.2.02')).toBeInTheDocument()
    expect(await screen.findByText('Servidor conectado')).toBeInTheDocument()
  })

  it('campos vazios: avisa em cada campo e não chama o servidor', async () => {
    montar()
    fireEvent.click(botaoEntrar())
    expect(screen.getByText('Informe o usuário')).toBeInTheDocument()
    expect(screen.getByText('Informe a senha')).toBeInTheDocument()
    expect(fake().supabase.auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('senha errada: "Usuário ou senha incorretos" e limpa a senha', async () => {
    prepararBanco()
    montar()
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: 'errada' } })
    fireEvent.submit(senha().closest('form')!)
    expect(await screen.findByText('Usuário ou senha incorretos')).toBeInTheDocument()
    expect(senha()).toHaveValue('')
    expect(senha()).toHaveAttribute('aria-invalid', 'true')
  })

  it('entra, grava o acesso, lembra o usuário e volta para a tela pedida', async () => {
    prepararBanco()
    const router = montar('/host/entrar?volta=%2Fhost%2Fcaixas')
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    expect(await screen.findByText('caixas do host')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host/caixas')
    expect(fake().supabase.rpc).toHaveBeenCalledWith('registrar_acesso', { p_tela: 'H01', p_acao: 'entrar' })
    expect(usuariosLembrados.ler()).toEqual([{ login: 'lucas', nome: 'Lucas' }])
  })

  it('usuário sem acesso ao HOST: avisa e sai do Auth', async () => {
    prepararBanco(['caixa.vender'])
    const router = montar()
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    expect(await screen.findByText('Lucas não tem acesso à Retaguarda. Entre com outro usuário.')).toBeInTheDocument()
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/host/entrar')
    expect(fake().supabase.rpc).not.toHaveBeenCalledWith('registrar_acesso', expect.anything())
  })

  it('sem conexão: aviso geral', async () => {
    prepararBanco()
    montar()
    fake().definirFalhaRede(true)
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    expect(await screen.findAllByText('Sem conexão com o servidor')).not.toHaveLength(0)
  })

  it('quem já entrou neste aparelho vem preenchido, com foco na senha, e a lista abre pela seta', async () => {
    prepararBanco()
    usuariosLembrados.lembrar({ login: 'ana', nome: 'Ana' })
    usuariosLembrados.lembrar({ login: 'lucas', nome: 'Lucas' })
    montar()
    expect(usuario()).toHaveValue('Lucas')
    expect(senha()).toHaveFocus()
    fireEvent.keyDown(usuario(), { key: 'ArrowDown' })
    const opcoes = screen.getAllByRole('option')
    expect(opcoes.map((o) => o.textContent)).toEqual(['Lucaslucas', 'Anaana'])
    fireEvent.keyDown(usuario(), { key: 'ArrowDown' })
    fireEvent.keyDown(usuario(), { key: 'Enter' })
    expect(usuario()).toHaveValue('Ana')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('entra pelo usuário escolhido na lista (manda o login, não o nome)', async () => {
    prepararBanco()
    usuariosLembrados.lembrar({ login: 'lucas', nome: 'Lucas Prazeres' })
    montar()
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    await waitFor(() => expect(fake().supabase.rpc).toHaveBeenCalledWith('email_do_login', { p_login: 'lucas' }))
  })

  it('rodapé mostra a última loja usada neste aparelho', () => {
    ultimaLoja.gravar({ sigla: 'PNZ', cidade: 'Petrolina', uf: 'PE' })
    montar()
    expect(screen.getByText('Loja PNZ · Petrolina-PE')).toBeInTheDocument()
  })

  it('servidor fora do ar aparece no rodapé', async () => {
    fake().definirFalhaRede(true)
    montar()
    expect(await screen.findByText('Sem conexão com o servidor')).toBeInTheDocument()
  })

  it('já logado com acesso: segue direto', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar'] })
    const router = montar('/host/entrar?volta=%2Fhost%2Fcaixas')
    expect(await screen.findByText('caixas do host')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/host/caixas')
  })

  it('logado sem acesso (vindo da moldura): mostra o aviso e o formulário', () => {
    definirSessaoTeste({ nome: 'Carla', permissoes: ['caixa.vender'] })
    montar()
    expect(screen.getByText('Sem acesso à Retaguarda')).toBeInTheDocument()
    expect(screen.getByText('Carla não tem permissão para entrar aqui. Entre com outro usuário.')).toBeInTheDocument()
    expect(botaoEntrar()).toBeEnabled()
  })

  it('volta só aceita caminhos internos do caixa e do HOST', () => {
    expect(destinoDepoisDeEntrar('/host/caixas?dia=1')).toBe('/host/caixas?dia=1')
    expect(destinoDepoisDeEntrar('/caixa')).toBe('/caixa')
    expect(destinoDepoisDeEntrar('/caixa/venda?x=1')).toBe('/caixa/venda?x=1')
    expect(destinoDepoisDeEntrar('/caixa?modo=nfce')).toBe('/caixa?modo=nfce')
    expect(destinoDepoisDeEntrar(null)).toBe('/host')
    expect(destinoDepoisDeEntrar('https://exemplo.test')).toBe('/host')
    expect(destinoDepoisDeEntrar('//exemplo.test')).toBe('/host')
    expect(destinoDepoisDeEntrar('/\\exemplo.test')).toBe('/host')
    expect(destinoDepoisDeEntrar('/caixaruim')).toBe('/host')
    expect(destinoDepoisDeEntrar('/loja')).toBe('/host')
    expect(destinoDepoisDeEntrar('/caixa/../loja')).toBe('/host')
    expect(destinoDepoisDeEntrar('/caixa/%2e%2e/loja')).toBe('/host')
    expect(destinoDepoisDeEntrar('javascript:alert(1)')).toBe('/host')
    expect(destinoDepoisDeEntrar('/host/entrar?volta=x')).toBe('/host')
    expect(destinoDepoisDeEntrar('/caixa/entrar')).toBe('/host')
  })

  it('destino no caixa pede caixa.vender ou nfce.vender; no HOST, host.acessar', () => {
    const com = (...k: string[]) => (c: string) => k.includes(c)
    expect(podeEntrarEm('/caixa', com('caixa.vender'))).toBe(true)
    expect(podeEntrarEm('/caixa?modo=nfce', com('nfce.vender'))).toBe(true)
    expect(podeEntrarEm('/caixa', com('host.acessar'))).toBe(false)
    expect(podeEntrarEm('/host', com('caixa.vender'))).toBe(false)
    expect(podeEntrarEm('/host/caixas', com('host.acessar'))).toBe(true)
  })

  it('operador de caixa vindo do caixa entra e volta para o caixa (sem host.acessar, sem log do HOST)', async () => {
    prepararBanco(['caixa.vender', 'caixa.abrir'])
    const router = montar('/host/entrar?volta=%2Fcaixa%2Fvenda')
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    expect(await screen.findByText('venda no caixa')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/caixa/venda')
    expect(fake().supabase.auth.signOut).not.toHaveBeenCalled()
    expect(fake().supabase.rpc).not.toHaveBeenCalledWith('registrar_acesso', expect.anything())
  })

  it('quem não vende no caixa nem no NFC-e não entra para o caixa', async () => {
    prepararBanco(['host.acessar', 'host.inicio'])
    const router = montar('/host/entrar?volta=%2Fcaixa')
    fireEvent.change(usuario(), { target: { value: 'lucas' } })
    fireEvent.change(senha(), { target: { value: '123456' } })
    await act(async () => {
      fireEvent.submit(senha().closest('form')!)
    })
    expect(await screen.findByText('Lucas não tem acesso ao caixa. Entre com outro usuário.')).toBeInTheDocument()
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/host/entrar')
  })

  it('já logado com caixa.vender e volta para o caixa: segue direto', async () => {
    definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['caixa.vender'] })
    const router = montar('/host/entrar?volta=%2Fcaixa')
    expect(await screen.findByText('caixa livre')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/caixa')
  })
})
