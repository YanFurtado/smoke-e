// Ajudas para testes de qualquer tela: sessão falsa sem Auth nem banco.
//
//   import { definirSessaoTeste, criarSessaoTeste } from '@/lib/sessao/testes'
//   beforeEach(() => definirSessaoTeste({ permissoes: ['host.acessar', 'host.caixas'] }))
//
// O teste ainda precisa trocar @/lib/supabase/cliente por um vi.mock se a tela chamar o banco.
import { _definirEstadoTeste, _reiniciarTeste } from './estado'
import { _zerarAcessosTeste } from './acessos'
import type { EstadoSessao, LojaSessao, PerfilSessao, Sessao, TerminalSessao } from './tipos'

export const LOJA_PNZ: LojaSessao = { id: 'loja-pnz', sigla: 'PNZ', nome: 'Smoke House PNZ', uf: 'PE', cidade: 'Petrolina' }
export const LOJA_LEM: LojaSessao = { id: 'loja-lem', sigla: 'LEM', nome: 'Smoke House LEM', uf: 'BA', cidade: 'Luís Eduardo Magalhães' }
export const TERMINAL_01: TerminalSessao = { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', lojaId: LOJA_PNZ.id, serieNfce: 1 }

export const PERFIS_TESTE: Record<string, PerfilSessao> = {
  administrador: { id: 'perfil-adm', codigo: 'administrador', nome: 'Administrador', ehAdministrador: true, autorizaCaixa: true, limiteDesconto: 100 },
  gerente: { id: 'perfil-ger', codigo: 'gerente', nome: 'Gerente', ehAdministrador: false, autorizaCaixa: true, limiteDesconto: 20 },
  supervisor_caixa: { id: 'perfil-sup', codigo: 'supervisor_caixa', nome: 'Supervisor de caixa', ehAdministrador: false, autorizaCaixa: true, limiteDesconto: 10 },
  operador_caixa: { id: 'perfil-op', codigo: 'operador_caixa', nome: 'Operador de caixa', ehAdministrador: false, autorizaCaixa: false, limiteDesconto: 5 },
  faturista: { id: 'perfil-fat', codigo: 'faturista', nome: 'Faturista', ehAdministrador: false, autorizaCaixa: false, limiteDesconto: 5 },
}

export interface OpcoesSessaoTeste {
  nome?: string
  login?: string
  perfil?: keyof typeof PERFIS_TESTE | PerfilSessao
  principal?: boolean
  permissoes?: Iterable<string>
  loja?: LojaSessao
  lojas?: LojaSessao[]
  terminal?: TerminalSessao | null
  agoraServidor?: string
}

export function criarSessaoTeste(o: OpcoesSessaoTeste = {}): Sessao {
  const perfil = typeof o.perfil === 'object' ? o.perfil : PERFIS_TESTE[o.perfil ?? 'gerente']
  const loja = o.loja ?? LOJA_PNZ
  return {
    usuario: {
      id: 'usuario-teste',
      nome: o.nome ?? 'Lucas',
      login: o.login ?? 'lucas',
      principal: o.principal ?? false,
      perfil,
    },
    loja,
    lojas: o.lojas ?? [loja],
    terminal: o.terminal === undefined ? null : o.terminal,
    permissoes: new Set(o.permissoes ?? []),
    agoraServidor: o.agoraServidor ?? '2026-11-30T10:00:00-03:00',
  }
}

/** Põe uma sessão pronta (objeto Sessao ou opções), ou um estado qualquer ({ situacao: 'anonimo' }). */
export function definirSessaoTeste(s: Sessao | OpcoesSessaoTeste | EstadoSessao = {}) {
  _zerarAcessosTeste()
  if ('situacao' in s) return _definirEstadoTeste(s)
  const sessao = 'usuario' in s && 'permissoes' in s && s.permissoes instanceof Set ? (s as Sessao) : criarSessaoTeste(s as OpcoesSessaoTeste)
  _definirEstadoTeste({ situacao: 'pronta', sessao })
}

/** Limpa tudo (use no afterEach quando o teste mexer com o Auth de verdade, mockado). */
export function reiniciarSessaoTeste() {
  _zerarAcessosTeste()
  _reiniciarTeste()
}
