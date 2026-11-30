import qrcode from 'qrcode-generator'
import { describe, expect, it } from 'vitest'
import { criarDocumento } from '../documento/documento'
import { montarCupomDav } from '../modelos/cupom-dav'
import { VENDA_EXEMPLO } from '../modelos/cupom-dav.test'
import { escaparHtml, gerarHtml, svgCode128, svgQrCode } from './gerar-html'

function montar(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('DV-02 · HTML 80 mm (impressão do navegador)', () => {
  it('página com papel de 80 mm sem margem e largura útil de 72 mm', () => {
    const html = gerarHtml(criarDocumento({ titulo: 'DAV 000482' }).linha('x').documento())
    expect(html).toContain('@page { size: 80mm auto; margin: 0; }')
    expect(html).toContain('width: 72mm')
    expect(html).toContain('<title>DAV 000482</title>')
    // 48 colunas em 72 mm: 1,5 mm por caractere, fonte de 2,5 mm (avanço 0,6 em)
    expect(html).toContain('font-size: 2.5mm')
  })

  it('as mesmas linhas da térmica, com estilo de cada uma', () => {
    const doc = montar(gerarHtml(montarCupomDav(VENDA_EXEMPLO)))
    const linhas = [...doc.querySelectorAll('.l')]
    expect(linhas[0].textContent).toBe('SMOKE HOUSE TABACARIA')
    expect(linhas[0].className).toBe('l c n')
    const total = linhas.find((l) => l.textContent?.startsWith('TOTAL'))!
    expect(total.textContent).toBe('TOTAL                                   R$ 95,00')
    expect(total.classList.contains('n')).toBe(true)
    expect(doc.querySelectorAll('.corte')).toHaveLength(1)
  })

  it('escapa texto do usuário', () => {
    expect(escaparHtml('<b>"a" & \'b\'</b>')).toBe('&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;')
    const doc = montar(gerarHtml(criarDocumento({ titulo: '<x>' }).linha('<script>alert(1)</script>').documento()))
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.querySelector('.l')?.textContent).toBe('<script>alert(1)</script>')
  })

  it('QR Code em SVG com os mesmos módulos da biblioteca e margem de 4 módulos', () => {
    const url = 'https://www.sefaz.pe.gov.br/nfce/consulta?p=26261100000000000065001000048231384729156|2|1|1|ABCDEF'
    const svg = montar(svgQrCode(url, 0.5)).querySelector('svg')!
    const ref = qrcode(0, 'M')
    ref.addData(url, 'Byte')
    ref.make()
    const n = ref.getModuleCount()
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${n + 8} ${n + 8}`)
    expect(svg.getAttribute('width')).toBe(`${(n + 8) * 0.5}mm`)
    // conta os módulos escuros desenhados no caminho e compara com a biblioteca
    const d = svg.querySelector('path')!.getAttribute('d')!
    const desenhados = [...d.matchAll(/h(\d+)/g)].reduce((s, m) => s + Number(m[1]), 0)
    let escuros = 0
    for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (ref.isDark(l, c)) escuros++
    expect(desenhados).toBe(escuros)
  })

  it('código de barras em SVG: soma dos módulos + margem de 10 de cada lado', () => {
    const svg = montar(svgCode128('AB', 8, 0.25)).querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${57 + 20} 1`)
    expect(svg.getAttribute('height')).toBe('8mm')
  })

  it('corte vira quebra de página na impressão (uma via por página)', () => {
    const html = gerarHtml(criarDocumento().linha('a').cortar().linha('b').cortar().documento())
    expect(html).toContain('.corte { border: 0; margin: 0; break-after: page; }')
    expect(montar(html).querySelectorAll('.corte')).toHaveLength(2)
  })
})
