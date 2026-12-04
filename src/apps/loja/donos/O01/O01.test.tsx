import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderComRoteador } from '@testes/unit/utilitarios/render'
import type { SupabaseFalso } from '@/lib/sessao/supabase-falso'
import { minhaSessaoFalsa } from '@/lib/sessao/supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})

import { definirSessaoTeste, reiniciarSessaoTeste } from '@/lib/sessao/testes'
import { ProvedorLoja } from '../../_moldura/contexto'
import { destinoDepoisDeEntrar, telaInicial } from '../_comum/acesso'
import { caminhosDonos } from '../_comum/caminhos'
import EntrarDonos from './Tela'
import rota from './rota'

const fake = () => f.atual!

function montar(inicio = '/loja/donos') {
  return renderComRoteador(
    <ProvedorLoja>
      <EntrarDonos />
    </ProvedorLoja>,
    {
      url: inicio,
      caminho: '/loja/donos',
      rotas: [
        { path: '/loja/donos/visao-geral', element: <p>tela da visão geral</p> },
        { path: '/loja/donos/pedidos', element: <p>tela dos pedidos</p> },
        { path: '/loja/donos/financeiro', element: <p>tela do financeiro</p> },
        { path: '/loja/pnz', element: <p>vitrine da PNZ</p> },
        { path: '/loja', element: <p>escolha da loja</p> },
      ],
    },
  )
}

function prepararBanco(permissoes = ['loja.painel', 'loja.pedidos', 'loja.equipe']) {
  fake().contas.push({ email: 'lucas@exemplo.test', senha: '123456', authId: 'auth-1' })
  fake().rpcs.set('email_do_login', (a) => ({ data: String(a?.p_login).toLowerCase() === 'lucas' ? 'lucas@exemplo.test' : null, error: null }))
  fake().rpcs.set('minha_sessao', () => ({ data: minhaSessaoFalsa({ permissoes }), error: null }))
  fake().tabelas.set('lojas', [{ id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', cidade: 'Petrolina', uf: 'PE' }])
}

const usuario = () => screen.getByLabelText('Usuário')
const senha = () => screen.getByLabelText('Senha')
const botaoEntrar = () => screen.getByRole('button', { name: 'Entrar' })

async function entrarCom(login: string, pass: string) {
  fireEvent.change(usuario(), { target: { value: login } })
  fireEvent.change(senha(), { target: { value: pass } })
  await act(async () => {
    fireEvent.submit(senha().closest('form')!)
  })
}

beforeEach(() => {
  fake().limpar()
  reiniciarSessaoTeste()
  definirSessaoTeste({ situacao: 'anonimo' })
  localStorage.clear()
})

describe('O01 · rota e regras', () => {
  it('O01 · rota /loja/donos, livre e dentro da moldura da loja', () => {
    expect(rota).toMatchObject({ codigo: 'O01', app: 'loja', caminho: 'donos' })
    expect(rota.permissao).toBeUndefined()
    expect(rota.semMoldura).toBeUndefined()
    expect(caminhosDonos.entrar).toBe('/loja/donos')
  })

  it('O01 · depois de entrar vai para a visão geral com o painel e para os pedidos sem ele', () => {
    expect(telaInicial((k) => k === 'loja.painel')).toBe('/loja/donos/visao-geral')
    expect(telaInicial((k) => k === 'loja.pedidos')).toBe('/loja/donos/pedidos')
  })

  it('O01 · o "volta" só vale para caminho do painel (nada de site de fora, //, .. ou a tela de entrar)', () => {
    const tem = () => true
    expect(destinoDepoisDeEntrar('/loja/donos/financeiro?loja=pnz', tem)).toBe('/loja/donos/financeiro?loja=pnz')
    expect(destinoDepoisDeEntrar('/loja/donos/pedidos/abc-123', tem)).toBe('/loja/donos/pedidos/abc-123')
    for (const ruim of [
      'https://exemplo.com/loja/donos/x',
      '//exemplo.com',
      '/loja/donos',
      '/loja/donos/',
      '/loja/donos//exemplo.com',
      '/loja/donos/../../host',
      '/loja/donos/%2e%2e/host',
      '/loja/donos/x\\y',
      '/host',
      '/loja/pnz',
      '',
      null,
    ]) {
      expect(destinoDepoisDeEntrar(ruim, tem)).toBe('/loja/donos/visao-geral')
    }
  })
})

describe('O01 · entrar no painel dos donos', () => {
  it('O01 · mostra usuário, senha com botão de mostrar, Entrar e Voltar para a loja; foco no usuário', () => {
    montar()
    expect(screen.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeInTheDocument()
    expect(usuario()).toHaveFocus()
    expect(senha()).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar a senha' }))
    expect(senha()).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Esconder a senha' }))
    expect(senha()).toHaveAttribute('type', 'password')
    expect(botaoEntrar()).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar para a loja' })).toHaveAttribute('href', '/loja')
  })

  it('O01 · não existe o PIN do protótipo: nenhum campo de 1 dígito nem a dica 2026', () => {
    montar()
    expect(screen.queryByText(/PIN/)).not.toBeInTheDocument()
    expect(screen.queryByText(/2026/)).not.toBeInTheDocument()
    expect(document.querySelectorAll('input[maxlength="1"]')).toHaveLength(0)
  })

  it('O01 · "Voltar para a loja" leva para a última loja escolhida', () => {
    localStorage.setItem('smokehouse.loja.sigla', JSON.stringify('pnz'))
    montar()
    expect(screen.getByRole('link', { name: 'Voltar para a loja' })).toHaveAttribute('href', '/loja/pnz')
  })

  it('O01 · campos vazios: avisa em cada campo e não chama o servidor', () => {
    montar()
    fireEvent.click(botaoEntrar())
    expect(screen.getByText('Informe o usuário')).toBeInTheDocument()
    expect(screen.getByText('Informe a senha')).toBeInTheDocument()
    expect(fake().supabase.auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('O01 · senha errada: "Usuário ou senha incorretos" e limpa a senha', async () => {
    prepararBanco()
    montar()
    await entrarCom('lucas', 'errada')
    expect(await screen.findByText('Usuário ou senha incorretos')).toBeInTheDocument()
    expect(senha()).toHaveValue('')
    expect(senha()).toHaveAttribute('aria-invalid', 'true')
  })

  it('O01 · entra com o login do sistema e abre a visão geral', async () => {
    prepararBanco()
    const r = montar()
    await entrarCom('lucas', '123456')
    expect(await screen.findByText('tela da visão geral')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos/visao-geral')
    expect(fake().supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'lucas@exemplo.test', password: '123456' })
  })

  it('O01 · volta para a tela que a pessoa pediu antes de entrar', async () => {
    prepararBanco()
    const r = montar('/loja/donos?volta=%2Floja%2Fdonos%2Ffinanceiro%3Floja%3Dpnz')
    await entrarCom('lucas', '123456')
    expect(await screen.findByText('tela do financeiro')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos/financeiro?loja=pnz')
  })

  it('O01 · só com loja.pedidos entra e cai nos pedidos', async () => {
    prepararBanco(['loja.pedidos'])
    montar()
    await entrarCom('lucas', '123456')
    expect(await screen.findByText('tela dos pedidos')).toBeInTheDocument()
  })

  it('O01 · usuário sem loja.painel nem loja.pedidos: avisa e sai do Auth', async () => {
    prepararBanco(['caixa.vender', 'host.acessar'])
    const r = montar()
    await entrarCom('lucas', '123456')
    expect(await screen.findByText('Lucas não tem acesso ao painel dos donos. Entre com outro usuário.')).toBeInTheDocument()
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(r.rotaAtual()).toBe('/loja/donos')
  })

  it('O01 · sem conexão: aviso geral', async () => {
    prepararBanco()
    montar()
    fake().definirFalhaRede(true)
    await entrarCom('lucas', '123456')
    expect(await screen.findAllByText('Sem conexão com o servidor')).not.toHaveLength(0)
  })

  it('O01 · quem já está logado com a permissão passa direto, sem pedir a senha de novo', async () => {
    definirSessaoTeste({ permissoes: ['loja.painel'] })
    const r = montar()
    expect(await screen.findByText('tela da visão geral')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos/visao-geral')
  })

  it('O01 · logado sem a permissão: mostra o aviso e deixa entrar com outro usuário', async () => {
    definirSessaoTeste({ nome: 'Ana', permissoes: ['caixa.vender'] })
    montar()
    expect(await screen.findByText('Ana não tem permissão para o painel dos donos. Entre com outro usuário.')).toBeInTheDocument()
    expect(usuario()).toBeInTheDocument()
  })

  it('O01 · a senha nunca vai para a URL nem para o armazenamento do aparelho', async () => {
    prepararBanco()
    const r = montar()
    await entrarCom('lucas', '123456')
    await screen.findByText('tela da visão geral')
    expect(r.rotaAtual()).not.toContain('123456')
    expect(JSON.stringify({ ...localStorage })).not.toContain('123456')
  })
})
