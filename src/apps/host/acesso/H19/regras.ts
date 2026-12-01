// Regras de tela da H19 (as de verdade estão no banco: salvar_usuario, salvar_permissoes_*). Aqui só o que
// evita ida ao servidor à toa e o que a tela precisa para desenhar.
import type { AjustesUsuario, DadosH19, DadosUsuario, PermissaoH19, UsuarioH19 } from './tipos'

export const SENHA_MINIMA = 4
export const LOGIN_VALIDO = /^[a-z0-9._-]{2,40}$/

const AREAS: [string, string][] = [
  ['caixa', 'Caixa'],
  ['venda', 'Venda'],
  ['clientes', 'Clientes'],
  ['estoque', 'Estoque e produtos'],
  ['financeiro', 'Financeiro'],
  ['host', 'Retaguarda'],
  ['fiscal', 'Fiscal'],
  ['loja', 'Loja virtual'],
]

export function tituloArea(area: string): string {
  return AREAS.find(([a]) => a === area)?.[1] ?? area.charAt(0).toUpperCase() + area.slice(1)
}

export interface GrupoPermissoes {
  area: string
  titulo: string
  itens: PermissaoH19[]
}

/** Permissões agrupadas por área, na ordem do catálogo. */
export function agruparPorArea(permissoes: PermissaoH19[]): GrupoPermissoes[] {
  const grupos: GrupoPermissoes[] = []
  for (const p of [...permissoes].sort((a, b) => a.ordem - b.ordem)) {
    let g = grupos.find((x) => x.area === p.area)
    if (!g) grupos.push((g = { area: p.area, titulo: tituloArea(p.area), itens: [] }))
    g.itens.push(p)
  }
  return grupos
}

export function textoTipoSenha(tipo: string): string {
  return tipo === 'administrador' ? 'Administrador' : 'Supervisor'
}

export function textoLimite(limite: number, ehAdministrador: boolean): string {
  if (ehAdministrador || limite >= 100) return 'Sem limite'
  return `${String(limite).replace('.', ',')}%`
}

export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** "Júlia Souza" → "julia"; se já existe, "julia.souza", depois "julia2"… */
export function sugerirLogin(nome: string, existentes: string[]): string {
  const partes = semAcento(nome).toLowerCase().replace(/[^a-z0-9\s._-]/g, '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return ''
  const usados = new Set(existentes.map((l) => l.toLowerCase()))
  const candidatos = [partes[0], partes.length > 1 ? `${partes[0]}.${partes[partes.length - 1]}` : null].filter(Boolean) as string[]
  for (const c of candidatos) if (c.length >= 2 && !usados.has(c)) return c.slice(0, 40)
  for (let i = 2; i < 100; i++) {
    const c = `${partes[0]}${i}`
    if (!usados.has(c)) return c
  }
  return partes[0]
}

export interface FormUsuario extends DadosUsuario {
  senha: string
  confirmar: string
}

export type ErrosForm = Partial<Record<'nome' | 'login' | 'email' | 'perfil' | 'terminal' | 'senha' | 'confirmar' | 'ativo' | 'geral', string>>

export function validarUsuario(f: FormUsuario, usuarios: UsuarioH19[]): ErrosForm {
  const e: ErrosForm = {}
  const nome = f.nome.trim()
  const login = f.login.trim().toLowerCase()
  if (!nome) e.nome = 'Informe o nome'
  else if (usuarios.some((u) => u.id !== f.id && u.nome.trim().toLowerCase() === nome.toLowerCase())) e.nome = 'Já existe um usuário com esse nome'
  if (!login) e.login = 'Informe o usuário'
  else if (!LOGIN_VALIDO.test(login)) e.login = 'Usuário com 2 a 40 letras, números, ponto ou traço'
  else if (usuarios.some((u) => u.id !== f.id && u.login.toLowerCase() === login)) e.login = 'Já existe um usuário com esse login'
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'E-mail inválido'
  if (!f.perfilId) e.perfil = 'Escolha o perfil'
  if (!f.id && !f.senha) e.senha = 'Informe a senha'
  else if (f.senha && f.senha.length < SENHA_MINIMA) e.senha = `A senha precisa ter no mínimo ${SENHA_MINIMA} dígitos`
  if (f.senha && f.confirmar !== f.senha) e.confirmar = 'As senhas não conferem'
  return e
}

/** Erro do banco → campo da janela (o texto vem pronto do banco). */
export function campoDoErro(codigo: string): keyof ErrosForm {
  if (codigo.startsWith('nome_')) return 'nome'
  if (codigo.startsWith('login_')) return 'login'
  if (codigo.startsWith('perfil_')) return 'perfil'
  if (codigo === 'terminal_outra_loja') return 'terminal'
  if (codigo === 'principal_protegido' || codigo === 'caixa_aberto') return 'ativo'
  if (codigo === 'senha_curta') return 'senha'
  if (codigo.startsWith('email_')) return 'email'
  return 'geral'
}

/** Permissão vinda do perfil (sem ajuste). */
export function perfilTem(dados: DadosH19, perfilId: string, chave: string): boolean {
  return (dados.perfilPermissoes[perfilId] ?? []).includes(chave)
}

/** Valor que vale para o usuário: principal tudo; senão ajuste próprio, senão o perfil. */
export function efetiva(u: UsuarioH19, ajustes: AjustesUsuario, dados: DadosH19, chave: string): boolean {
  if (u.principal) return true
  return ajustes[chave] ?? perfilTem(dados, u.perfil_id, chave)
}

/**
 * Marcar/desmarcar uma função para o usuário: se o novo valor volta a ser o do perfil, o ajuste some
 * (fica "padrão do perfil"); senão vira ajuste próprio.
 */
export function alternarAjuste(ajustes: AjustesUsuario, chave: string, doPerfil: boolean): AjustesUsuario {
  const agora = ajustes[chave] ?? doPerfil
  const novo = { ...ajustes }
  if (!agora === doPerfil) delete novo[chave]
  else novo[chave] = !agora
  return novo
}

export function voltarAoPadrao(ajustes: AjustesUsuario, chave: string): AjustesUsuario {
  const novo = { ...ajustes }
  delete novo[chave]
  return novo
}

/** O que mandar para salvar_permissoes_usuario: só o que mudou; null = voltar ao perfil. */
export function diferencaAjustes(original: AjustesUsuario, rascunho: AjustesUsuario): Record<string, boolean | null> {
  const r: Record<string, boolean | null> = {}
  for (const k of new Set([...Object.keys(original), ...Object.keys(rascunho)])) {
    const a = original[k]
    const b = rascunho[k]
    if (a === b) continue
    r[k] = b === undefined ? null : b
  }
  return r
}

export function mesmoConjunto(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const s = new Set(a)
  return b.every((x) => s.has(x))
}

export function textoTerminal(dados: DadosH19, terminalId: string | null, comLoja = false): string {
  if (!terminalId) return 'Nenhum'
  const t = dados.terminais.find((x) => x.id === terminalId)
  if (!t) return 'Nenhum'
  if (!comLoja) return t.nome
  const loja = dados.lojas.find((l) => l.id === t.loja_id)
  return loja ? `${t.nome} · ${loja.codigo}` : t.nome
}

export function textoLoja(dados: DadosH19, lojaId: string | null): string {
  if (!lojaId) return 'As duas'
  return dados.lojas.find((l) => l.id === lojaId)?.codigo ?? '—'
}

/** Quem tem o terminal como fixo hoje (o salvar passa o terminal para o usuário editado). */
export function donoDoTerminal(dados: DadosH19, terminalId: string | null, menosUsuario: string | null): UsuarioH19 | undefined {
  if (!terminalId) return undefined
  return dados.usuarios.find((u) => u.terminal_fixo_id === terminalId && u.id !== menosUsuario)
}
