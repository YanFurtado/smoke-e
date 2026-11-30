import { describe, expect, test } from 'vitest'
import { CONTEXTO, DEF_ESTOQUE, FILTROS, dadosEstoque, foraDaFolha } from './apoio.testes'
import { vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import { larguraPdf, medidorPdf, quebrar } from './metricas'
import { montarModelo } from './montar'
import { A4, paginar } from './paginar'
import { dadosDoExemplo } from './definicoes/vendas-por-periodo.exemplo'
import type { FiltrosRelatorio as FiltrosExemplo } from './tipos'

const relatorioVendasPorPeriodo = async (f: FiltrosExemplo) => dadosDoExemplo(f)
import type { ElementoTexto, Pagina } from './tipos'

const textos = (p: Pagina, papel?: ElementoTexto['papel']) =>
  p.elementos.filter((e): e is ElementoTexto => e.tipo === 'texto' && (!papel || e.papel === papel)).flatMap((e) => e.linhas)

describe('RL-01 · folhas A4 paginadas', () => {
  test('RL-01 · quebra de linha: nome comprido e palavra sem espaço cabem na coluna', () => {
    const fonte = { familia: 'sans' as const, tamanho: 8.25 }
    const nome = 'Narguilé Triton Hookah Completo Edição Especial Colecionador com Base de Cristal Lapidado à Mão'
    const linhas = quebrar(nome, 90, fonte, medidorPdf)
    expect(linhas.length).toBeGreaterThan(2)
    expect(linhas.join(' ')).toBe(nome)
    linhas.forEach((l) => expect(larguraPdf(l, fonte)).toBeLessThanOrEqual(90))
    const palavra = 'Piteira_de_vidro_borossilicato_sem_espaco_nenhum'
    const cortada = quebrar(palavra, 60, fonte, medidorPdf)
    expect(cortada.join('')).toBe(palavra)
    cortada.forEach((l) => expect(larguraPdf(l, fonte)).toBeLessThanOrEqual(60))
  })

  test('RL-01 · Vendas por período de exemplo sai em 3 folhas A4, "Página X de 3" no rodapé', async () => {
    const m = montarModelo(vendasPorPeriodo, await relatorioVendasPorPeriodo(FILTROS), FILTROS, CONTEXTO)
    const paginas = paginar(m, medidorPdf)
    expect(paginas).toHaveLength(3)
    paginas.forEach((p, i) => {
      expect(p.largura).toBeCloseTo(A4.largura)
      expect(p.altura).toBeCloseTo(A4.altura)
      expect(textos(p, 'rodape')).toContain(`Página ${i + 1} de 3`)
    })
    expect(textos(paginas[0], 'cabecalho')).toEqual(
      expect.arrayContaining(['Smoke House Tabacaria', 'Vendas por período', '01/11/2026 a 24/11/2026 · Operador: Todos', 'Emitido por Lucas em 24/11/2026 14:40']),
    )
    expect(foraDaFolha(paginas, medidorPdf)).toEqual([])
  })

  test('RL-01 · nada passa da folha com nomes enormes, palavra sem espaço, grupos e 400 linhas', () => {
    const m = montarModelo(DEF_ESTOQUE, dadosEstoque(400), FILTROS, { ...CONTEXTO, empresa: { ...CONTEXTO.empresa, nomeFantasia: 'Smoke House Tabacaria e Conveniência do Vale do São Francisco Comércio de Artigos para Fumantes Ltda' } })
    const paginas = paginar(m, medidorPdf)
    expect(paginas.length).toBeGreaterThan(10)
    expect(foraDaFolha(paginas, medidorPdf)).toEqual([])
  })

  test('RL-01 · tabela que continua repete o título "(continuação)" e as colunas; título nunca fica sozinho no pé', () => {
    const m = montarModelo(DEF_ESTOQUE, dadosEstoque(200), FILTROS, CONTEXTO)
    const paginas = paginar(m, medidorPdf)
    paginas.slice(1).forEach((p) => {
      expect(p.blocos[0]).toMatchObject({ tipo: 'titulo', texto: 'Movimentos (continuação)', continua: true })
      expect(p.blocos[1]).toMatchObject({ tipo: 'colunas' })
    })
    paginas.forEach((p) => {
      const ultimo = p.blocos[p.blocos.length - 1]
      expect(ultimo.tipo).toBe('linha')
      if (ultimo.tipo === 'linha') expect(ultimo.linha.tipo).not.toBe('grupo')
    })
    // total e resumo juntos, na última folha
    const ult = paginas[paginas.length - 1].blocos.map((b) => (b.tipo === 'linha' ? b.linha.tipo : b.tipo))
    expect(ult.slice(-3)).toEqual(['total', 'resumo', 'resumo'])
  })

  test('RL-01 · linha maior que a folha inteira é cortada com "…" sem sair da folha', () => {
    const enorme = Array.from({ length: 900 }, (_, i) => `palavra${i}`).join(' ')
    const dados = { movimentos: [{ ...dadosEstoque(1).movimentos[0], produto: enorme }] }
    const paginas = paginar(montarModelo(DEF_ESTOQUE, dados, FILTROS, CONTEXTO), medidorPdf)
    expect(foraDaFolha(paginas, medidorPdf)).toEqual([])
    const celula = paginas.flatMap((p) => p.elementos).find((e) => e.tipo === 'texto' && e.linhas[0]?.startsWith('palavra0')) as ElementoTexto
    expect(celula.linhas[celula.linhas.length - 1].endsWith('…')).toBe(true)
  })

  test('RL-01 · paisagem usa a folha deitada e respeita as margens', () => {
    const m = montarModelo({ ...DEF_ESTOQUE, orientacao: 'paisagem' }, dadosEstoque(80), FILTROS, CONTEXTO)
    const paginas = paginar(m, medidorPdf)
    expect(paginas[0].largura).toBeCloseTo(A4.altura)
    expect(foraDaFolha(paginas, medidorPdf)).toEqual([])
  })

  test('RL-01 · mesma entrada, mesmas folhas (determinístico)', async () => {
    const dados = await relatorioVendasPorPeriodo(FILTROS)
    const a = paginar(montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO), medidorPdf)
    const b = paginar(montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO), medidorPdf)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
})
