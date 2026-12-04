import { criarFonteMemoria } from './memoria'
import { alternarAjuste, diferencaAjustes, efetiva, sugerirLogin, textoLimite, validarUsuario, type FormUsuario } from './regras'
import { COLUNAS_USUARIO } from './fonte'

const base: FormUsuario = { id: null, nome: 'Bruno', login: 'bruno', email: '', perfilId: 'perfil-op', lojaId: 'loja-pnz', terminalId: null, ativo: true, senha: '123456', confirmar: '123456' }

describe('RT-04 · H19 · regras da tela', () => {
  it('RT-04 · senha mínimo 6 dígitos; em branco mantém só na edição', async () => {
    const { usuarios } = await criarFonteMemoria().carregar()
    expect(validarUsuario(base, usuarios)).toEqual({})
    expect(validarUsuario({ ...base, senha: '12345', confirmar: '12345' }, usuarios).senha).toBe('A senha precisa ter no mínimo 6 dígitos')
    expect(validarUsuario({ ...base, senha: '', confirmar: '' }, usuarios).senha).toBe('Informe a senha')
    expect(validarUsuario({ ...base, id: 'u-carla', nome: 'Carla', login: 'carla', senha: '', confirmar: '' }, usuarios)).toEqual({})
  })

  it('RT-04 · nome e login sem repetir (sem diferença de maiúsculas), o próprio não conta', async () => {
    const { usuarios } = await criarFonteMemoria().carregar()
    expect(validarUsuario({ ...base, nome: 'ANA' }, usuarios).nome).toBe('Já existe um usuário com esse nome')
    expect(validarUsuario({ ...base, login: 'arthur' }, usuarios).login).toBe('Já existe um usuário com esse login')
    expect(validarUsuario({ ...base, login: 'Com Espaço' }, usuarios).login).toMatch(/2 a 40/)
    expect(validarUsuario({ ...base, id: 'u-ana', nome: 'Ana', login: 'ana', senha: '', confirmar: '' }, usuarios)).toEqual({})
  })

  it('RT-04 · login sugerido sem acento e sem repetir', () => {
    expect(sugerirLogin('Júlia Souza', [])).toBe('julia')
    expect(sugerirLogin('Júlia Souza', ['julia'])).toBe('julia.souza')
    expect(sugerirLogin('Ana', ['ana'])).toBe('ana2')
  })

  it('RT-04 · ajuste por usuário: diferente do perfil vira ajuste; igual some', () => {
    let a = alternarAjuste({}, 'relatorios.ver', false)
    expect(a).toEqual({ 'relatorios.ver': true })
    a = alternarAjuste(a, 'relatorios.ver', false)
    expect(a).toEqual({})
    expect(alternarAjuste({}, 'caixa.sangria', true)).toEqual({ 'caixa.sangria': false })
  })

  it('RT-04 · só o que mudou vai para salvar_permissoes_usuario; tirar ajuste = null', () => {
    expect(diferencaAjustes({ a: true, b: false }, { a: true, c: true })).toEqual({ b: null, c: true })
    expect(diferencaAjustes({ a: true }, { a: true })).toEqual({})
  })

  it('RT-04 · permissão efetiva: principal tudo; ajuste vence o perfil', async () => {
    const d = await criarFonteMemoria().carregar()
    const lucas = d.usuarios.find((u) => u.principal)!
    const arthur = d.usuarios.find((u) => u.nome === 'Arthur')!
    expect(efetiva(lucas, {}, d, 'backup.fazer')).toBe(true)
    expect(efetiva(arthur, {}, d, 'caixa.sangria')).toBe(true)
    expect(efetiva(arthur, { 'caixa.sangria': false }, d, 'caixa.sangria')).toBe(false)
    expect(efetiva(arthur, { 'relatorios.ver': true }, d, 'relatorios.ver')).toBe(true)
  })

  it('RT-04 · limite do Administrador é "Sem limite"', () => {
    expect(textoLimite(100, true)).toBe('Sem limite')
    expect(textoLimite(7.5, false)).toBe('7,5%')
  })

  it('RT-04 · a leitura de usuários nunca pede senha_hash (coluna privada)', () => {
    expect(COLUNAS_USUARIO).not.toMatch(/senha/)
    expect(COLUNAS_USUARIO).not.toContain('*')
  })
})
