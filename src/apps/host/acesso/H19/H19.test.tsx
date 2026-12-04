import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH19 } from './fonte'
import { criarFonteMemoria, type FonteMemoria, type OpcoesMemoria } from './memoria'
import rota from './rota'
import Tela from './Tela'

// A grade de permissões tem 62 funções × 5 perfis: no jsdom cada clique custa mais que o padrão de 5 s.
vi.setConfig({ testTimeout: 30000 })
configure({ asyncUtilTimeout: 5000 })

let fonte: FonteMemoria

async function abrir(o: OpcoesMemoria = {}) {
  fonte = criarFonteMemoria(o)
  usarFonteH19(fonte)
  renderComRoteador(<Tela />, { url: '/host/usuarios' })
  await screen.findByRole('grid', { name: 'Usuários' })
  // ajustes do usuário selecionado
  await waitFor(() => expect(fonte.chamadas.some((c) => c.nome === 'ajustesDoUsuario')).toBe(true))
}

const chamadas = (nome: string) => fonte.chamadas.filter((c) => c.nome === nome)
const janela = (nome: string | RegExp) => screen.getByRole('dialog', { name: nome })
const linha = (nome: string) => screen.getAllByRole('row').find((r) => within(r).queryByText(nome, { exact: true }))!

function preencher(j: HTMLElement, campos: Record<string, string>) {
  for (const [rotulo, valor] of Object.entries(campos)) fireEvent.change(within(j).getByLabelText(rotulo, { exact: true }), { target: { value: valor } })
}

beforeEach(() => {
  definirSessaoTeste({ perfil: 'administrador', principal: true, permissoes: ['host.acessar', 'usuarios.gerenciar'] })
})
afterEach(() => usarFonteH19())

describe('RT-04 · H19 · rota e lista', () => {
  it('RT-04 · rota /host/usuarios só com usuarios.gerenciar (sem a permissão a tela não aparece)', () => {
    expect(rota).toMatchObject({ codigo: 'H19', app: 'host', caminho: 'usuarios', permissao: 'usuarios.gerenciar' })
    expect(rota.semMoldura).toBeUndefined()
  })

  it('RT-04 · usuários com perfil, loja, terminal fixo e situação; principal e caixa aberto avisados', async () => {
    await abrir()
    expect(screen.getByText('Administrador principal: Lucas, com tudo liberado sempre')).toBeInTheDocument()
    const arthur = linha('Arthur')
    expect(within(arthur).getByText('Operador de caixa')).toBeInTheDocument()
    expect(within(arthur).getByText('Terminal 01')).toBeInTheDocument()
    expect(within(arthur).getByText(/PNZ/)).toBeInTheDocument()
    expect(within(arthur).getByText('Ativo')).toBeInTheDocument()
    expect(within(linha('Júlia')).getByText('Inativo')).toBeInTheDocument()
    expect(within(linha('Lucas')).getByText(/As duas/)).toBeInTheDocument()
    expect(screen.getByText(/Arthur e Ana estão com o caixa aberto e não podem ser desativados/)).toBeInTheDocument()
  })
})

describe('RT-04 · H19 · Novo usuário e Editar', () => {
  it('RT-04 · nome repetido, senha com menos de 6 dígitos e confirmação diferente são recusados sem ir ao banco', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }))
    const j = janela('Novo usuário')
    preencher(j, { Nome: 'carla', Senha: '12', 'Confirmar senha': '13' })
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(within(j).getByText('Já existe um usuário com esse nome')).toBeInTheDocument()
    expect(within(j).getByText('A senha precisa ter no mínimo 6 dígitos')).toBeInTheDocument()
    expect(within(j).getByText('As senhas não conferem')).toBeInTheDocument()
    expect(chamadas('salvarUsuario')).toHaveLength(0)
  })

  it('RT-04 · senha em branco no novo usuário pede a senha', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }))
    const j = janela('Novo usuário')
    preencher(j, { Nome: 'Bruno' })
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(within(j).getByText('Informe a senha')).toBeInTheDocument()
  })

  it('RT-04 · novo usuário: sugere o login, grava perfil, loja e terminal fixo e define a senha', async () => {
    await abrir({ senhaPronta: true })
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }))
    const j = janela('Novo usuário')
    preencher(j, { Nome: 'Bruno Lima', Senha: '445566', 'Confirmar senha': '445566' })
    expect(within(j).getByLabelText('Usuário para entrar')).toHaveValue('bruno')
    preencher(j, { Perfil: 'perfil-sup', 'Terminal fixo': 'term-pnz-02' })
    expect(within(j).getByText('Hoje é de Ana; passa para este usuário')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(await screen.findByText('Usuário Bruno Lima cadastrado')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    const [d] = chamadas('salvarUsuario')[0].args as [Record<string, unknown>]
    expect(d).toMatchObject({ id: null, nome: 'Bruno Lima', login: 'bruno', perfilId: 'perfil-sup', lojaId: 'loja-pnz', terminalId: 'term-pnz-02', ativo: true })
    const novo = fonte.estado.usuarios.find((u) => u.nome === 'Bruno Lima')!
    expect(fonte.estado.senhas[novo.id]).toBe('445566')
    expect(within(linha('Bruno Lima')).getByText('Terminal 02')).toBeInTheDocument()
    expect(within(linha('Ana')).getByText('Nenhum')).toBeInTheDocument()
  })

  it('RT-04 · definir_senha_usuario ainda não implementado: o usuário fica salvo, a janela avisa e repetir não cria outro', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }))
    preencher(janela('Novo usuário'), { Nome: 'Bruno', Senha: '445566', 'Confirmar senha': '445566' })
    fireEvent.click(within(janela('Novo usuário')).getByRole('button', { name: /Salvar/ }))
    const j = await screen.findByRole('dialog', { name: 'Editar usuário · Bruno' })
    expect(within(j).getByText('Usuário salvo, mas a senha não foi gravada')).toBeInTheDocument()
    expect(within(j).getByText(/O servidor ainda não grava senhas/)).toBeInTheDocument()
    expect(linha('Bruno')).toBeTruthy()
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(chamadas('salvarUsuario')).toHaveLength(2))
    const [segunda] = chamadas('salvarUsuario')[1].args as [{ id: string | null }]
    expect(segunda.id).toBe(fonte.estado.usuarios.find((u) => u.nome === 'Bruno')!.id)
    expect(fonte.estado.usuarios.filter((u) => u.nome === 'Bruno')).toHaveLength(1)
  })

  it('RT-04 · com e-mail, pede a conta no Auth à função usuarios-admin (stub) e avisa enquanto ela não existe', async () => {
    await abrir({ senhaPronta: true })
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }))
    preencher(janela('Novo usuário'), { Nome: 'Bruno', 'E-mail (opcional)': 'bruno@exemplo.test', Senha: '445566', 'Confirmar senha': '445566' })
    fireEvent.click(within(janela('Novo usuário')).getByRole('button', { name: /Salvar/ }))
    const j = await screen.findByRole('dialog', { name: 'Editar usuário · Bruno' })
    expect(within(j).getByText('Usuário salvo, mas a conta para entrar não foi criada')).toBeInTheDocument()
    expect(chamadas('criarConta')[0].args[0]).toMatchObject({ email: 'bruno@exemplo.test', senha: '445566' })
  })

  it('RT-04 · editar com a senha em branco mantém a atual (não chama definir_senha_usuario)', async () => {
    await abrir({ senhaPronta: true })
    fireEvent.doubleClick(linha('Carla'))
    const j = janela('Editar usuário · Carla')
    preencher(j, { Nome: 'Carla Souza' })
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(await screen.findByText('Usuário Carla Souza salvo')).toBeInTheDocument()
    expect(chamadas('definirSenha')).toHaveLength(0)
    expect(linha('Carla Souza')).toBeTruthy()
  })

  it('RT-04 · administrador principal: perfil e Ativo travados', async () => {
    await abrir()
    fireEvent.doubleClick(linha('Lucas'))
    const j = janela('Editar usuário · Lucas')
    expect(within(j).getByLabelText('Perfil')).toBeDisabled()
    expect(within(j).getByRole('switch', { name: /Ativo/ })).toBeDisabled()
    expect(within(j).getByText('O administrador não pode ser desativado nem mudar de perfil')).toBeInTheDocument()
  })

  it('RT-04 · quem está com o caixa aberto não pode ser desativado', async () => {
    await abrir()
    fireEvent.doubleClick(linha('Arthur'))
    const j = janela('Editar usuário · Arthur')
    expect(within(j).getByRole('switch', { name: /Ativo/ })).toBeDisabled()
    expect(within(j).getByText('Está com o caixa aberto e não pode ser desativado')).toBeInTheDocument()
  })

  it('RT-04 · desativar quem não tem caixa aberto grava ativo = false', async () => {
    await abrir()
    fireEvent.doubleClick(linha('Carla'))
    const j = janela('Editar usuário · Carla')
    fireEvent.click(within(j).getByRole('switch', { name: /Ativo/ }))
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    await screen.findByText('Usuário Carla salvo')
    expect(within(linha('Carla')).getByText('Inativo')).toBeInTheDocument()
  })

  it('RT-04 · recusa do banco aparece no campo certo', async () => {
    await abrir()
    fonte.salvarUsuario = async () => {
      throw new ErroRpc('caixa_aberto', 'Quem está com o caixa aberto não pode ser desativado')
    }
    fireEvent.doubleClick(linha('Carla'))
    const j = janela('Editar usuário · Carla')
    fireEvent.click(within(j).getByRole('switch', { name: /Ativo/ }))
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(await within(j).findByText('Quem está com o caixa aberto não pode ser desativado', { selector: 'p.text-erro' })).toBeInTheDocument()
  })
})

describe('RT-04 · H19 · permissões por perfil', () => {
  it('RT-04 · Administrador tem tudo marcado e travado; limite "Sem limite"', async () => {
    await abrir()
    const c = screen.getByRole('checkbox', { name: 'Fazer backup · Administrador' })
    expect(c).toBeChecked()
    expect(c).toBeDisabled()
    expect(screen.getByText('Sem limite')).toBeInTheDocument()
  })

  it('RT-04 · marcar uma função e mudar o limite: Salvar alterações grava o perfil pela RPC', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fazer backup · Gerente' }))
    fireEvent.change(screen.getByLabelText('Limite de desconto · Operador de caixa'), { target: { value: '7,5' } })
    expect(screen.getByText('perfis alterados')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Permissões dos perfis salvas')).toBeInTheDocument()
    const ger = chamadas('salvarPermissoesPerfil').find((c) => c.args[0] === 'perfil-ger')!
    expect(ger.args[1]).toContain('backup.fazer')
    expect(ger.args[2]).toBeNull()
    const op = chamadas('salvarPermissoesPerfil').find((c) => c.args[0] === 'perfil-op')!
    expect(op.args[2]).toBe(7.5)
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull()
  })

  it('RT-04 · limite fora de 0 a 100% não grava', async () => {
    await abrir()
    fireEvent.change(screen.getByLabelText('Limite de desconto · Gerente'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Limite de desconto de Gerente: de 0 a 100%')).toBeInTheDocument()
    expect(chamadas('salvarPermissoesPerfil')).toHaveLength(0)
  })

  it('RT-04 · Descartar volta ao que está gravado', async () => {
    await abrir()
    const c = screen.getByRole('checkbox', { name: 'Sangria · Faturista' })
    fireEvent.click(c)
    expect(c).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(screen.getByRole('checkbox', { name: 'Sangria · Faturista' })).not.toBeChecked()
  })
})

describe('RT-04 · H19 · permissões por usuário', () => {
  async function porUsuario(nome: string) {
    fireEvent.click(screen.getByRole('tab', { name: /Por usuário/ }))
    fireEvent.click(linha(nome))
    await screen.findByRole('table', { name: `Permissões de ${nome}` })
  }

  it('RT-04 · ajuste sobre o perfil: marcar libera além do perfil, desmarcar volta ao padrão', async () => {
    await abrir()
    await porUsuario('Arthur')
    const tabela = screen.getByRole('table', { name: 'Permissões de Arthur' })
    const rel = within(tabela).getByRole('checkbox', { name: 'Relatórios · Arthur' })
    expect(rel).not.toBeChecked()
    fireEvent.click(rel)
    expect(rel).toBeChecked()
    expect(within(tabela).getByText('Liberada além do perfil')).toBeInTheDocument()
    fireEvent.click(rel)
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull()
    fireEvent.click(within(tabela).getByRole('checkbox', { name: 'Sangria · Arthur' }))
    expect(within(tabela).getByText('Tirada do perfil')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Permissões de Arthur salvas')).toBeInTheDocument()
    expect(chamadas('salvarAjustes')[0].args.slice(0, 2)).toEqual(['u-arthur', { 'caixa.sangria': false }])
  })

  it('RT-04 · tirar um ajuste que já existia manda null (volta ao perfil)', async () => {
    await abrir()
    await porUsuario('Carla')
    const tabela = screen.getByRole('table', { name: 'Permissões de Carla' })
    expect(within(tabela).getByText('Liberada além do perfil')).toBeInTheDocument()
    fireEvent.click(within(tabela).getByRole('checkbox', { name: 'Relatórios · Carla' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('Permissões de Carla salvas')
    expect(chamadas('salvarAjustes')[0].args[1]).toEqual({ 'relatorios.ver': null })
  })

  it('RT-04 · administrador principal: tudo liberado e travado; mostra de quem é a senha pedida', async () => {
    await abrir()
    await porUsuario('Lucas')
    const tabela = screen.getByRole('table', { name: 'Permissões de Lucas' })
    const c = within(tabela).getByRole('checkbox', { name: 'Fazer backup · Lucas' })
    expect(c).toBeChecked()
    expect(c).toBeDisabled()
    expect(screen.getByText('Administrador principal: tudo liberado sempre')).toBeInTheDocument()
    expect(within(tabela).getByText('Sem ela, pede senha do')).toBeInTheDocument()
  })

  it('RT-04 · trocar de usuário com alteração pendente pergunta antes de descartar', async () => {
    await abrir()
    await porUsuario('Arthur')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Relatórios · Arthur' }))
    fireEvent.click(linha('Ana'))
    const sn = janela('Alterações não salvas')
    fireEvent.click(within(sn).getByRole('button', { name: /Voltar/ }))
    expect(screen.getByRole('table', { name: 'Permissões de Arthur' })).toBeInTheDocument()
    fireEvent.click(linha('Ana'))
    fireEvent.click(within(janela('Alterações não salvas')).getByRole('button', { name: /Descartar/ }))
    expect(await screen.findByRole('table', { name: 'Permissões de Ana' })).toBeInTheDocument()
  })
})

describe('RT-04 · H19 · função sem permissão pede a senha de quem tem', () => {
  it('RT-04 · quem tem a permissão passa direto (nenhuma senha pedida)', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fazer backup · Gerente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('Permissões dos perfis salvas')
    expect(chamadas('autorizar')).toHaveLength(0)
    expect(chamadas('salvarPermissoesPerfil')[0].args[3]).toBeNull()
  })

  it('RT-04 · sem a permissão: senha do administrador, senha errada recusada, certa grava com token; uma senha para o lote', async () => {
    await abrir({ pedeSenha: true })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fazer backup · Gerente' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Relatórios · Supervisor de caixa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    expect(within(s).getByText('Alterar as permissões do perfil Gerente')).toBeInTheDocument()
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '0000' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await within(s).findByText('Senha do administrador incorreta')).toBeInTheDocument()
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Permissões dos perfis salvas')).toBeInTheDocument()
    expect(fonte.estado.perfilPermissoes['perfil-ger']).toContain('backup.fazer')
    expect(fonte.estado.perfilPermissoes['perfil-sup']).toContain('relatorios.ver')
    // dois perfis, uma janela de senha, um token novo para cada RPC
    expect(chamadas('autorizar')).toHaveLength(3)
    expect([...fonte.estado.tokens.values()].filter((t) => t.usado)).toHaveLength(2)
  })

  it('RT-04 · fechar a senha (Esc) não grava nem mostra erro', async () => {
    await abrir({ pedeSenha: true })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fazer backup · Gerente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    await act(async () => {
      fireEvent.keyDown(s, { key: 'Escape' })
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('As permissões não foram salvas')).toBeNull()
    expect(fonte.estado.perfilPermissoes['perfil-ger']).not.toContain('backup.fazer')
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeInTheDocument()
  })
})
