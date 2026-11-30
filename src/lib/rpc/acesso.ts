// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { MinhaSessao } from './tipos-retorno'

void ErroRpc
void primeira

/** Hora do servidor (controlável nos testes com set local app.agora).
 * Telas: todas · situação: pronta · público (anon) */
export async function agora(): Promise<Retorno<'agora'>> {
  return await chamar('agora', undefined)
}

/** Usuários que podem autorizar a ação (Administrador, Gerente, Supervisor de caixa; só Administrador nas de senha do administrador).
 * Telas: D09 · situação: pronta */
export async function autorizadores(args: Args<'autorizadores'>): Promise<Retorno<'autorizadores'>> {
  return await chamar('autorizadores', args)
}

/** Confere a senha de quem autoriza e devolve um token de uso único válido por 2 minutos.
 * Telas: D09,D12,D17,D21,H03,H05,H10,H15,N06 · situação: pronta */
export async function autorizar(args: Args<'autorizar'>): Promise<Retorno<'autorizar'>> {
  return await chamar('autorizar', args)
}

/** Cria a conta no Auth ou troca a senha (mínimo do GoTrue: 6). Depende de função de borda com service role.
 * Telas: H19 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function definirSenhaUsuario(args: Args<'definir_senha_usuario'>): Promise<Retorno<'definir_senha_usuario'>> {
  return await chamar('definir_senha_usuario', args)
}

/** Login por nome de usuário: devolve o e-mail do Auth (null se não existe ou inativo).
 * Telas: H01,C01,O01 · situação: pronta · público (anon) */
export async function emailDoLogin(args: Args<'email_do_login'>): Promise<Retorno<'email_do_login'>> {
  return await chamar('email_do_login', args)
}

/** Data de hoje no fuso da loja (America/Recife).
 * Telas: todas · situação: pronta · público (anon) */
export async function hoje(): Promise<Retorno<'hoje'>> {
  return await chamar('hoje', undefined)
}

/** Usuário logado, perfil, lojas visíveis (com cidade e UF), terminal fixo e permissões efetivas.
 * Telas: todas · situação: pronta */
export async function minhaSessao(): Promise<MinhaSessao> {
  return (await chamar('minha_sessao', undefined)) as unknown as MinhaSessao
}

/** Permissões efetivas de um usuário e de onde vêm (perfil, ajuste do usuário, principal).
 * Telas: H19 · situação: pronta */
export async function permissoesEfetivas(args?: Args<'permissoes_efetivas'>): Promise<Retorno<'permissoes_efetivas'>> {
  return await chamar('permissoes_efetivas', args)
}

/** Grava o acesso ao HOST (entrar, sair, tela).
 * Telas: H01,todas-host · situação: pronta */
export async function registrarAcesso(args?: Args<'registrar_acesso'>): Promise<Retorno<'registrar_acesso'>> {
  return await chamar('registrar_acesso', args)
}

/** Grava as funções liberadas do perfil e o limite de desconto.
 * Telas: H19 · situação: pronta */
export async function salvarPermissoesPerfil(args: Args<'salvar_permissoes_perfil'>): Promise<Retorno<'salvar_permissoes_perfil'>> {
  return await chamar('salvar_permissoes_perfil', args)
}

/** Ajustes por usuário: {"chave": true|false|null} (null volta ao padrão do perfil).
 * Telas: H19 · situação: pronta */
export async function salvarPermissoesUsuario(args: Args<'salvar_permissoes_usuario'>): Promise<Retorno<'salvar_permissoes_usuario'>> {
  return await chamar('salvar_permissoes_usuario', args)
}

/** Cria ou edita usuário (nome e login sem repetir, principal protegido, não desativa quem está com caixa aberto). A conta do Auth e a senha ficam com definir_senha_usuario.
 * Telas: H19 · situação: pronta */
export async function salvarUsuario(args: Args<'salvar_usuario'>): Promise<Retorno<'salvar_usuario'>> {
  return await chamar('salvar_usuario', args)
}
