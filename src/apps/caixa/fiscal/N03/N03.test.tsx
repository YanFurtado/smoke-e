// N03 · DANFE NFC-e. A tela de verdade (PreviaDanfe) dentro da moldura do caixa, com a nota e o XML no lugar do banco e do bucket. A
// impressora é a saída em memória da biblioteca: o que se prova é que a bobina da tela e a impressora recebem o MESMO Documento, o que
// cada tecla faz, e que homologação e contingência saem marcadas.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { criarSaidaMemoria, ErroDispositivo, usarSaida, type Documento, type SaidaMemoria } from '@/lib/dispositivos'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { CHAVE, NFCE_ID, NOTA_EM_CONTINGENCIA, NOTA_HOMOLOGACAO, NOTA_PRODUCAO, xmlNfce } from './exemplo'
import { PreviaDanfe } from './PreviaDanfe'
import { imprimirDanfeNfce } from './carregar'
import type { NotaEmitida } from '../_comum/emissao'

const dados = vi.hoisted(() => ({ lerNota: vi.fn(), lerXml: vi.fn(), urlDanfe: vi.fn() }))
vi.mock('./dados', () => ({ lerNota: dados.lerNota, lerXml: dados.lerXml }))
vi.mock('../_comum/emissao', async (original) => ({ ...(await original<typeof import('../_comum/emissao')>()), urlDanfe: dados.urlDanfe }))
const bobinas = vi.hoisted(() => ({ documentos: [] as unknown[] }))
vi.mock('@/lib/dispositivos', async (original) => {
  const real = await original<typeof import('@/lib/dispositivos')>()
  return {
    ...real,
    // espia o Documento que a tela desenha na bobina
    paraLinhasBobina: (d: Documento) => {
      bobinas.documentos.push(d)
      return real.paraLinhasBobina(d)
    },
  }
})

const esperar = async (vezes = 5) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const apertar = async (tecla: string) => {
  fireEvent.keyDown(document.body, { key: tecla })
  await esperar(6)
}
const nbsp = (t: string | null) => (t ?? '').replace(/ /g, ' ')

let saida: SaidaMemoria
let fechou = 0

function montar(nota: NotaEmitida, xml: string) {
  dados.lerNota.mockResolvedValue(nota)
  dados.lerXml.mockResolvedValue(xml)
  return render(
    <MemoryRouter initialEntries={['/caixa/x']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route path="x" element={<PreviaDanfe nfceId={NFCE_ID} aoFechar={() => void fechou++} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}
const bobina = () => screen.getByRole('document', { name: 'DANFE NFC-e' })
const lateral = () => screen.getByRole('complementary', { name: 'DANFE NFC-e' })
const botaoReimprimir = () => within(lateral()).getByRole('button', { name: /^(Reimprimir|Imprimindo|Imprimir de novo)/ })

describe('N03 · DANFE NFC-e', () => {
  beforeEach(() => {
    dados.lerNota.mockReset()
    dados.lerXml.mockReset()
    dados.urlDanfe.mockReset()
    bobinas.documentos.length = 0
    fechou = 0
    saida = criarSaidaMemoria()
    usarSaida(saida)
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas'] })
  })
  afterEach(() => {
    cleanup()
    usarSaida(null)
    reiniciarSessaoTeste()
  })

  it('FS-01 · mostra o DANFE na bobina, do emitente ao protocolo, e o resumo da nota ao lado', async () => {
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    const texto = nbsp(bobina().textContent)
    expect(texto).toContain('SMOKE HOUSE TABACARIA')
    expect(texto).toContain('001 Seda Zomo King Size Brown')
    expect(texto).toContain('Valor a pagar R$')
    expect(texto).toContain('Consumidor CPF 123.456.789-09')
    expect(texto).toContain('NFC-e nº 000004823')
    expect(texto).toContain('Via consumidor')
    expect(texto).toContain('Protocolo de autorização 126260019482317')
    expect(bobina().querySelector('svg')).not.toBeNull() // o QR Code
    const card = nbsp(lateral().textContent)
    expect(card).toContain('DANFE NFC-e · 80 mm')
    expect(card).toContain('Autorizada')
    expect(card).toContain('4.823 · série 1')
    expect(card).toContain('24/11/2026 17:42:51')
    expect(card).toContain('24/11/2026 17:42:53')
    expect(card).toContain('126260019482317')
    expect(card).toContain('Produção')
    expect(card).toContain('Impressão do navegador')
    expect(card).toContain('Consumidor')
    expect(card).toContain('Ainda não impresso')
    // produção: sem aviso de homologação nem de contingência
    expect(screen.queryByText(/sem valor fiscal/i)).toBeNull()
    expect(screen.queryByText('Emitida em contingência')).toBeNull()
  })

  it('FS-01 · Reimprimir manda à impressora do DANFE o MESMO documento que a bobina desenhou, uma vez, e mostra a hora do servidor', async () => {
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    fireEvent.click(botaoReimprimir())
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    expect(saida.trabalhos[0].papel).toBe('danfe')
    expect(saida.trabalhos[0].documento).toBe(bobinas.documentos[bobinas.documentos.length - 1])
    await waitFor(() => expect(screen.getByTestId('n03-impresso').textContent).toMatch(/^Impresso às \d\d:\d\d:\d\d$/))
  })

  it('FS-01 · Enter reimprime; dois Enter seguidos não mandam o DANFE duas vezes', async () => {
    let liberar: () => void = () => undefined
    saida.imprimir = () => new Promise<void>((r) => (liberar = r))
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    const chamadas = vi.spyOn(saida, 'imprimir')
    await apertar('Enter')
    await apertar('Enter')
    expect(chamadas).toHaveBeenCalledTimes(1)
    expect(botaoReimprimir().textContent).toContain('Imprimindo')
    // com a impressão no ar, Esc não sai
    await apertar('Escape')
    expect(fechou).toBe(0)
    liberar()
    await esperar(6)
    expect(botaoReimprimir().textContent).toContain('Reimprimir')
  })

  it('FS-01 · impressora fora do ar: a tela fica, mostra o motivo e oferece imprimir de novo', async () => {
    let n = 0
    saida.imprimir = async (t) => {
      if (n++ === 0) throw new ErroDispositivo('impressora_nao_responde', 'A impressora não respondeu. Confira o cabo e o papel')
      saida.trabalhos.push({ ...t, bytes: new Uint8Array() })
    }
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    fireEvent.click(botaoReimprimir())
    expect(await screen.findByText('O DANFE não foi impresso')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('A impressora não respondeu')
    expect(botaoReimprimir().textContent).toContain('Imprimir de novo')
    fireEvent.click(botaoReimprimir())
    await waitFor(() => expect(screen.queryByText('O DANFE não foi impresso')).toBeNull())
    expect(saida.trabalhos).toHaveLength(1)
  })

  it('Esc volta', async () => {
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    await apertar('Escape')
    expect(fechou).toBe(1)
  })

  it('FS-01 · homologação: aviso na tela e a marca SEM VALOR FISCAL no papel', async () => {
    montar(NOTA_HOMOLOGACAO, xmlNfce({ ambiente: 2 }))
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    expect(screen.getByText('Homologação: sem valor fiscal')).toBeTruthy()
    expect(nbsp(bobina().textContent)).toContain('SEM VALOR FISCAL')
    expect(nbsp(lateral().textContent)).toContain('Homologação')
    fireEvent.click(botaoReimprimir())
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    const blocos = saida.trabalhos[0].documento.blocos.filter((b) => b.tipo === 'texto' && b.texto.includes('SEM VALOR FISCAL'))
    expect(blocos.length).toBeGreaterThanOrEqual(2)
  })

  it('FS-06 · contingência: marca no papel, duas vias e autorização pendente', async () => {
    montar(NOTA_EM_CONTINGENCIA, xmlNfce({ contingencia: true }))
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    const texto = nbsp(bobina().textContent)
    expect(texto).toContain('EMITIDA EM CONTINGÊNCIA')
    expect(texto).toContain('Via consumidor')
    expect(texto).toContain('Via estabelecimento')
    expect(texto).not.toContain('Protocolo de autorização')
    expect(screen.getByText('Emitida em contingência')).toBeTruthy()
    const card = nbsp(lateral().textContent)
    expect(card).toContain('Em contingência')
    expect(card).toContain('Pendente')
    expect(card).toContain('Consumidor e estabelecimento')
    fireEvent.click(botaoReimprimir())
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    expect(saida.trabalhos[0].documento.blocos.filter((b) => b.tipo === 'corte')).toHaveLength(2)
  })

  it('nota que ainda não foi autorizada: não há DANFE, e a tela diz por quê', async () => {
    montar({ ...NOTA_PRODUCAO, situacao: 'pendente' }, xmlNfce())
    expect((await screen.findByRole('alert')).textContent).toContain('ainda não foi autorizada')
    expect(botaoReimprimir().hasAttribute('disabled')).toBe(true)
    expect(screen.queryByRole('document', { name: 'DANFE NFC-e' })).toBeNull()
  })

  it('XML indisponível: mostra o erro, deixa tentar de novo e abrir o PDF do serviço; ao voltar, monta o DANFE', async () => {
    dados.lerNota.mockResolvedValue(NOTA_PRODUCAO)
    dados.lerXml.mockRejectedValueOnce(new Error('O XML da nota ainda não está guardado')).mockResolvedValue(xmlNfce())
    dados.urlDanfe.mockResolvedValue('https://storage.test/danfe.pdf')
    render(
      <MemoryRouter initialEntries={['/caixa/x']}>
        <Routes>
          <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
            <Route path="x" element={<PreviaDanfe nfceId={NFCE_ID} aoFechar={() => void fechou++} />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect((await screen.findByRole('alert')).textContent).toContain('O XML da nota ainda não está guardado')
    expect(screen.getByText('DANFE indisponível')).toBeTruthy()
    const abrir = vi.spyOn(window, 'open').mockReturnValue({ location: { href: '' }, close: vi.fn() } as unknown as Window)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir em PDF' }))
    await waitFor(() => expect(dados.urlDanfe).toHaveBeenCalledWith(NFCE_ID))
    expect(abrir).toHaveBeenCalled()
    abrir.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('o XML de outra nota não vira DANFE (a chave tem de bater com a do banco)', async () => {
    montar({ ...NOTA_PRODUCAO, chave: '26261100000000000000650010000048241999999999' }, xmlNfce())
    expect((await screen.findByRole('alert')).textContent).toContain('não é o desta nota')
    expect(screen.queryByRole('document', { name: 'DANFE NFC-e' })).toBeNull()
  })

  it('Enviar XML sem compartilhamento no aparelho: baixa o arquivo com a chave no nome e avisa', async () => {
    const criar = vi.fn(() => 'blob:xml')
    const revogar = vi.fn()
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar })
    const nomes: string[] = []
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      nomes.push(this.download)
    })
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    fireEvent.click(within(lateral()).getByRole('button', { name: 'Enviar XML' }))
    await waitFor(() => expect(nomes).toEqual([`${CHAVE}-nfce.xml`]))
    expect(await screen.findByText(/o XML foi baixado/)).toBeTruthy()
    clique.mockRestore()
  })

  it('Enviar XML com compartilhamento (celular, tablet): abre a folha de compartilhar com o arquivo; fechar a folha não é erro', async () => {
    const compartilhadas: File[][] = []
    let cancelar = false
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: ShareData) => {
        if (cancelar) throw new DOMException('cancelado', 'AbortError')
        compartilhadas.push(d.files ?? [])
      },
    })
    montar(NOTA_PRODUCAO, xmlNfce())
    await screen.findByRole('document', { name: 'DANFE NFC-e' })
    fireEvent.click(within(lateral()).getByRole('button', { name: 'Enviar XML' }))
    expect(await screen.findByText(/folha de compartilhar/)).toBeTruthy()
    expect(compartilhadas).toHaveLength(1)
    expect(compartilhadas[0][0].name).toBe(`${CHAVE}-nfce.xml`)
    expect(await compartilhadas[0][0].text()).toContain('<nfeProc')
    cancelar = true
    fireEvent.click(within(lateral()).getByRole('button', { name: 'Enviar XML' }))
    await esperar(6)
    expect(screen.queryByRole('alert')).toBeNull()
    Object.assign(navigator, { canShare: undefined, share: undefined })
  })
})

describe('N03 · imprimirDanfeNfce (o encaixe da N02: imprime sozinho depois de autorizar)', () => {
  beforeEach(() => {
    dados.lerNota.mockReset().mockResolvedValue(NOTA_PRODUCAO)
    dados.lerXml.mockReset().mockResolvedValue(xmlNfce())
    saida = criarSaidaMemoria()
    usarSaida(saida)
  })
  afterEach(() => usarSaida(null))

  it('lê a nota e o XML, monta o DANFE e manda à impressora do DANFE', async () => {
    await expect(imprimirDanfeNfce(NFCE_ID)).resolves.toEqual({})
    expect(saida.trabalhos).toHaveLength(1)
    expect(saida.trabalhos[0].papel).toBe('danfe')
    expect(saida.trabalhos[0].bytes.length).toBeGreaterThan(200)
  })

  it('contingência imprime as duas vias num trabalho só', async () => {
    dados.lerNota.mockResolvedValue(NOTA_EM_CONTINGENCIA)
    dados.lerXml.mockResolvedValue(xmlNfce({ contingencia: true }))
    await imprimirDanfeNfce(NFCE_ID)
    expect(saida.trabalhos).toHaveLength(1)
    expect(saida.trabalhos[0].documento.blocos.filter((b) => b.tipo === 'corte')).toHaveLength(2)
  })

  it('falha de leitura ou de impressora volta como erro, para a N02 mostrar e oferecer "Imprimir de novo"', async () => {
    dados.lerXml.mockRejectedValue(new Error('O XML da nota ainda não está guardado'))
    await expect(imprimirDanfeNfce(NFCE_ID)).rejects.toThrow('O XML da nota ainda não está guardado')
    dados.lerXml.mockResolvedValue(xmlNfce())
    saida.imprimir = async () => {
      throw new ErroDispositivo('impressora_nao_responde', 'A impressora não respondeu')
    }
    await expect(imprimirDanfeNfce(NFCE_ID)).rejects.toThrow('A impressora não respondeu')
  })

  it('não imprime nota que a SEFAZ não autorizou', async () => {
    dados.lerNota.mockResolvedValue({ ...NOTA_PRODUCAO, situacao: 'rejeitada' })
    await expect(imprimirDanfeNfce(NFCE_ID)).rejects.toThrow('ainda não foi autorizada')
    expect(saida.trabalhos).toHaveLength(0)
  })
})
