import { render, screen, act } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { SupabaseFalso } from './supabase-falso'
import { minhaSessaoFalsa } from './supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('./supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})

import { ExigeLogin, ExigePermissao, entrar, lerEstado, registrarAcesso, sair, temPermissao, trocarLoja, ErroSessao } from './index'
import { montarSessao, temPermissaoEm } from './montar'
import { definirSessaoTeste, reiniciarSessaoTeste, criarSessaoTeste } from './testes'
import { usuariosLembrados, ultimaLoja } from './aparelho'

const fake = () => f.atual!

const PNZ = { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', uf: 'PE' }
const LEM = { id: 'loja-lem', codigo: 'LEM', nome: 'Smoke House LEM', uf: 'BA' }
const linhasLoja = [
  { ...PNZ, cidade: 'Petrolina' },
  { ...LEM, cidade: 'Luís Eduardo Magalhães' },
]
const terminais = [
  { id: 't-pnz-1', loja_id: 'loja-pnz', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  { id: 't-pnz-2', loja_id: 'loja-pnz', numero: 2, nome: 'Terminal 02', serie_nfce: 2, ativo: false },
  { id: 't-lem-1', loja_id: 'loja-lem', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
]

beforeEach(() => {
  fake().limpar()
  reiniciarSessaoTeste()
  localStorage.clear()
})

describe('RT-01 · sessão · montarSessao', () => {
  it('usa a loja do usuário quando ele é de uma loja só, com a cidade', () => {
    const s = montarSessao(
      { bruta: minhaSessaoFalsa({ lojaId: 'loja-lem', lojas: [LEM] }), lojas: linhasLoja, terminais },
      { lojaId: 'loja-pnz' },
    )
    expect(s.loja).toEqual({ id: 'loja-lem', sigla: 'LEM', nome: 'Smoke House LEM', uf: 'BA', cidade: 'Luís Eduardo Magalhães' })
    expect(s.lojas).toHaveLength(1)
    expect(s.permissoes).toBeInstanceOf(Set)
    expect(s.usuario.perfil.limiteDesconto).toBe(20)
  })

  it('quem vê as duas lojas fica na preferida do aparelho', () => {
    const bruta = minhaSessaoFalsa({ lojaId: null, lojas: [LEM, PNZ] })
    expect(montarSessao({ bruta, lojas: linhasLoja, terminais }, { lojaId: 'loja-pnz' }).loja.sigla).toBe('PNZ')
    expect(montarSessao({ bruta, lojas: linhasLoja, terminais }, {}).loja.sigla).toBe('LEM')
  })

  it('sem preferência, segue a loja do terminal do aparelho', () => {
    const bruta = minhaSessaoFalsa({ lojaId: null, lojas: [LEM, PNZ] })
    const s = montarSessao({ bruta, lojas: linhasLoja, terminais }, { terminalId: 't-pnz-1' })
    expect(s.loja.sigla).toBe('PNZ')
    expect(s.terminal).toEqual({ id: 't-pnz-1', numero: 1, nome: 'Terminal 01', lojaId: 'loja-pnz', serieNfce: 1 })
  })

  it('terminal inativo ou de outra loja não vale; cai no terminal fixo do usuário', () => {
    const fixo = { id: 't-pnz-1', numero: 1, nome: 'Terminal 01', loja_id: 'loja-pnz', serie_nfce: 1 }
    const bruta = minhaSessaoFalsa({ lojaId: 'loja-pnz', terminalFixo: fixo })
    expect(montarSessao({ bruta, lojas: linhasLoja, terminais }, { terminalId: 't-pnz-2' }).terminal?.id).toBe('t-pnz-1')
    expect(montarSessao({ bruta, lojas: linhasLoja, terminais }, { terminalId: 't-lem-1' }).terminal?.id).toBe('t-pnz-1')
    const semFixo = minhaSessaoFalsa({ lojaId: 'loja-pnz' })
    expect(montarSessao({ bruta: semFixo, lojas: linhasLoja, terminais }, { terminalId: 't-lem-1' }).terminal).toBeNull()
  })

  it('sem nenhuma loja visível recusa', () => {
    expect(() => montarSessao({ bruta: minhaSessaoFalsa({ lojas: [] }), lojas: [], terminais: [] })).toThrow(ErroSessao)
  })

  it('cidade fica null se a leitura de lojas falhou', () => {
    expect(montarSessao({ bruta: minhaSessaoFalsa(), lojas: [], terminais: [] }).loja.cidade).toBeNull()
  })
})

describe('RT-01 · sessão · temPermissao', () => {
  it('sem chave é livre; principal tem tudo; sem sessão nada', () => {
    const s = criarSessaoTeste({ permissoes: ['host.acessar'] })
    expect(temPermissaoEm(s, undefined)).toBe(true)
    expect(temPermissaoEm(s, 'host.acessar')).toBe(true)
    expect(temPermissaoEm(s, 'config.editar')).toBe(false)
    expect(temPermissaoEm(criarSessaoTeste({ principal: true }), 'config.editar')).toBe(true)
    expect(temPermissaoEm(null, undefined)).toBe(false)
  })

  it('temPermissao() lê o estado atual', () => {
    definirSessaoTeste({ permissoes: ['host.caixas'] })
    expect(temPermissao('host.caixas')).toBe(true)
    expect(temPermissao('usuarios.gerenciar')).toBe(false)
  })
})

describe('RT-01 · sessão · entrar e sair (Auth falso)', () => {
  function prepararBanco(permissoes = ['host.acessar']) {
    fake().contas.push({ email: 'lucas@exemplo.test', senha: '123456', authId: 'auth-1' })
    fake().rpcs.set('email_do_login', (a) => ({ data: String(a?.p_login).toLowerCase() === 'lucas' ? 'lucas@exemplo.test' : null, error: null }))
    fake().rpcs.set('minha_sessao', () => ({ data: minhaSessaoFalsa({ permissoes }), error: null }))
    fake().tabelas.set('lojas', linhasLoja)
    fake().tabelas.set('terminais', terminais)
  }

  it('login por usuário: acha o e-mail, entra e carrega a sessão', async () => {
    prepararBanco()
    const s = await entrar({ usuario: ' Lucas ', senha: '123456' })
    expect(fake().supabase.rpc).toHaveBeenCalledWith('email_do_login', { p_login: 'Lucas' })
    expect(fake().supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'lucas@exemplo.test', password: '123456' })
    expect(s.usuario.nome).toBe('Lucas')
    expect(s.loja.cidade).toBe('Petrolina')
    expect(lerEstado().situacao).toBe('pronta')
    expect(ultimaLoja.ler()).toEqual({ sigla: 'PNZ', cidade: 'Petrolina', uf: 'PE' })
  })

  it('com e-mail vai direto ao Auth', async () => {
    prepararBanco()
    await entrar({ usuario: 'lucas@exemplo.test', senha: '123456' })
    expect(fake().supabase.rpc).not.toHaveBeenCalledWith('email_do_login', expect.anything())
  })

  it('usuário que não existe e senha errada dão a mesma mensagem', async () => {
    prepararBanco()
    await expect(entrar({ usuario: 'ninguem', senha: '123456' })).rejects.toMatchObject({ codigo: 'credenciais', message: 'Usuário ou senha incorretos' })
    await expect(entrar({ usuario: 'lucas', senha: 'errada' })).rejects.toMatchObject({ codigo: 'credenciais', message: 'Usuário ou senha incorretos' })
  })

  it('campos vazios recusam antes de chamar o servidor', async () => {
    await expect(entrar({ usuario: '  ', senha: 'x' })).rejects.toMatchObject({ codigo: 'usuario_vazio' })
    await expect(entrar({ usuario: 'lucas', senha: '' })).rejects.toMatchObject({ codigo: 'senha_vazia' })
    expect(fake().supabase.rpc).not.toHaveBeenCalled()
  })

  it('sem rede: "Sem conexão com o servidor"', async () => {
    prepararBanco()
    fake().definirFalhaRede(true)
    await expect(entrar({ usuario: 'lucas', senha: '123456' })).rejects.toMatchObject({ codigo: 'sem_conexao' })
  })

  it('usuário inativo no banco: recusa com a mensagem do banco e sai do Auth', async () => {
    prepararBanco()
    fake().rpcs.set('minha_sessao', () => ({ data: null, error: { message: 'Usuário inativo', hint: 'usuario_inativo' } }))
    await expect(entrar({ usuario: 'lucas', senha: '123456' })).rejects.toMatchObject({ codigo: 'usuario_inativo', message: 'Usuário inativo' })
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('sair só neste aparelho e fica anônimo', async () => {
    prepararBanco()
    await entrar({ usuario: 'lucas', senha: '123456' })
    await sair()
    expect(fake().supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(lerEstado().situacao).toBe('anonimo')
  })

  it('trocar de loja (quem vê as duas) e lembrar no aparelho', async () => {
    prepararBanco()
    fake().rpcs.set('minha_sessao', () => ({ data: minhaSessaoFalsa({ lojaId: null, lojas: [LEM, PNZ] }), error: null }))
    const s = await entrar({ usuario: 'lucas', senha: '123456' })
    expect(s.loja.sigla).toBe('LEM')
    const nova = trocarLoja('loja-pnz')
    expect(nova?.loja.sigla).toBe('PNZ')
    expect(localStorage.getItem('smoke.pdv.loja')).toBe('loja-pnz')
    expect(trocarLoja('loja-que-nao-existe')).toBeNull()
  })
})

describe('RT-01 · sessão · acessos', () => {
  it('não grava a mesma tela duas vezes seguidas; entrar zera', async () => {
    await registrarAcesso('H03', 'tela', 'u-1')
    await registrarAcesso('H03', 'tela', 'u-1')
    await registrarAcesso('H02', 'tela', 'u-1')
    await registrarAcesso('H01', 'entrar')
    await registrarAcesso('H02', 'tela', 'u-1')
    const chamadas = fake().supabase.rpc.mock.calls.filter((c) => c[0] === 'registrar_acesso').map((c) => c[1])
    expect(chamadas).toEqual([
      { p_tela: 'H03', p_acao: 'tela' },
      { p_tela: 'H02', p_acao: 'tela' },
      { p_tela: 'H01', p_acao: 'entrar' },
      { p_tela: 'H02', p_acao: 'tela' },
    ])
  })

  it('falha no log não derruba a tela', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    fake().rpcs.set('registrar_acesso', () => ({ data: null, error: { message: 'falhou' } }))
    await expect(registrarAcesso('H02', 'tela', 'u-1')).resolves.toBeUndefined()
    aviso.mockRestore()
  })
})

describe('RT-01 · sessão · usuários lembrados no aparelho', () => {
  it('guarda só login e nome, o último primeiro, sem repetir', () => {
    usuariosLembrados.lembrar({ login: 'ana', nome: 'Ana' })
    usuariosLembrados.lembrar({ login: 'lucas', nome: 'Lucas' })
    usuariosLembrados.lembrar({ login: 'ANA', nome: 'Ana' })
    expect(usuariosLembrados.ler()).toEqual([
      { login: 'ANA', nome: 'Ana' },
      { login: 'lucas', nome: 'Lucas' },
    ])
  })
})

describe('RT-01 · sessão · ExigeLogin e ExigePermissao', () => {
  function montar(elemento: React.ReactNode, inicio = '/host/caixas?dia=2026-11-30') {
    const router = createMemoryRouter(
      [
        { path: '/host/caixas', element: elemento },
        { path: '/host/entrar', element: <p>tela de entrar</p> },
      ],
      { initialEntries: [inicio] },
    )
    render(<RouterProvider router={router} />)
    return router
  }

  it('sem login leva para /host/entrar guardando de onde veio', async () => {
    definirSessaoTeste({ situacao: 'anonimo' })
    const router = montar(
      <ExigeLogin>
        <p>conteúdo</p>
      </ExigeLogin>,
    )
    expect(await screen.findByText('tela de entrar')).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?volta=${encodeURIComponent('/host/caixas?dia=2026-11-30')}`)
  })

  it('carregando não mostra nada; pronta mostra os filhos', () => {
    definirSessaoTeste({ situacao: 'carregando' })
    montar(
      <ExigeLogin carregando={<p>carregando</p>}>
        <p>conteúdo</p>
      </ExigeLogin>,
    )
    expect(screen.getByText('carregando')).toBeInTheDocument()
    act(() => definirSessaoTeste({ permissoes: [] }))
    expect(screen.getByText('conteúdo')).toBeInTheDocument()
  })

  it('ExigePermissao esconde o que o usuário não pode', () => {
    definirSessaoTeste({ permissoes: ['host.caixas'] })
    montar(
      <>
        <ExigePermissao chave="host.caixas">
          <p>pode</p>
        </ExigePermissao>
        <ExigePermissao chave="caixa.desfazer_divergencia" senao={<p>não pode</p>}>
          <p>desfazer</p>
        </ExigePermissao>
      </>,
    )
    expect(screen.getByText('pode')).toBeInTheDocument()
    expect(screen.getByText('não pode')).toBeInTheDocument()
    expect(screen.queryByText('desfazer')).not.toBeInTheDocument()
  })
})
