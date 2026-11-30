import { describe, expect, test } from 'vitest'
import { atalhoAtivo, descreverFiltros, enderecoDoRelatorio, lerEndereco, MENSAGENS, periodoDoAtalho, validarFiltros } from './filtros'
import type { FiltrosRelatorio } from './tipos'

const HOJE = '2026-11-24' // data do servidor
const f = (inicio: string, fim: string, operadorId: string | null = null): FiltrosRelatorio => ({ inicio, fim, operadorId })

describe('RL-01 · filtro de período e operador', () => {
  test('RL-01 · período válido passa', () => {
    expect(validarFiltros(f('2026-11-01', '2026-11-24'), HOJE)).toEqual({ ok: true })
    expect(validarFiltros(f('2026-11-24', '2026-11-24'), HOJE)).toEqual({ ok: true })
  })

  test('RL-01 · fim antes do início é recusado', () => {
    expect(validarFiltros(f('2026-11-10', '2026-11-09'), HOJE)).toEqual({ ok: false, erros: { fim: MENSAGENS.fimAntes } })
  })

  test('RL-01 · data futura (pela data do servidor) é recusada', () => {
    expect(validarFiltros(f('2026-11-01', '2026-11-25'), HOJE)).toEqual({ ok: false, erros: { fim: MENSAGENS.futura } })
    expect(validarFiltros(f('2026-12-01', '2026-12-02'), HOJE)).toEqual({ ok: false, erros: { inicio: MENSAGENS.futura, fim: MENSAGENS.futura } })
  })

  test('RL-01 · data inexistente ou incompleta é recusada', () => {
    expect(validarFiltros(f('2026-02-31', '2026-03-01'), HOJE)).toEqual({ ok: false, erros: { inicio: MENSAGENS.invalida } })
    expect(validarFiltros(f('24/11', '2026-11-24'), HOJE)).toEqual({ ok: false, erros: { inicio: MENSAGENS.invalida } })
    expect(validarFiltros(f('', '2026-11-24'), HOJE)).toEqual({ ok: false, erros: { inicio: MENSAGENS.semData } })
  })

  test('RL-01 · atalhos contam da data do servidor (mês passado na virada do ano)', () => {
    expect(periodoDoAtalho('hoje', HOJE)).toEqual({ inicio: HOJE, fim: HOJE })
    expect(periodoDoAtalho('7dias', HOJE)).toEqual({ inicio: '2026-11-18', fim: HOJE })
    expect(periodoDoAtalho('este-mes', HOJE)).toEqual({ inicio: '2026-11-01', fim: HOJE })
    expect(periodoDoAtalho('mes-passado', HOJE)).toEqual({ inicio: '2026-10-01', fim: '2026-10-31' })
    expect(periodoDoAtalho('mes-passado', '2027-01-15')).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' })
    expect(periodoDoAtalho('mes-passado', '2028-03-10')).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' })
    expect(atalhoAtivo(f('2026-11-01', HOJE), HOJE)).toBe('este-mes')
    expect(atalhoAtivo(f('2026-11-02', HOJE), HOJE)).toBeNull()
  })

  test('RL-01 · o filtro Operador tem o mesmo texto em todos os relatórios', () => {
    const aceitos = { periodo: true, operador: true }
    expect(descreverFiltros(f('2026-11-01', '2026-11-24'), aceitos)).toBe('01/11/2026 a 24/11/2026 · Operador: Todos')
    expect(descreverFiltros({ ...f('2026-11-01', '2026-11-24', 'x'), operadorNome: 'Ana' }, aceitos)).toBe('01/11/2026 a 24/11/2026 · Operador: Ana')
    expect(descreverFiltros(f('2026-11-01', '2026-11-24'), aceitos, true)).toBe('01/11 a 24/11/2026 · Todos')
    expect(descreverFiltros(f('2025-12-20', '2026-01-05'), aceitos, true)).toBe('20/12/2025 a 05/01/2026 · Todos')
  })

  test('RL-01 · endereço da pré-visualização leva relatório, período e operador', () => {
    const url = enderecoDoRelatorio('vendas-por-periodo', f('2026-11-01', '2026-11-24', 'op-1'))
    expect(url).toBe('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-24&op=op-1')
    const lido = lerEndereco(new URLSearchParams(url.split('?')[1]))
    expect(lido).toEqual({ id: 'vendas-por-periodo', filtros: { inicio: '2026-11-01', fim: '2026-11-24', operadorId: 'op-1', produtoId: null } })
    expect(lerEndereco(new URLSearchParams('r=x')).filtros).toBeNull()
  })
})
