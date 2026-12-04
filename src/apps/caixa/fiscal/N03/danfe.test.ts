import { describe, expect, it } from 'vitest'
import { comoTexto, gerarEscPos, gerarHtml, paraLinhasBobina, type Documento } from '@/lib/dispositivos'
import { decimalBr, documentoDanfe, linhasDaChave, montarDanfe, moedaBr, nomeDaForma, separarInformacoes, viasDoDanfe } from './danfe'
import { CHAVE, QR_CODE, URL_CHAVE, xmlNfce } from './exemplo'
import { ErroXml, lerNfce } from './xml'

const texto = (doc: Documento) => comoTexto(doc)
/** O texto com as quebras de linha viradas em espaço (o papel quebra a frase onde acaba a linha). */
const plano = (doc: Documento) => comoTexto(doc).replace(/\s+/g, ' ')

describe('decimalBr (dinheiro como texto, sem número no meio)', () => {
  it.each([
    ['12.5', 2, 2, '12,50'],
    ['5.0000000000', 2, 4, '5,00'],
    ['1234.5', 2, 2, '1.234,50'],
    ['0.1', 2, 2, '0,10'],
    ['1000000', 2, 2, '1.000.000,00'],
    ['2.0000', 0, 4, '2'],
    ['0.5000', 0, 4, '0,5'],
    ['12.34567', 2, 4, '12,3457'],
    ['0.999', 2, 2, '1,00'],
    ['-3.5', 2, 2, '-3,50'],
    ['0.00', 2, 2, '0,00'],
    ['7', 0, 0, '7'],
  ])('%s (min %i, max %i) -> %s', (v, min, max, esperado) => {
    expect(decimalBr(v, min, max)).toBe(esperado)
  })

  it('moedaBr são sempre duas casas', () => {
    expect(moedaBr('95')).toBe('95,00')
    expect(moedaBr('95.005')).toBe('95,01')
  })
})

describe('lerNfce (XML da NFC-e)', () => {
  it('lê a nota autorizada: emitente, itens, totais, pagamentos, consumidor, QR e protocolo', () => {
    const n = lerNfce(xmlNfce())
    expect(n.chave).toBe(CHAVE)
    expect(n).toMatchObject({ ambiente: 1, tpEmis: 1, serie: 1, numero: 4823, emissao: '2026-11-24T17:42:51-03:00' })
    expect(n.emitente).toMatchObject({ razao: 'SMOKE HOUSE TABACARIA LTDA', fantasia: 'Smoke House Tabacaria', cnpj: '12345678000195', ie: '0123456789' })
    expect(n.emitente.endereco).toMatchObject({ logradouro: 'R. Joaquim Nabuco', numero: '78', bairro: 'Centro', municipio: 'Petrolina', uf: 'PE' })
    expect(n.itens).toHaveLength(5)
    expect(n.itens[0]).toMatchObject({ numero: 1, codigo: '006264', quantidade: '2.0000', total: '10.00' })
    expect(n.totais).toMatchObject({ produtos: '100.00', desconto: '5.00', nota: '95.00', tributos: '29.83' })
    expect(n.pagamentos).toEqual([
      { tipo: '17', descricao: null, valor: '45.00' },
      { tipo: '01', descricao: null, valor: '60.00' },
    ])
    expect(n.troco).toBe('10.00')
    expect(n.consumidor).toEqual({ documento: '12345678909', nome: 'Mariana Albuquerque' })
    expect(n.qrCode).toBe(QR_CODE)
    expect(n.urlChave).toBe(URL_CHAVE)
    expect(n.protocolo).toBe('126260019482317')
    expect(n.dhRecbto).toBe('2026-11-24T17:42:53-03:00')
  })

  it('contingência: tpEmis 9, dhCont e sem protocolo', () => {
    const n = lerNfce(xmlNfce({ contingencia: true }))
    expect(n).toMatchObject({ tpEmis: 9, dhCont: '2026-11-24T17:42:51-03:00', xJust: 'SEFAZ-PE sem resposta', protocolo: null, dhRecbto: null })
  })

  it('sem CPF na nota, o consumidor é null', () => {
    expect(lerNfce(xmlNfce({ semConsumidor: true })).consumidor).toBeNull()
  })

  it('recusa o que não é XML, não é NFC-e ou não tem chave', () => {
    expect(() => lerNfce('isto não é xml')).toThrow(ErroXml)
    expect(() => lerNfce('<nada/>')).toThrow(/não é uma NFC-e/)
    expect(() => lerNfce(xmlNfce().replace('<mod>65</mod>', '<mod>55</mod>'))).toThrow(/modelo 65/)
    expect(() => lerNfce(xmlNfce().replace(`Id="NFe${CHAVE}"`, 'Id="NFe123"').replace(`<chNFe>${CHAVE}</chNFe>`, '<chNFe>1</chNFe>'))).toThrow(/chave/)
  })
})

describe('separarInformacoes (infCpl)', () => {
  it('tira a frase da Lei 12.741 e deixa o resto como complementar', () => {
    const r = separarInformacoes('Venda 1207 - Terminal 01 | Trib aprox R$ 12,73 Federal, R$ 17,10 Estadual e R$ 0,00 Municipal. Fonte: IBPT 26.2.A')
    expect(r.complementares).toEqual(['Venda 1207 - Terminal 01'])
    expect(r.tributos).toEqual({ federal: '12,73', estadual: '17,10', municipal: '0,00', fonte: 'IBPT 26.2.A' })
  })
  it('sem infCpl', () => {
    expect(separarInformacoes(null)).toEqual({ complementares: [], tributos: null })
  })
})

describe('DANFE NFC-e 80 mm (Documento)', () => {
  it('autorizada: segue a bobina do FigCraft, do emitente ao protocolo', () => {
    const doc = montarDanfe(lerNfce(xmlNfce()))
    const t = texto(doc)
    const p = plano(doc)
    const em = (a: string, b: string) => expect(t.indexOf(a)).toBeLessThan(t.indexOf(b))
    expect(t).toContain('SMOKE HOUSE TABACARIA')
    expect(t).toContain('CNPJ 12.345.678/0001-95 · IE 0123456789')
    expect(t).toContain('R. Joaquim Nabuco, 78, Centro')
    expect(t).toContain('Petrolina-PE')
    expect(p).toContain('Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica')
    expect(t).toContain('001 Seda Zomo King Size Brown')
    expect(t).toMatch(/006264 2 UN x 5,00\s+10,00/)
    expect(t).toMatch(/005514 2 UN x 18,00\s+36,00/)
    expect(t).toMatch(/Qtde total de itens\s+7/)
    expect(t).toMatch(/Valor total R\$\s+100,00/)
    expect(t).toMatch(/Desconto R\$\s+5,00/)
    expect(t).toMatch(/Valor a pagar R\$\s+95,00/)
    expect(t).toMatch(/Pix\s+45,00/)
    expect(t).toMatch(/Dinheiro\s+60,00/)
    expect(t).toMatch(/Troco R\$\s+10,00/)
    expect(t).toContain('Consumidor CPF 123.456.789-09')
    expect(t).toContain('Mariana Albuquerque')
    expect(t).toContain('NFC-e nº 000004823  Série 001')
    expect(t).toContain('Emissão 24/11/2026 17:42:51')
    expect(t).toContain('Via consumidor')
    expect(t).toContain('Protocolo de autorização 126260019482317')
    expect(t).toContain('Data de autorização 24/11/2026 17:42:53')
    em('Documento Auxiliar', '001 Seda')
    em('001 Seda', 'Valor a pagar')
    em('Valor a pagar', 'Consulte pela chave')
    em('Consulte pela chave', 'Consumidor CPF')
    em('Consumidor CPF', 'NFC-e nº')
    em('NFC-e nº', 'Protocolo de autorização')
    // produção: nenhuma marca de homologação nem de contingência
    expect(t).not.toContain('SEM VALOR FISCAL')
    expect(t).not.toContain('CONTINGÊNCIA')
  })

  it('chave de acesso em blocos de 4, em duas linhas, com o endereço de consulta sem o https', () => {
    const t = texto(montarDanfe(lerNfce(xmlNfce())))
    expect(t).toContain('nfce.sefaz.pe.gov.br/nfce/consulta')
    expect(t).not.toContain('https://nfce.sefaz.pe.gov.br/nfce/consulta')
    expect(linhasDaChave(CHAVE)).toEqual(['2626 1100 0000 0000 0000 6500', '1000 0048 2313 8193 3372'])
    expect(t).toContain('2626 1100 0000 0000 0000 6500')
    expect(t).toContain('1000 0048 2313 8193 3372')
  })

  it('Lei 12.741: total, federal, estadual, municipal e a fonte', () => {
    const t = texto(montarDanfe(lerNfce(xmlNfce())))
    expect(t).toMatch(/Tributos aproximados \(Lei 12\.741\)\s+R\$ 29,83/)
    expect(t).toContain('Federal R$ 12,73')
    expect(t).toContain('Estadual R$ 17,10')
    expect(t).toContain('Municipal R$ 0,00')
    expect(t).toContain('Fonte: IBPT 26.2.A')
    expect(t).toContain('Venda 1207 - Terminal 01')
    // sem a tabela IBPT, o bloco não aparece
    expect(texto(montarDanfe(lerNfce(xmlNfce({ semTributos: true }))))).not.toContain('Tributos aproximados')
  })

  it('o QR Code do XML vai no Documento, com correção M, sem inventar nada', () => {
    const doc = montarDanfe(lerNfce(xmlNfce()))
    const qr = doc.blocos.filter((b) => b.tipo === 'qrcode')
    expect(qr).toHaveLength(1)
    expect(qr[0]).toMatchObject({ dados: QR_CODE, correcao: 'M' })
  })

  it('sem QR Code no XML, não monta o DANFE', () => {
    expect(() => montarDanfe(lerNfce(xmlNfce({ semQr: true })))).toThrow(/QR Code/)
  })

  it('sem CPF na nota: CONSUMIDOR NÃO IDENTIFICADO', () => {
    const t = texto(montarDanfe(lerNfce(xmlNfce({ semConsumidor: true }))))
    expect(t).toContain('CONSUMIDOR NÃO IDENTIFICADO')
    expect(t).not.toContain('Consumidor CPF')
  })

  it('homologação: a marca no alto e na área de mensagem fiscal, e o nome do consumidor é a frase fixa da SEFAZ (não repete)', () => {
    const doc = montarDanfe(lerNfce(xmlNfce({ ambiente: 2 })))
    const t = texto(doc)
    expect((t.match(/EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect((t.match(/SEM VALOR FISCAL/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(t).toContain('Consumidor CPF 123.456.789-09')
    expect(t).not.toContain('NF-E EMITIDA EM AMBIENTE')
    // o item 1 sai como o XML manda (frase fixa da SEFAZ no lugar da descrição)
    expect(plano(doc)).toContain('NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL')
  })

  it('contingência: marca no papel, sem protocolo, com dhCont e duas vias', () => {
    const n = lerNfce(xmlNfce({ contingencia: true }))
    expect(viasDoDanfe(n)).toEqual(['consumidor', 'estabelecimento'])
    const t = texto(documentoDanfe(n))
    expect((t.match(/EMITIDA EM CONTINGÊNCIA/g) ?? []).length).toBe(4) // 2 vias x (alto + área de mensagem)
    expect(t).toContain('Pendente de autorização')
    expect(t).toContain('Via consumidor')
    expect(t).toContain('Via estabelecimento')
    expect(t).toContain('Contingência desde 24/11/2026 17:42:51')
    expect(t).not.toContain('Protocolo de autorização')
    // cada via corta o papel
    expect(documentoDanfe(n).blocos.filter((b) => b.tipo === 'corte')).toHaveLength(2)
  })

  it('contingência já autorizada (XML com protocolo): uma via, com o protocolo, sem "Pendente de autorização"', () => {
    const n = { ...lerNfce(xmlNfce({ contingencia: true })), protocolo: '126260000012345', dhRecbto: '2026-11-24T18:10:00-03:00' }
    expect(viasDoDanfe(n)).toEqual(['consumidor'])
    const t = texto(documentoDanfe(n))
    expect(t).toContain('EMITIDA EM CONTINGÊNCIA')
    expect(t).not.toContain('Pendente de autorização')
    expect(t).not.toContain('Aguardando autorização')
    expect(t).toContain('Protocolo de autorização 126260000012345')
  })

  it('cancelada: a reimpressão sai com a marca no alto e na área de mensagem', () => {
    const t = texto(documentoDanfe(lerNfce(xmlNfce()), { cancelada: true }))
    expect((t.match(/NFC-e CANCELADA/g) ?? []).length).toBe(2)
    expect(texto(documentoDanfe(lerNfce(xmlNfce())))).not.toContain('CANCELADA')
  })

  it('autorizada sai em uma via só', () => {
    const n = lerNfce(xmlNfce())
    expect(viasDoDanfe(n)).toEqual(['consumidor'])
    expect(documentoDanfe(n).blocos.filter((b) => b.tipo === 'corte')).toHaveLength(1)
  })

  it('o mesmo Documento vira bobina na tela, bytes ESC/POS e HTML de 80 mm', () => {
    const doc = documentoDanfe(lerNfce(xmlNfce()))
    const linhas = paraLinhasBobina(doc)
    expect(linhas.some((l) => typeof l === 'object' && l.tipo === 'bloco')).toBe(true) // o QR Code
    const bytes = gerarEscPos(doc)
    expect(bytes.length).toBeGreaterThan(200)
    // GS ( k: QR Code no ESC/POS
    const comQr = Array.from(bytes).some((b, i) => b === 0x1d && bytes[i + 1] === 0x28 && bytes[i + 2] === 0x6b)
    expect(comQr).toBe(true)
    const html = gerarHtml(doc)
    expect(html).toContain('<svg')
    expect(html).toContain('Documento Auxiliar')
  })

  it('42 colunas: nenhuma linha passa da largura', () => {
    const doc = documentoDanfe(lerNfce(xmlNfce()), { colunas: 42 })
    expect(doc.colunas).toBe(42)
    for (const l of texto(doc).split('\n')) expect(l.length).toBeLessThanOrEqual(42)
  })

  it('forma de pagamento: tPag 99 usa a descrição; desconhecido não quebra', () => {
    expect(nomeDaForma('17', null)).toBe('Pix')
    expect(nomeDaForma('99', 'Vale-compras')).toBe('Vale-compras')
    expect(nomeDaForma('99', null)).toBe('Outros')
    expect(nomeDaForma('77', null)).toBe('Pagamento 77')
  })
})
