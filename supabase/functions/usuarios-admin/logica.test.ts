// node --test supabase/functions/usuarios-admin/logica.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tratar, type Dependencias } from './logica.ts'

const UID = '11111111-1111-1111-1111-111111111111'
const AUTH = '22222222-2222-2222-2222-222222222222'

function deps(o: Partial<Dependencias> = {}, log: string[] = []): Dependencias {
  return {
    rpcComoUsuario: async (nome, args) => {
      log.push(`usuario:${nome}:${args.p_acao}`)
      return { data: { usuario_id: UID, email: 'novo@loja.com', nome: 'Novo', auth_id: AUTH }, error: null }
    },
    rpcServico: async (nome) => {
      log.push(`servico:${nome}`)
      return { data: null, error: null }
    },
    criarUsuarioAuth: async () => {
      log.push('auth:criar')
      return { id: AUTH }
    },
    trocarSenhaAuth: async () => {
      log.push('auth:trocar')
      return { ok: true }
    },
    ...o,
  }
}

test('criar_conta: confere no banco, cria no Auth e liga o auth_id', async () => {
  const log: string[] = []
  const r = await tratar('POST', true, { acao: 'criar_conta', usuario_id: UID, email: 'novo@loja.com', senha: '123456' }, deps({}, log))
  assert.equal(r.status, 200)
  assert.deepEqual(r.corpo, { auth_id: AUTH })
  assert.deepEqual(log, ['usuario:usuarios_admin_preparar:criar_conta', 'auth:criar', 'servico:usuarios_admin_ligar_conta'])
})

test('sem permissão: o banco recusa e o Auth não é chamado', async () => {
  const log: string[] = []
  const r = await tratar('POST', true, { acao: 'criar_conta', usuario_id: UID, email: 'a@b.com', senha: '123456' }, deps({
    rpcComoUsuario: async () => ({ data: null, error: { hint: 'senha_administrador', message: 'Esta função pede a senha do administrador' } }),
  }, log))
  assert.equal(r.status, 403)
  assert.deepEqual(r.corpo, { codigo: 'senha_administrador', mensagem: 'Esta função pede a senha do administrador' })
  assert.deepEqual(log, [])
})

test('sem JWT: 401 sem chamar nada', async () => {
  const log: string[] = []
  const r = await tratar('POST', false, { acao: 'criar_conta', usuario_id: UID, senha: '123456' }, deps({}, log))
  assert.equal(r.status, 401)
  assert.equal(r.corpo.codigo, 'nao_autenticado')
  assert.deepEqual(log, [])
})

test('ja_tem_conta e email_repetido viram 409', async () => {
  const r1 = await tratar('POST', true, { acao: 'criar_conta', usuario_id: UID, email: 'a@b.com', senha: '123456' }, deps({
    rpcComoUsuario: async () => ({ data: null, error: { hint: 'ja_tem_conta', message: 'Este usuário já tem conta para entrar' } }),
  }))
  assert.equal(r1.status, 409)
  const r2 = await tratar('POST', true, { acao: 'criar_conta', usuario_id: UID, email: 'a@b.com', senha: '123456' }, deps({
    criarUsuarioAuth: async () => ({ erro: 'A user with this email address has already been registered' }),
  }))
  assert.equal(r2.status, 409)
  assert.equal(r2.corpo.codigo, 'email_repetido')
})

test('trocar_senha_auth usa o auth_id devolvido pelo banco', async () => {
  const log: string[] = []
  const r = await tratar('POST', true, { acao: 'trocar_senha_auth', usuario_id: UID, senha: '654321', token: AUTH }, deps({}, log))
  assert.equal(r.status, 200)
  assert.deepEqual(log, ['usuario:usuarios_admin_preparar:trocar_senha_auth', 'auth:trocar'])
})

test('pedido inválido: ação, usuario_id e método', async () => {
  assert.equal((await tratar('POST', true, { acao: 'apagar', usuario_id: UID, senha: 'x' }, deps())).status, 400)
  assert.equal((await tratar('POST', true, { acao: 'criar_conta', usuario_id: 'x', senha: '123456' }, deps())).status, 400)
  assert.equal((await tratar('GET', true, {}, deps())).status, 405)
})
