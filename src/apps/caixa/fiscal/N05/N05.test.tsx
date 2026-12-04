// N05 · Contingência offline: a janela que a N02 abre quando a nota sai em contingência e a tela da fila. A fila e a função fiscal-transmitir
// são simuladas (./dados); o que se prova é o prazo de 24 h na hora do servidor, o "Transmitir agora" nota a nota (a mais antiga primeiro, parando
// na primeira sem resposta), o que a SEFAZ responder em cada linha e que a emissão offline aparece desligada, com o motivo.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { criarDocumento } from '@/lib/dispositivos'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import * as emissao from '../_comum/emissao'
import * as n03 from '../N03'
import { NOTA_CONTINGENCIA, NFCE_ID } from '../N02/exemplo'
import * as dados from './dados'
import { JanelaContingencia } from './JanelaContingencia'
import { MS_MINUTO } from './regras'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({ ...(await orig<typeof import('./dados')>()), listarFila: vi.fn(), transmitirAgora: vi.fn() }))
vi.mock('../_comum/emissao', async (orig) => ({ ...(await orig<typeof import('../_comum/emissao')>()), lerNota: vi.fn() }))
vi.mock('../N03', async (orig) => ({ ...(await orig<typeof import('../N03')>()), carregarDanfe: vi.fn() }))
const m = vi.mocked(dados)
const e = vi.mocked(emissao)
const danfe = vi.mocked(n03.carregarDanfe)

const INICIO = Date.parse('2026-11-24T20:42:51Z')
const AGORA = INICIO + MS_MINUTO // 1 min depois de a nota 4.823 entrar em contingência

const nota = (numero: number, serie: number, dhCont: string, total: number, extra: Partial<dados.NotaDaFila> = {}): dados.NotaDaFila => ({
  id: `00000000-0000-4000-8000-${String(numero).padStart(12, '0')}`,
  serie,
  numero,
  chave: null,
  dhEmi: dhCont,
  dhCont,
  total,
  cstat: null,
  xmotivo: null,
  ambiente: 2,
  motivoContingencia: null,
  ...extra,
})
// a mais antiga primeiro (listarFila já devolve ordenada)
const N1204 = nota(1204, 2, '2026-11-24T18:58:00Z', 25)
const N1206 = nota(1206, 2, '2026-11-24T20:20:00Z', 44)
const N4823 = nota(4823, 1, '2026-11-24T20:42:51Z', 95)
const FILA = [N1204, N1206, N4823]

const AUTORIZADA = { situacao: 'autorizada' as const, cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '1' }
const esperar = async (vezes = 5) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'nfce.vender'] })
  e.lerNota.mockResolvedValue(structuredClone(NOTA_CONTINGENCIA))
  m.listarFila.mockResolvedValue(structuredClone(FILA))
  danfe.mockResolvedValue({ documento: criarDocumento({ colunas: 48, titulo: 'DANFE' }).centro().linha('EMITIDA EM CONTINGÊNCIA').documento() } as unknown as Awaited<ReturnType<typeof n03.carregarDanfe>>)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  reiniciarSessaoTeste()
})

function abrir(props: Partial<Parameters<typeof JanelaContingencia>[0]> = {}) {
  const aoFechar = vi.fn()
  render(<JanelaContingencia aberta nfceId={NOTA_CONTINGENCIA.id} aoFechar={aoFechar} agora={AGORA} {...props} />)
  return { aoFechar }
}
const linhas = () => within(screen.getByTestId('n05-fila')).getAllByRole('row').slice(1)

describe('N05 · janela "NFC-e emitida em contingência"', () => {
  test('FS-06 · aviso, nota, fila com a mais antiga primeiro e o prazo restante na hora do servidor', async () => {
    abrir()
    const janela = await screen.findByRole('dialog', { name: 'NFC-e emitida em contingência' })
    expect(janela).toHaveTextContent('A SEFAZ-PE não respondeu')
    expect(janela).toHaveTextContent('A venda não parou: a nota saiu em contingência offline (tpEmis 9)')
    await waitFor(() => expect(screen.getByTestId('n05-nota')).toHaveTextContent('NFC-e 4.823 · série 1 · R$ 95,00'))
    expect(screen.getByTestId('n05-prazo-regra')).toHaveTextContent('prazo de até 24 h por nota · a confirmar')
    await screen.findByTestId('n05-fila')
    const l = linhas()
    expect(l).toHaveLength(3)
    expect(l[0]).toHaveTextContent('2 · 1.204')
    expect(l[1]).toHaveTextContent('2 · 1.206')
    expect(l[2]).toHaveTextContent('1 · 4.823')
    // 4.823 entrou há 1 min: 23 h 59 min. 1.204 entrou às 18:58Z, 1 h 45 min antes: 22 h 15 min... menos o minuto de AGORA
    expect(l[2]).toHaveTextContent('23 h 59 min')
    expect(l[0]).toHaveTextContent('22 h 14 min')
    // não promete transmissão automática (o job ainda não está ligado)
    expect(janela).toHaveTextContent('A transmissão automática ainda não está ligada')
  })

  test('FS-06 · perto do fim do prazo a linha fica vermelha; vencida diz há quanto tempo e a situação vira "Prazo vencido"', async () => {
    abrir({ agora: Date.parse('2026-11-25T18:30:00Z') }) // 1.204: as 24 h terminam às 18:58Z do dia 25: 28 min restantes
    await screen.findByTestId('n05-fila')
    const l = linhas()
    expect(within(l[0]).getByText('28 min')).toHaveAttribute('data-nivel', 'urgente')
    abrir({ agora: Date.parse('2026-11-25T21:00:00Z') })
    await waitFor(() => expect(screen.getAllByTestId('n05-fila')).toHaveLength(2))
    const venc = within(screen.getAllByTestId('n05-fila')[1]).getAllByRole('row').slice(1)
    expect(within(venc[0]).getByText(/Vencido há 2 h 02 min/)).toHaveAttribute('data-nivel', 'vencido')
    expect(venc[0]).toHaveTextContent('Prazo vencido')
  })

  test('FS-06 · sem a hora do servidor o prazo fica "Calculando" (nunca o relógio do computador)', async () => {
    abrir({ agora: null })
    await screen.findByTestId('n05-fila')
    expect(linhas()[0]).toHaveTextContent('Calculando')
  })

  test('FS-06 · Enter e o botão Continuar vendendo fecham; sem fila não há o que transmitir', async () => {
    m.listarFila.mockResolvedValue([])
    const { aoFechar } = abrir()
    await screen.findByText('Nenhuma nota esperando transmissão.')
    expect(screen.getByTestId('n05-transmitir')).toBeDisabled()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('n05-continuar'))
    expect(aoFechar).toHaveBeenCalledTimes(2)
  })

  test('FS-06 · a prévia do DANFE é o Documento da N03 (tablet e computador); sem ela a fila continua', async () => {
    abrir()
    expect(await screen.findByRole('document', { name: 'DANFE NFC-e em contingência' })).toHaveTextContent('EMITIDA EM CONTINGÊNCIA')
    cleanup()
    danfe.mockRejectedValue(new Error('XML ausente'))
    abrir()
    expect(await screen.findByText('Prévia do DANFE indisponível')).toBeInTheDocument()
    expect(await screen.findByTestId('n05-fila')).toBeInTheDocument()
  })

  test('FS-06 · impressão do DANFE (da N02): estado na janela, Imprimir de novo e Abrir PDF', async () => {
    const aoImprimir = vi.fn()
    const aoAbrirPdf = vi.fn()
    abrir({ impressao: { estado: 'falhou', falha: 'Impressora sem papel', aoImprimir, aoAbrirPdf } })
    const linha = await screen.findByTestId('n05-impressao')
    expect(linha).toHaveTextContent('DANFE não impresso: Impressora sem papel')
    fireEvent.click(within(linha).getByRole('button', { name: 'Imprimir de novo' }))
    fireEvent.click(within(linha).getByRole('button', { name: 'Abrir PDF' }))
    expect(aoImprimir).toHaveBeenCalledTimes(1)
    expect(aoAbrirPdf).toHaveBeenCalledTimes(1)
  })
})

describe('N05 · Transmitir agora (FS-06)', () => {
  test('a função diz autorizada e o banco ainda tem a nota na fila: não afirma que autorizou', async () => {
    m.transmitirAgora.mockResolvedValue({ tipo: 'autorizada', resposta: AUTORIZADA })
    m.listarFila.mockResolvedValue([N4823])
    abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    expect(await screen.findByText('O sistema ainda não registrou a autorização')).toBeInTheDocument()
    expect(screen.queryByText(/nota autorizada pela SEFAZ/)).not.toBeInTheDocument()
  })

  test('transmite nota a nota, a mais antiga primeiro; autorizadas saem da fila e o resumo diz quantas', async () => {
    const ordem: string[] = []
    m.transmitirAgora.mockImplementation(async (id) => {
      ordem.push(id)
      return { tipo: 'autorizada', resposta: AUTORIZADA }
    })
    m.listarFila.mockResolvedValueOnce(structuredClone(FILA)).mockResolvedValue([])
    abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    expect(await screen.findByText('3 notas autorizadas pela SEFAZ')).toBeInTheDocument()
    expect(ordem).toEqual([N1204.id, N1206.id, N4823.id])
    await screen.findByText('Nenhuma nota esperando transmissão.')
  })

  test('durante a transmissão: botões travados, Esc e Enter não fecham, e dois cliques mandam uma rodada só', async () => {
    let liberar: (r: dados.ResultadoTransmissao) => void = () => undefined
    m.transmitirAgora.mockImplementation(() => new Promise((ok) => (liberar = ok)))
    m.listarFila.mockResolvedValue([N4823])
    const { aoFechar } = abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    await waitFor(() => expect(screen.getByTestId('n05')).toHaveAttribute('data-transmitindo', 'sim'))
    expect(screen.getByTestId('n05-transmitir')).toBeDisabled()
    expect(screen.getByTestId('n05-transmitir')).toHaveTextContent('Transmitindo')
    expect(screen.getByTestId('n05-continuar')).toBeDisabled()
    expect(linhas()[0]).toHaveTextContent('Transmitindo')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(aoFechar).not.toHaveBeenCalled()
    expect(m.transmitirAgora).toHaveBeenCalledTimes(1)
    await act(async () => liberar({ tipo: 'autorizada', resposta: AUTORIZADA }))
    await waitFor(() => expect(screen.getByTestId('n05-transmitir')).toBeEnabled())
  })

  test('SEFAZ sem resposta na primeira nota: para a rodada (as outras não são tentadas) e a fila continua dentro do prazo', async () => {
    m.transmitirAgora.mockResolvedValue({ tipo: 'sem_resposta', motivo: 'tempo esgotado' })
    abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    expect(await screen.findByText('A SEFAZ ainda não respondeu')).toBeInTheDocument()
    expect(m.transmitirAgora).toHaveBeenCalledTimes(1)
    expect(m.transmitirAgora).toHaveBeenCalledWith(N1204.id)
    expect(linhas()[0]).toHaveTextContent('Sem resposta da SEFAZ')
    expect(screen.getByTestId('n05-detalhe')).toHaveTextContent('NFC-e 1.204: tempo esgotado')
    expect(linhas()[1]).toHaveTextContent('Aguardando')
  })

  test('a SEFAZ recusa uma nota: cStat e motivo à vista, a nota continua em contingência e as outras seguem', async () => {
    m.transmitirAgora.mockImplementation(async (id) =>
      id === N1206.id
        ? { tipo: 'recusada', resposta: { situacao: 'contingencia', cstat: '301', motivo: 'Rejeição: dados do emitente', protocolo: null, recusada: true } }
        : { tipo: 'autorizada', resposta: AUTORIZADA },
    )
    m.listarFila.mockResolvedValueOnce(structuredClone(FILA)).mockResolvedValue([{ ...N1206, cstat: '301', xmotivo: 'Rejeição: dados do emitente' }])
    abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    expect(await screen.findByText('A SEFAZ recusou a nota 1.206')).toBeInTheDocument()
    expect(screen.getByText(/301 · Rejeição: dados do emitente\. A nota continua em contingência: fale com o contador \(a confirmar/)).toBeInTheDocument()
    expect(m.transmitirAgora).toHaveBeenCalledTimes(3)
    // depois da releitura, o banco mostra o cStat da recusa na linha que ficou
    await waitFor(() => expect(linhas()).toHaveLength(1))
    expect(linhas()[0]).toHaveTextContent('SEFAZ recusou 301')
  })

  test('erro da função (sem XML, sem certificado): mensagem do servidor e a nota segue na fila', async () => {
    m.listarFila.mockResolvedValue([N4823])
    m.transmitirAgora.mockResolvedValue({ tipo: 'erro', motivo: 'transmissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal', codigo: 'sem_certificado' })
    abrir()
    await screen.findByTestId('n05-fila')
    fireEvent.click(screen.getByTestId('n05-transmitir'))
    expect(await screen.findByText('A nota 4.823 não foi transmitida')).toBeInTheDocument()
    expect(screen.getAllByText(/certificado A1 não cadastrado/).length).toBeGreaterThan(0)
    expect(linhas()[0]).toHaveTextContent('Não transmitida')
  })

  test('falha ao ler a fila: mensagem e Tentar de novo', async () => {
    m.listarFila.mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue([N4823])
    abrir()
    expect(await screen.findByText('Não foi possível ler a fila')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByTestId('n05-fila')).toBeInTheDocument()
  })
})

describe('N05 · tela da fila (/caixa/nfce/contingencia)', () => {
  function montar() {
    return render(
      <MemoryRouter initialEntries={['/caixa/nfce/contingencia']}>
        <Routes>
          <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-11-25T18:30:00Z'))} situacaoCaixa="aberto" />}>
            <Route path="nfce/contingencia" element={<Tela />} />
            <Route path="nfce/notas" element={<p>Notas emitidas</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  }

  test('FS-06 · fila, prazo na hora do servidor, aviso de nota perto do fim e a emissão em contingência DESLIGADA com o motivo escrito', async () => {
    montar()
    await screen.findByTestId('n05-fila')
    await esperar(8)
    expect(screen.getByRole('heading', { name: 'Fila de contingência' })).toBeInTheDocument()
    expect(screen.getByText('1 nota perto do fim do prazo ou vencida')).toBeInTheDocument() // 1.204: 28 min
    expect(linhas()[0]).toHaveTextContent('28 min')
    expect(screen.getByText('Emissão em contingência desligada')).toBeInTheDocument()
    expect(screen.getByTestId('n05-flag')).toHaveTextContent(/o contador ainda não aprovou o roteiro fiscal da contingência/)
  })

  test('FS-06 · Enter transmite (o rodapé mostra a tecla) e Esc volta às Notas emitidas', async () => {
    m.transmitirAgora.mockResolvedValue({ tipo: 'autorizada', resposta: AUTORIZADA })
    montar()
    await screen.findByTestId('n05-fila')
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(await screen.findByText('3 notas autorizadas pela SEFAZ')).toBeInTheDocument()
    expect(m.transmitirAgora).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(await screen.findByText('Notas emitidas', { selector: 'p' })).toBeInTheDocument()
  })

  test('FS-06 · sem permissão de ver notas emitidas: mensagem, sem fila', async () => {
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: [] })
    montar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem permissão para ver a fila')
    expect(screen.queryByTestId('n05-fila')).toBeNull()
  })
})
