// O que este aparelho lembra entre uma sessão e outra (localStorage). Nada aqui é regra:
// é só conveniência. Toda leitura e escrita protegida, porque o navegador pode bloquear o armazenamento.

const CHAVE_LOJA = 'smoke.pdv.loja'
const CHAVE_TERMINAL = 'smoke.pdv.terminal'
const CHAVE_USUARIOS = 'smoke.pdv.usuarios'
const CHAVE_ULTIMA_LOJA = 'smoke.pdv.ultima-loja'
const MAX_USUARIOS = 8

function ler(chave: string): string | null {
  try {
    return globalThis.localStorage?.getItem(chave) ?? null
  } catch {
    return null
  }
}

function gravar(chave: string, valor: string | null) {
  try {
    if (valor === null) globalThis.localStorage?.removeItem(chave)
    else globalThis.localStorage?.setItem(chave, valor)
  } catch {
    // armazenamento bloqueado: segue sem lembrar
  }
}

function lerJson<T>(chave: string, padrao: T): T {
  const bruto = ler(chave)
  if (!bruto) return padrao
  try {
    return JSON.parse(bruto) as T
  } catch {
    return padrao
  }
}

/** Loja escolhida por quem vê as duas lojas. */
export const lojaPreferida = {
  ler: () => ler(CHAVE_LOJA),
  gravar: (id: string | null) => gravar(CHAVE_LOJA, id),
}

/** Terminal configurado neste aparelho (o app instalado ou o caixa grava). */
export const terminalDoAparelho = {
  ler: () => ler(CHAVE_TERMINAL),
  gravar: (id: string | null) => gravar(CHAVE_TERMINAL, id),
}

export interface UsuarioLembrado {
  login: string
  nome: string
}

/** Quem já entrou neste aparelho (para o campo Usuário do H01 sugerir). Só login e nome, nunca senha. */
export const usuariosLembrados = {
  ler: (): UsuarioLembrado[] => {
    const lista = lerJson<unknown>(CHAVE_USUARIOS, [])
    if (!Array.isArray(lista)) return []
    return lista.filter(
      (u): u is UsuarioLembrado => !!u && typeof u.login === 'string' && typeof u.nome === 'string',
    )
  },
  lembrar: (u: UsuarioLembrado) => {
    const resto = usuariosLembrados.ler().filter((x) => x.login.toLowerCase() !== u.login.toLowerCase())
    gravar(CHAVE_USUARIOS, JSON.stringify([u, ...resto].slice(0, MAX_USUARIOS)))
  },
  esquecer: (login: string) => {
    const resto = usuariosLembrados.ler().filter((x) => x.login.toLowerCase() !== login.toLowerCase())
    gravar(CHAVE_USUARIOS, JSON.stringify(resto))
  },
}

export interface UltimaLoja {
  sigla: string
  cidade: string | null
  uf: string
}

/** Última loja usada neste aparelho: o H01 mostra no rodapé antes do login (o anon não lê lojas). */
export const ultimaLoja = {
  ler: (): UltimaLoja | null => {
    const l = lerJson<UltimaLoja | null>(CHAVE_ULTIMA_LOJA, null)
    return l && typeof l.sigla === 'string' && typeof l.uf === 'string' ? l : null
  },
  gravar: (l: UltimaLoja) => gravar(CHAVE_ULTIMA_LOJA, JSON.stringify(l)),
}
