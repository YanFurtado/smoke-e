import { describe, expect, test } from 'vitest'
import { CONTEXTO, DEF_ESTOQUE, FILTROS, congelar, dadosEstoque } from './apoio.testes'
import { vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import { VENDAS_EXEMPLO } from './definicoes/vendas-por-periodo.exemplo'
import { formatarDinheiro } from './formatos'
import { medidorPdf } from './metricas'
import { montarModelo } from './montar'
import { paginar } from './paginar'
import { gerarPdf, stringPdf } from './pdf'
import { dadosDoExemplo } from './definicoes/vendas-por-periodo.exemplo'
import type { FiltrosRelatorio as FiltrosExemplo } from './tipos'

const relatorioVendasPorPeriodo = async (f: FiltrosExemplo) => dadosDoExemplo(f)
import { gerarXlsx, letraColuna, serieData, serieDataHora } from './xlsx'
import { crc32, lerZip } from './zip'

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('')

async function modeloVendas() {
  const dados = congelar(await relatorioVendasPorPeriodo(FILTROS))
  return montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO)
}

describe('RL-01 · PDF', () => {
  test('RL-01 · PDF válido: cabeçalho, xref com as posições certas e uma página por folha', async () => {
    const m = await modeloVendas()
    const paginas = paginar(m, medidorPdf)
    const pdf = latin1(gerarPdf(paginas, { titulo: 'Vendas por período', autor: 'Lucas', criadoEm: CONTEXTO.emitidoEm }))
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true)
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true)
    const inicioXref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)![1])
    expect(pdf.slice(inicioXref, inicioXref + 4)).toBe('xref')
    const [, , n] = /xref\n(\d+) (\d+)\n/.exec(pdf.slice(inicioXref))!
    const entradas = pdf.slice(inicioXref).split('\n').slice(3, 2 + Number(n))
    entradas.forEach((linha, i) => {
      const pos = Number(linha.slice(0, 10))
      expect(pdf.slice(pos, pos + 12).startsWith(`${i + 1} 0 obj`)).toBe(true)
    })
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(paginas.length)
    expect(pdf).toContain('/Count 3')
    // comprimento declarado de cada stream confere
    for (const [, len, corpo] of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)) expect(corpo.length).toBe(Number(len))
    expect(pdf).toContain('/CreationDate (D:20261124144000-03\'00\')')
  })

  test('RL-01 · PDF traz os mesmos totais da folha e os acentos em WinAnsi', async () => {
    const m = await modeloVendas()
    const pdf = latin1(gerarPdf(paginar(m, medidorPdf), { titulo: 'Vendas por período' }))
    const soma = VENDAS_EXEMPLO.reduce((a, v) => a + Math.round(v.total * 100), 0)
    expect(pdf).toContain(`(${formatarDinheiro(soma)}) Tj`)
    expect(pdf).toContain('(Cr\\351dito do cliente) Tj')
    expect(pdf).toContain('(P\\341gina 3 de 3) Tj')
    expect(stringPdf('(a) \\ b')).toBe('(\\(a\\) \\\\ b)')
    expect(stringPdf('emoji 🙂')).toBe('(emoji ?)')
  })
})

describe('RL-01 · Excel', () => {
  test('RL-01 · .xlsx válido: zip com CRC certo e XML bem formado', async () => {
    const arquivos = lerZip(gerarXlsx(await modeloVendas()))
    expect([...arquivos.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ])
    const dec = new TextDecoder()
    for (const [nome, dados] of arquivos) {
      const doc = new DOMParser().parseFromString(dec.decode(dados), 'application/xml')
      expect(doc.getElementsByTagName('parsererror'), nome).toHaveLength(0)
    }
    const pasta = dec.decode(arquivos.get('xl/workbook.xml'))
    expect(pasta).toContain('name="Faturado por forma de pagamento"')
    for (const [, nome] of pasta.matchAll(/name="([^"]*)"/g)) expect(nome.length).toBeLessThanOrEqual(31)
    expect(pasta).toContain('name="Vendas"')
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  test('RL-01 · Excel: faturado por forma (também no Excel) com números de verdade e o mesmo total', async () => {
    const m = await modeloVendas()
    const dec = new TextDecoder()
    const arquivos = lerZip(gerarXlsx(m))
    const formas = new DOMParser().parseFromString(dec.decode(arquivos.get('xl/worksheets/sheet1.xml')), 'application/xml')
    const linhas = Array.from(formas.getElementsByTagName('row'))
    const textoDe = (c: Element) => c.getElementsByTagName('t')[0]?.textContent ?? c.getElementsByTagName('v')[0]?.textContent ?? ''
    const total = linhas.find((r) => textoDe(r.getElementsByTagName('c')[0]) === 'Total')!
    const cels = Array.from(total.getElementsByTagName('c'))
    const soma = VENDAS_EXEMPLO.reduce((a, v) => a + Math.round(v.total * 100), 0)
    expect(cels[1].getAttribute('t')).toBeNull() // número, não texto
    expect(Number(textoDe(cels[1]))).toBe(VENDAS_EXEMPLO.length)
    expect(Math.round(Number(textoDe(cels[2])) * 100)).toBe(soma)
    expect(Number(textoDe(cels[3]))).toBeCloseTo(1)
    const cabecalho = linhas.slice(0, 4).map((r) => textoDe(r.getElementsByTagName('c')[0]))
    expect(cabecalho).toEqual(['Smoke House Tabacaria', 'Vendas por período', '01/11/2026 a 24/11/2026 · Operador: Todos', expect.stringContaining('Emitido por Lucas em 24/11/2026 14:40')])
    const estilos = dec.decode(arquivos.get('xl/styles.xml'))
    expect(estilos).toContain('formatCode="#,##0.00"')
    expect(estilos).toContain('formatCode="0.0%"')
  })

  test('RL-01 · Excel: datas como data do Excel na hora da loja, grupos e resumo', () => {
    expect(serieData('2026-11-24')).toBe(46350)
    expect(serieDataHora('2026-11-24T17:40:00Z')).toBeCloseTo(46350 + (14 * 60 + 40) / 1440, 6)
    expect(letraColuna(0)).toBe('A')
    expect(letraColuna(27)).toBe('AB')
    const m = montarModelo(DEF_ESTOQUE, dadosEstoque(10), FILTROS, CONTEXTO)
    const xml = new TextDecoder().decode(lerZip(gerarXlsx(m)).get('xl/worksheets/sheet1.xml'))
    expect(xml).toContain('Usuário: Ana')
    expect(xml).toContain('Entradas / saídas / saldo')
    expect(xml).toContain('<pageSetup paperSize="9"')
  })
})
