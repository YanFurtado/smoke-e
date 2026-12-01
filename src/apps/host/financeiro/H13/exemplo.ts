// Dados de exemplo da H13 (os do desenho no FigCraft), só para os testes e a vitrine.
// respostaLista imita o filtro e a busca de public.contas_receber_lista para o navegador simulado.
import type { LinhaReceber } from './regras'

export const AGORA_EXEMPLO = '2026-11-24T14:40:00-03:00'

export const QUADROS_EXEMPLO = { em_aberto: 8426.3, vencido: 1912.4, vence_7_dias: 1164.8, recebido_30_dias: 5380.15 }

type Exemplo = LinhaReceber & { documento: string; semana: boolean }

const c = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`

export const CLIENTES_EXEMPLO: Exemplo[] = [
  { cliente_id: c(1), nome: 'Rafael Coelho Nunes', telefone: '87991234567', documento: '12345678901', limite: 1000, em_aberto: 694.8, vencido: 310, proximo_vencimento: '2026-11-06', uso_limite_pct: 69.5, situacao: 'em_atraso', semana: true },
  { cliente_id: c(3), nome: 'Tabacaria do Porto Ltda', telefone: '87988887777', documento: '11222333000181', limite: 3000, em_aberto: 1842.5, vencido: 612.5, proximo_vencimento: '2026-11-05', uso_limite_pct: 61.4, situacao: 'em_atraso', semana: false },
  { cliente_id: c(6), nome: 'Pedro Henrique Brandão', telefone: '87981112222', documento: '98765432100', limite: 400, em_aberto: 386, vencido: 386, proximo_vencimento: '2026-11-02', uso_limite_pct: 96.5, situacao: 'bloqueado', semana: false },
  { cliente_id: c(2), nome: 'Mariana Albuquerque', telefone: '87992223333', documento: '22233344455', limite: 800, em_aberto: 240, vencido: 0, proximo_vencimento: '2026-11-28', uso_limite_pct: 30, situacao: 'em_dia', semana: true },
  { cliente_id: c(4), nome: 'João Victor Sampaio', telefone: '87993334444', documento: '33344455566', limite: 500, em_aberto: 158, vencido: 0, proximo_vencimento: '2026-12-15', uso_limite_pct: 31.6, situacao: 'em_dia', semana: false },
  { cliente_id: c(5), nome: 'Larissa Menezes', telefone: '87994445555', documento: '44455566677', limite: 600, em_aberto: 89.9, vencido: 0, proximo_vencimento: '2026-11-26', uso_limite_pct: 15, situacao: 'em_dia', semana: true },
  { cliente_id: c(7), nome: 'Carlos Eduardo Ribeiro', telefone: '87995556666', documento: '55566677788', limite: 1200, em_aberto: 520, vencido: 0, proximo_vencimento: '2026-12-18', uso_limite_pct: 43.3, situacao: 'em_dia', semana: false },
  { cliente_id: c(8), nome: 'Distribuidora Vale Fumo ME', telefone: '87996667777', documento: '44555666000172', limite: 2000, em_aberto: 1210, vencido: 0, proximo_vencimento: '2026-11-30', uso_limite_pct: 60.5, situacao: 'em_dia', semana: true },
  { cliente_id: c(9), nome: 'Bianca Torres Lima', telefone: '87997778888', documento: '66677788899', limite: 300, em_aberto: 75, vencido: 0, proximo_vencimento: '2026-12-01', uso_limite_pct: 25, situacao: 'em_dia', semana: true },
  { cliente_id: c(10), nome: 'Otávio Freitas', telefone: '87998889999', documento: '77788899900', limite: 500, em_aberto: 0, vencido: 0, proximo_vencimento: null as unknown as string, uso_limite_pct: 0, situacao: 'bloqueado', semana: false },
]

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Resposta de contas_receber_lista para { p_filtro, p_busca } (mesma regra do SQL). */
export function respostaLista(corpo: unknown): LinhaReceber[] {
  const { p_filtro = 'todos', p_busca = '' } = (corpo ?? {}) as { p_filtro?: string; p_busca?: string }
  const b = normalizar(p_busca.trim())
  const d = p_busca.replace(/\D/g, '')
  return CLIENTES_EXEMPLO.filter((x) => !b || normalizar(x.nome).includes(b) || (d && (x.documento.startsWith(d) || x.telefone.includes(d))))
    .filter((x) =>
      p_filtro === 'em_atraso' ? x.vencido > 0 : p_filtro === 'vence_semana' ? x.semana : p_filtro === 'bloqueados' ? x.situacao === 'bloqueado' : true,
    )
    .sort((a, b) => b.vencido - a.vencido || normalizar(a.nome).localeCompare(normalizar(b.nome)))
    .map(({ documento: _d, semana: _s, ...linha }) => linha)
}
