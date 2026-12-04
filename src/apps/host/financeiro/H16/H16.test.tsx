import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const m = vi.hoisted(() => ({
  recibo: vi.fn(),
  recibosCliente: vi.fn(),
  formasPagamentoCaixa: vi.fn(),
  desfazerBaixa: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
  imprimir: vi.fn(),
  baixar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({
  ...(await original<typeof import('@/lib/rpc')>()),
  recibo: m.recibo,
  recibosCliente: m.recibosCliente,
  formasPagamentoCaixa: m.formasPagamentoCaixa,
  desfazerBaixa: m.desfazerBaixa,
  autorizadores: m.autorizadores,
  autorizar: m.autorizar,
}))
vi.mock('@/lib/dispositivos', async (original) => ({ ...(await original<typeof import('@/lib/dispositivos')>()), imprimir: m.imprimir }))
vi.mock('../../relatorios/_motor/baixar', async (original) => ({ ...(await original<typeof import('../../relatorios/_motor/baixar')>()), baixarArquivo: m.baixar }))

import { comoTexto } from '@/lib/dispositivos'
import { ErroRpc, type ExtratoCliente, type Recibo } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import { reais } from '@/ui'
import { renderTela } from '@testes/unit/utilitarios/render'
import { AUTORIZADORES_EXEMPLO, EXTRATO_EXEMPLO } from '../H14/exemplo'
import { caminhoBaixa } from '../H15/regras'
import { carregarRecibo } from './dados'
import { CLIENTE_ID, FORMAS_EXEMPLO, LINHAS_RECIBOS, RECIBO_0142, RECIBO_0143, RECIBO_SIMPLES, recibosPorId } from './exemplo'
import { dadosDoExtrato, definicaoExtrato, hojeIso, mensagemExtrato, modeloDoExtrato, nomeDoPdf, paginasDoExtrato, pdfDoExtrato, situacaoNoExtrato, tituloDaCompra } from './extrato'
import { JanelaExtrato } from './JanelaExtrato'
import { montarRecibo, cnpjNoCupom } from './recibo'
import { caminhoRecibo, comprasDoRecibo, encargosDoRecibo, linkWhatsapp, mensagemRecibo } from './regras'
import rota from './rota'

const CAMINHO = '/host/financeiro/receber/:clienteId/recibo/:reciboId'
const URL_143 = caminhoRecibo(CLIENTE_ID, 'r143')
const ficha = { path: '/host/financeiro/receber/:clienteId', element: <h1>Ficha aberta</h1> }
const baixa = { path: '/host/financeiro/receber/:clienteId/baixa', element: <h1>Dar baixa aberta</h1> }
const abrir = (urls: string[] = [`/host/financeiro/receber/${CLIENTE_ID}?aba=recibos`, URL_143]) => renderTela(rota, { url: urls, caminho: CAMINHO, rotas: [ficha, baixa] })

/** O servidor depois de desfazer o 0143: o recibo e a linha da lista passam a "Baixa desfeita". */
const DESFEITO_143: Recibo = Object.assign({}, RECIBO_0143, { desfeito: true, motivo_desfazer: 'Valor errado', desfeito_por: 'Lucas' })

let abertos: string[] = []

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset())
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  m.recibo.mockImplementation(async (a: { p_recibo_id: string }) => recibosPorId[a.p_recibo_id])
  m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS)
  m.formasPagamentoCaixa.mockResolvedValue(FORMAS_EXEMPLO)
  m.desfazerBaixa.mockResolvedValue(undefined)
  m.autorizadores.mockResolvedValue(AUTORIZADORES_EXEMPLO)
  m.autorizar.mockResolvedValue('token-1')
  m.imprimir.mockResolvedValue({ saida: 'navegador' })
  abertos = []
  window.open = ((url: string) => {
    abertos.push(String(url))
    return null
  }) as typeof window.open
})

const sem = (t: string | null | undefined) => (t ?? '').replace(/ /g, ' ')
async function esperarRecibo(titulo = 'Recibo Nº 0143') {
  expect(await screen.findByRole('heading', { name: titulo, level: 1 })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('document')).toBeInTheDocument())
}

describe('FI-03 · H16 Recibo', () => {
  test('FI-03 · a prévia é a bobina do recibo 0143 do desenho: compras, PAGO AGORA, quanto falta, multa e juros, formas e saldo', async () => {
    abrir()
    await esperarRecibo()
    expect(screen.getByText('Rafael Coelho Nunes · 24/11/2026 14:32')).toBeInTheDocument()
    const bobina = screen.getByRole('document', { name: 'Recibo 0143' })
    for (const linha of [
      'SMOKE HOUSE TABACARIA',
      'RECIBO Nº 0143',
      'SUBSTITUI O RECIBO Nº 0142 (DESFEITO)',
      'Cliente: Rafael Coelho Nunes',
      'COMPRA DAV 004517 · 03/08/2026',
      'PAGO AGORA: PARCELA 3 DE 3',
      'COMPRA QUITADA',
      'PAGO AGORA: PARCELA 2 DE 3',
      'Resta da parcela 2',
      'FALTA DESTA COMPRA',
      'SALDO DEVEDOR TOTAL',
    ]) {
      expect(within(bobina).getByText(linha)).toBeInTheDocument()
    }
    for (const valor of ['110,00', '181,24', '18,76', '218,76', '8,76', '300,00', '403,56']) expect(within(bobina).getAllByText(valor).length).toBeGreaterThan(0)
    expect(m.recibo).toHaveBeenCalledWith({ p_recibo_id: 'r143' })
  })

  test('FI-03 · "Para onde foi o dinheiro": cada forma com a conta onde entrou e o total pago', async () => {
    abrir()
    await esperarRecibo()
    const quadro = screen.getByRole('region', { name: 'Para onde foi o dinheiro' })
    expect(within(quadro).getByText('PIX · Conta PIX').nextElementSibling).toHaveTextContent('200,00')
    expect(within(quadro).getByText('Dinheiro · Caixa da loja').nextElementSibling).toHaveTextContent('100,00')
    expect(within(quadro).getByText('Total pago').nextElementSibling).toHaveTextContent('300,00')
    expect(within(quadro).getByText('Liberado até 23:59 de hoje')).toBeInTheDocument()
  })

  test('FI-03 · o recibo que este substitui aparece como Baixa desfeita, com quem desfez, motivo e Ver recibo', async () => {
    const { rotaAtual } = abrir()
    await esperarRecibo()
    const antigo = screen.getByRole('region', { name: 'Recibo 0142' })
    expect(within(antigo).getByText('Baixa desfeita')).toBeInTheDocument()
    expect(within(antigo).getByText('Desfeito por').nextElementSibling).toHaveTextContent('Lucas · 14:28')
    expect(within(antigo).getByText('Motivo').nextElementSibling).toHaveTextContent('Forma errada')
    expect(within(antigo).getByText('No recibo').nextElementSibling).toHaveTextContent('SUBSTITUÍDO PELO 0143')
    expect(within(antigo).getByText('Lançado em Dinheiro')).toBeInTheDocument()
    fireEvent.click(within(antigo).getByRole('button', { name: 'Ver recibo 0142' }))
    expect(await screen.findByRole('heading', { name: 'Recibo Nº 0142', level: 1 })).toBeInTheDocument()
    expect(rotaAtual()).toBe(caminhoRecibo(CLIENTE_ID, 'r142'))
  })

  test('FI-03 · recibo desfeito: bobina com "BAIXA DESFEITA" e "SUBSTITUÍDO PELO RECIBO Nº 0143"; Desfazer bloqueado; Ver recibo 0143', async () => {
    abrir([caminhoRecibo(CLIENTE_ID, 'r142')])
    await esperarRecibo('Recibo Nº 0142')
    const bobina = screen.getByRole('document', { name: 'Recibo 0142' })
    expect(within(bobina).getByText('BAIXA DESFEITA')).toBeInTheDocument()
    expect(within(bobina).getByText('SUBSTITUÍDO PELO RECIBO Nº 0143')).toBeInTheDocument()
    expect(within(bobina).getByText('Motivo: Forma errada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desfazer baixa' })).toBeDisabled()
    const quadro = screen.getByRole('region', { name: 'Para onde foi o dinheiro' })
    expect(within(quadro).getByText('Baixa desfeita')).toBeInTheDocument()
    const desfeita = screen.getByRole('region', { name: 'Baixa desfeita' })
    expect(within(desfeita).getByText('No recibo').nextElementSibling).toHaveTextContent('SUBSTITUÍDO PELO 0143')
    expect(within(desfeita).getByRole('button', { name: 'Ver recibo 0143' })).toBeInTheDocument()
  })

  test('FI-03 · Imprimir manda o recibo para a impressora (montador de @/lib/dispositivos); falha oferece Imprimir de novo', async () => {
    m.imprimir.mockRejectedValueOnce(new Error('Impressora sem papel'))
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }))
    expect(await screen.findByText('Impressora sem papel')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir de novo' }))
    await waitFor(() => expect(m.imprimir).toHaveBeenCalledTimes(2))
    const texto = comoTexto(m.imprimir.mock.calls[1][0])
    expect(texto).toContain('RECIBO Nº 0143')
    expect(texto).toContain('SALDO DEVEDOR TOTAL')
    await waitFor(() => expect(screen.queryByText('Impressora sem papel')).toBeNull())
  })

  test('FI-03 · WhatsApp abre o wa.me do cliente com o texto do recibo (só abre o link, nada é enviado pelo sistema)', async () => {
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/ }))
    expect(abertos).toHaveLength(1)
    expect(abertos[0].startsWith('https://wa.me/5587991027754?text=')).toBe(true)
    const texto = decodeURIComponent(abertos[0].split('?text=')[1])
    expect(texto).toContain('Recibo Nº 0143')
    expect(texto).toContain('Parcela 3 de 3 do DAV 004517')
    expect(texto).toContain('Compra quitada')
    expect(texto).toContain('Falta desta compra:')
    expect(texto).toContain('Saldo devedor total:')
  })

  test('FI-03 · Esc volta para a aba Pagamentos e recibos', async () => {
    const { rotaAtual } = abrir()
    await esperarRecibo()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`/host/financeiro/receber/${CLIENTE_ID}?aba=recibos`)
  })

  test('FI-03 · sem conexão ao abrir mostra o aviso e Tentar de novo carrega', async () => {
    m.recibo.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByText('Não foi possível abrir o recibo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esperarRecibo()
  })
})

describe('FI-03 · H16 Desfazer baixa', () => {
  test('FI-03 · desfazer: motivo obrigatório, senha do administrador, parcelas voltam e Dar a baixa certa leva o recibo desfeito', async () => {
    // quem não tem a função desfazer baixa: o banco pede a senha do administrador e o token volta na repetição
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'], loja: LOJA_PNZ })
    m.desfazerBaixa.mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Precisa da senha do administrador', 'financeiro.desfazer_baixa')).mockResolvedValueOnce(undefined)
    const { rotaAtual } = abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    expect(within(janela).getByText('Este recibo pagou 2 parcelas')).toBeInTheDocument()

    // sem motivo não vai ao banco
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    expect(await within(janela).findByText('Informe o motivo')).toBeInTheDocument()
    expect(m.desfazerBaixa).not.toHaveBeenCalled()

    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Valor errado' } })
    // depois da baixa desfeita o servidor devolve o recibo desfeito
    m.recibo.mockImplementation(async (a: { p_recibo_id: string }) => (a.p_recibo_id === 'r143' ? DESFEITO_143 : recibosPorId[a.p_recibo_id]))
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, desfeito: true, pode_desfazer: false, substituido_por_numero: null as unknown as number, desfeito_em: '2026-11-24T15:10:00-03:00' } : l)))
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))

    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))

    expect(await screen.findByText('Baixa desfeita')).toBeInTheDocument()
    expect(m.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'financeiro.desfazer_baixa', p_autorizador_id: AUTORIZADORES_EXEMPLO[0].id, p_senha: '1234' }))
    expect(m.desfazerBaixa).toHaveBeenCalledTimes(2)
    expect(m.desfazerBaixa.mock.calls[0][0]).toEqual({ p_baixa_id: 'b143', p_motivo: 'Valor errado' })
    expect(m.desfazerBaixa.mock.calls[1][0]).toEqual({ p_baixa_id: 'b143', p_motivo: 'Valor errado', p_token: 'token-1' })
    expect(screen.getByText('As 2 parcelas voltaram a ficar em aberto, com o saldo, a multa e os juros de antes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desfazer baixa' })).toBeDisabled()
    expect(within(screen.getByRole('document')).getByText('BAIXA DESFEITA')).toBeInTheDocument()

    // a baixa certa leva as mesmas parcelas e o recibo desfeito, para o recibo novo dizer "SUBSTITUI O RECIBO Nº 0143"
    fireEvent.click(screen.getAllByRole('button', { name: 'Dar a baixa certa' })[0])
    expect(await screen.findByRole('heading', { name: 'Dar baixa aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(caminhoBaixa(CLIENTE_ID, ['t-4517-3', 't-4702-2'], 'r143'))
  })

  test('FI-03 · recibo de uma parcela só não avisa de várias; a janela some no Esc sem gravar', async () => {
    m.recibo.mockImplementation(async () => ({ ...RECIBO_SIMPLES, parcelas: RECIBO_SIMPLES.parcelas.slice(0, 1) }))
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    expect(within(janela).queryByText(/pagou 2 parcelas/)).toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).toBeNull())
    expect(m.desfazerBaixa).not.toHaveBeenCalled()
  })

  test('FI-03 · só no mesmo dia: baixa de outro dia (pode_desfazer falso) não abre a janela e explica', async () => {
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, pode_desfazer: false } : l)))
    abrir()
    await esperarRecibo()
    const botao = screen.getByRole('button', { name: 'Desfazer baixa' })
    expect(botao).toBeDisabled()
    expect(botao).toHaveAttribute('title', 'Desfazer só no mesmo dia da baixa')
    expect(within(screen.getByRole('region', { name: 'Para onde foi o dinheiro' })).getByText('Só no mesmo dia da baixa')).toBeInTheDocument()
  })

  test('FI-03 · o banco recusa fora do dia (data do servidor): a mensagem fica na janela e nada muda', async () => {
    m.desfazerBaixa.mockRejectedValueOnce(new ErroRpc('fora_do_dia', 'A baixa só pode ser desfeita no mesmo dia em que foi lançada'))
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Forma errada' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    expect(await within(janela).findByText('A baixa só pode ser desfeita no mesmo dia em que foi lançada')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).toBeInTheDocument()
  })

  test('FI-03 · baixa que já estava desfeita (outro terminal): relê e avisa', async () => {
    m.desfazerBaixa.mockRejectedValueOnce(new ErroRpc('baixa_inexistente', 'Baixa não encontrada ou já desfeita'))
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Forma errada' } })
    m.recibo.mockImplementation(async (a: { p_recibo_id: string }) => (a.p_recibo_id === 'r143' ? DESFEITO_143 : recibosPorId[a.p_recibo_id]))
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    expect(await screen.findByText('Esta baixa já estava desfeita')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Desfazer baixa' })).toBeDisabled()
  })

  test('FI-03 · quem cancela a senha não leva erro e a janela fica aberta para tentar de novo', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver'], loja: LOJA_PNZ })
    m.desfazerBaixa.mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Precisa da senha do administrador', 'financeiro.desfazer_baixa'))
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Forma errada' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    await screen.findByRole('dialog', { name: 'Senha do administrador' })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Senha do administrador' })).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).queryByRole('alert')).toBeNull()
  })

  test('FI-03 · vindo do Desfazer da aba (?desfazer=1): abre a janela sozinha, uma vez só', async () => {
    const { rotaAtual } = abrir([`${URL_143}?desfazer=1`])
    expect(await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })).toBeInTheDocument()
    await waitFor(() => expect(rotaAtual()).toBe(URL_143))
  })

  test('FI-03 · ?desfazer=1 de uma baixa que já não pode desfazer só abre o recibo', async () => {
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, pode_desfazer: false } : l)))
    abrir([`${URL_143}?desfazer=1`])
    await esperarRecibo()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('FI-03 · baixa desfeita sem recibo novo oferece Dar a baixa certa; quem não tem a função de baixa não vê o botão', async () => {
    m.recibo.mockImplementation(async (a: { p_recibo_id: string }) => (a.p_recibo_id === 'r143' ? { ...DESFEITO_143, substituido_por_numero: null, substitui_numero: null } : recibosPorId[a.p_recibo_id]))
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, desfeito: true, pode_desfazer: false, substitui_numero: null as unknown as number, substitui_recibo_id: null as unknown as string, desfeito_em: '2026-11-24T15:10:00-03:00' } : l)))
    abrir()
    await esperarRecibo()
    expect(screen.getByText('Ainda sem recibo novo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dar a baixa certa' })).toBeInTheDocument()
  })
})

describe('FI-03 · regras do recibo (montador de @/lib/dispositivos)', () => {
  const linhasDoCupom = (r: Recibo, sigla = 'PNZ', desfeitoEm?: string | null) => comoTexto(montarRecibo(r, { sigla, desfeitoEm })).split('\n').filter((l) => !l.startsWith('['))

  test('FI-03 · o cupom do recibo 0143 sai igual ao desenho (48 colunas)', () => {
    expect(linhasDoCupom(RECIBO_0143)).toEqual([
      '             SMOKE HOUSE TABACARIA',
      '            Loja PNZ · Petrolina-PE',
      '                CNPJ a informar',
      '------------------------------------------------',
      '                 RECIBO Nº 0143',
      '       24/11/2026 14:32 · baixa por Lucas',
      '     SUBSTITUI O RECIBO Nº 0142 (DESFEITO)',
      '------------------------------------------------',
      'Cliente: Rafael Coelho Nunes',
      '------------------------------------------------',
      'COMPRA DAV 004517 · 03/08/2026',
      '1 ISQ ZIPPO CLASSIC CHROME                289,00',
      '2 ESS ZOMO LOVE 66 50G                     36,00',
      '1 SEDA ZOMO KS BROWN                        5,00',
      'Total da compra                           330,00',
      'PAGO AGORA: PARCELA 3 DE 3                110,00',
      '                 COMPRA QUITADA',
      '------------------------------------------------',
      'COMPRA DAV 004702 · 06/09/2026',
      '3 CX C/50 SEDA ZOMO KS                    360,00',
      '2 DICHAVADOR METAL 50MM                    90,00',
      '6 PITEIRA VIDRO SQUADAFUM                 150,00',
      'Total da compra                           600,00',
      'PAGO AGORA: PARCELA 2 DE 3                181,24',
      'Resta da parcela 2                         18,76',
      'FALTA DESTA COMPRA                        218,76',
      '------------------------------------------------',
      'Multa e juros                               8,76',
      'Desconto                                    0,00',
      'TOTAL PAGO                                300,00',
      'PIX                                       200,00',
      'Dinheiro                                  100,00',
      '------------------------------------------------',
      'SALDO DEVEDOR TOTAL                       403,56',
    ])
  })

  test('FI-03 · reimpressão mostra os valores do dia da baixa (o retrato do recibo), não os de hoje', () => {
    const outraHora = comoTexto(montarRecibo({ ...RECIBO_0143, saldo_devedor: 403.56 }, { sigla: 'PNZ' }))
    expect(outraHora).toContain('24/11/2026 14:32')
    expect(outraHora).toContain('SALDO DEVEDOR TOTAL                       403,56')
  })

  test('FI-03 · recibo de uma baixa desfeita: BAIXA DESFEITA, SUBSTITUÍDO PELO RECIBO Nº, quem desfez, quando e o motivo', () => {
    // a hora é a da linha em recibos_cliente (desfeito_em), que a tela passa ao montador
    const l = linhasDoCupom(RECIBO_0142, 'PNZ', '2026-11-24T14:28:00-03:00')
    expect(l).toContain('                 BAIXA DESFEITA')
    expect(l).toContain('        SUBSTITUÍDO PELO RECIBO Nº 0143')
    expect(l).toContain('     Desfeita por Lucas · 24/11/2026 14:28')
    expect(l).toContain('              Motivo: Forma errada')
    expect(l.join('\n')).not.toContain('SUBSTITUI O RECIBO')
    // sem a hora, só some a hora
    expect(linhasDoCupom(RECIBO_0142).some((x) => x.trim() === 'Desfeita por Lucas')).toBe(true)
  })

  test('FI-03 · com dispensa de multa e juros o cupom diz dispensados; o desconto sai na linha Desconto', () => {
    const r: Recibo = {
      ...RECIBO_SIMPLES,
      dispensou_multa_juros: true,
      desconto: 10,
      parcelas: RECIBO_SIMPLES.parcelas.map((p) => ({ ...p, multa: 0, juros: 0, multa_dispensada: p.multa, juros_dispensado: p.juros })),
    }
    const texto = comoTexto(montarRecibo(r, { sigla: 'PNZ' }))
    expect(texto).toContain('Multa e juros dispensados                   8,76')
    expect(texto).toContain('Desconto                                   10,00')
    expect(encargosDoRecibo(r)).toEqual({ pagos: 0, dispensados: 8.76 })
  })

  test('FI-03 · duas parcelas da mesma compra: a compra e os produtos saem uma vez, com um PAGO AGORA por parcela', () => {
    const [p1] = RECIBO_0143.parcelas
    const r: Recibo = {
      ...RECIBO_SIMPLES,
      parcelas: [
        { ...p1, parcela: 2, principal: 110, principal_depois: 0, falta_da_compra: 110 },
        { ...p1, titulo_id: 't-outra', parcela: 3, principal: 110, principal_depois: 0, falta_da_compra: 0 },
      ],
    }
    expect(comprasDoRecibo(r)).toHaveLength(1)
    const texto = comoTexto(montarRecibo(r, { sigla: 'PNZ' }))
    expect(texto.match(/COMPRA DAV 004517/g)).toHaveLength(1)
    expect(texto).toContain('PAGO AGORA: PARCELA 2 DE 3')
    expect(texto).toContain('PAGO AGORA: PARCELA 3 DE 3')
    expect(texto).toContain('COMPRA QUITADA') // vale o "falta" da última parcela da compra no recibo
  })

  test('FI-03 · CNPJ formatado ou "CNPJ a informar"; quantidade fracionada com vírgula', () => {
    expect(cnpjNoCupom('11222333000181')).toBe('CNPJ 11.222.333/0001-81')
    expect(cnpjNoCupom(null)).toBe('CNPJ a informar')
    expect(cnpjNoCupom('123')).toBe('CNPJ a informar')
    const r: Recibo = {
      ...RECIBO_SIMPLES,
      loja: { ...RECIBO_SIMPLES.loja, cnpj: '11222333000181' },
      parcelas: [{ ...RECIBO_SIMPLES.parcelas[0], compra: { ...RECIBO_SIMPLES.parcelas[0].compra, produtos: [{ descricao: 'Fumo a granel', quantidade: 0.5, total: 20 }] } }],
    }
    const texto = comoTexto(montarRecibo(r))
    expect(texto).toContain('CNPJ 11.222.333/0001-81')
    expect(texto).toContain('0,5 FUMO A GRANEL')
  })

  test('FI-03 · link do WhatsApp: com telefone vai para o cliente; sem telefone abre para escolher o contato', () => {
    expect(linkWhatsapp('(87) 99102-7754', 'Oi, tudo bem?')).toBe('https://wa.me/5587991027754?text=Oi%2C%20tudo%20bem%3F')
    expect(linkWhatsapp(null, 'Oi')).toBe('https://wa.me/?text=Oi')
    const texto = mensagemRecibo(RECIBO_0143, 'Smoke House PNZ', (n) => reais(n).replace(/ /g, ' '), () => '24/11/2026 14:32')
    expect(texto).toContain('Olá, Rafael. Recibo Nº 0143 da Smoke House PNZ, de 24/11/2026 14:32.')
    expect(texto).toContain('Recebemos R$ 300,00 (PIX R$ 200,00 + Dinheiro R$ 100,00).')
    expect(texto).toContain('- Parcela 3 de 3 do DAV 004517: R$ 110,00')
    expect(texto).toContain('Multa e juros pagos: R$ 8,76')
    expect(texto).toContain('Saldo devedor total: R$ 403,56')
  })

  test('FI-03 · carregarRecibo acha o recibo que este substitui e o que o substituiu pela lista do cliente', async () => {
    const d = await carregarRecibo(CLIENTE_ID, 'r143', LOJA_PNZ.id)
    expect(d.linha?.baixa_id).toBe('b143')
    expect(d.substituido?.id).toBe('r142')
    expect(d.substituido?.recibo.motivo_desfazer).toBe('Forma errada')
    expect(d.contas).toEqual({ Dinheiro: 'Caixa da loja', PIX: 'Conta PIX', Débito: 'Banco', Crédito: 'Banco' })
    const antigo = await carregarRecibo(CLIENTE_ID, 'r142', LOJA_PNZ.id)
    expect(antigo.substituidoPor).toEqual({ id: 'r143', numero: 143 })
    expect(antigo.substituido).toBeNull()
  })

  test('FI-03 · o recibo abre mesmo sem os nomes das contas (formas_pagamento_caixa falhou)', async () => {
    m.formasPagamentoCaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'x'))
    const d = await carregarRecibo(CLIENTE_ID, 'r143', LOJA_PNZ.id)
    expect(d.contas).toEqual({})
    expect(d.recibo.numero).toBe(143)
  })
})

describe('FI-03 · extrato do cliente a prazo (A4 pelo motor do H24, PDF e WhatsApp)', () => {
  const contexto = {
    empresa: { nomeFantasia: 'Smoke House PNZ', loja: 'PNZ', cidade: 'Petrolina', uf: 'PE', cnpj: null },
    usuario: 'Lucas',
    emitidoEm: '2026-11-24T14:40:00-03:00',
  }
  const t = (n: number) => reais(n).replace(/ /g, ' ')

  test('FI-03 · linhas do extrato: situação de cada parcela, compra cancelada sem valor e vencidas marcadas', () => {
    const d = dadosDoExtrato(EXTRATO_EXEMPLO, t)
    const parcelas = d.parcelas
    expect(parcelas).toHaveLength(8)
    const vencida = parcelas.find((l) => l.compra?.toString().startsWith('DAV 004517') && l.parcela === '3 de 3')!
    expect(vencida).toMatchObject({ situacao: 'Vencida há 37 dias', valor: 110, em_aberto: 110, multa: 2.2, juros: 1.36, total_hoje: 113.56, vencida: true })
    const paga = parcelas.find((l) => l.compra?.toString().startsWith('DAV 004517') && l.parcela === '1 de 3')!
    expect(paga).toMatchObject({ situacao: 'Paga', em_aberto: 0, total_hoje: 0, vencida: false })
    const cancelada = parcelas.find((l) => l.compra?.toString().includes('COMPRA CANCELADA'))!
    expect(cancelada).toMatchObject({ situacao: 'Cancelada', valor: null, total_hoje: 0, vencida: false })
    expect(parcelas.find((l) => l.parcela === '3 de 3' && l.compra?.toString().startsWith('DAV 004702'))).toMatchObject({ situacao: 'A vencer', total_hoje: 200 })
    expect(parcelas.filter((l) => l.vencida)).toHaveLength(2)
    expect(d.produtos).toHaveLength(9)
  })

  test('FI-03 · o modelo do A4 fecha o total em aberto hoje com o número do servidor (R$ 703,56) e conta as vencidas', () => {
    const modelo = modeloDoExtrato(EXTRATO_EXEMPLO, contexto, t)
    expect(modelo.definicao.titulo).toBe('Extrato a prazo · Rafael Coelho Nunes')
    const resumo = JSON.stringify(modelo.secoes[0].linhas)
    expect(resumo).toContain('Em aberto hoje, com multa e juros')
    expect(resumo).toContain('703,56')
    expect(resumo).toContain('Parcelas vencidas')
    expect(modelo.secoes.map((s) => s.id)).toEqual(['parcelas', 'produtos'])
  })

  test('FI-03 · PDF: arquivo válido, uma ou mais folhas A4, com o cliente, as compras e a situação das parcelas', () => {
    const modelo = modeloDoExtrato(EXTRATO_EXEMPLO, contexto, t)
    const paginas = paginasDoExtrato(modelo)
    expect(paginas.length).toBeGreaterThan(0)
    const bytes = pdfDoExtrato(modelo, paginas)
    const texto = new TextDecoder('latin1').decode(bytes)
    expect(texto.startsWith('%PDF-')).toBe(true)
    expect(texto).toContain('Rafael Coelho Nunes')
    expect(texto).toContain('DAV 004517')
    expect(texto).toContain('Vencida h')
    expect(texto).toContain('703,56')
    expect(nomeDoPdf('Rafael Coelho Nunes', hojeIso('2026-11-24T14:40:00-03:00'))).toBe('extrato-rafael-coelho-nunes_2026-11-24.pdf')
    expect(nomeDoPdf('  ', '2026-11-24')).toBe('extrato-cliente_2026-11-24.pdf')
  })

  test('FI-03 · a data de hoje da loja: 21:30 de Recife ainda é o mesmo dia (23:59 UTC virou o dia seguinte)', () => {
    expect(hojeIso('2026-12-02T00:30:00Z')).toBe('2026-12-01')
    expect(hojeIso('2026-11-24T14:40:00-03:00')).toBe('2026-11-24')
  })

  test('FI-03 · texto do WhatsApp: compras com as parcelas em aberto, cancelada fora, total de hoje do servidor', () => {
    const texto = mensagemExtrato(EXTRATO_EXEMPLO, 'Smoke House PNZ', t)
    expect(texto).toContain('Olá, Rafael. Aqui é da Smoke House PNZ. Segue o extrato do seu crediário:')
    expect(texto).toContain('DAV 004517 (03/08/2026), R$ 330,00:')
    expect(texto).toContain('- Parcela 3 de 3, vence em 18/10/2026, vencida há 37 dias: R$ 113,56 hoje')
    expect(texto).not.toContain('004931') // compra cancelada
    expect(texto).toContain('Total em aberto hoje, com multa e juros: R$ 703,56')
  })

  test('FI-03 · situação e título da compra', () => {
    const c = EXTRATO_EXEMPLO.compras[0]
    expect(situacaoNoExtrato(c, c.parcelas[2])).toBe('Vencida há 37 dias')
    expect(tituloDaCompra(c, t)).toBe('DAV 004517 · 03/08/2026 · R$ 330,00')
    expect(definicaoExtrato('Ana').filtros).toEqual({ periodo: false, operador: false })
  })

  test('FI-03 · janela Extrato: resumo do servidor; PDF baixa o arquivo; WhatsApp abre o wa.me; Imprimir chama a impressão do navegador', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {})
    const aoFechar = vi.fn()
    render(<JanelaExtrato aberta extrato={EXTRATO_EXEMPLO as ExtratoCliente} contexto={contexto} nomeLoja="Smoke House PNZ" aoFechar={aoFechar} />)
    const janela = await screen.findByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
    expect(sem(within(janela).getByTestId('extrato-total').textContent)).toBe('R$ 703,56')
    expect(within(janela).getByText('Parcelas vencidas').nextElementSibling).toHaveTextContent('2')
    expect(within(janela).getByText('Compras a prazo').nextElementSibling).toHaveTextContent('3')

    fireEvent.click(within(janela).getByRole('button', { name: 'PDF' }))
    await waitFor(() => expect(m.baixar).toHaveBeenCalledTimes(1))
    const [bytes, nome, tipo] = m.baixar.mock.calls[0]
    expect(nome).toBe('extrato-rafael-coelho-nunes_2026-11-24.pdf')
    expect(tipo).toBe('application/pdf')
    expect(new TextDecoder('latin1').decode(bytes as Uint8Array).startsWith('%PDF-')).toBe(true)

    fireEvent.click(within(janela).getByRole('button', { name: /WhatsApp/ }))
    expect(abertos).toHaveLength(1)
    expect(abertos[0].startsWith('https://wa.me/5587991027754?text=')).toBe(true)
    expect(sem(decodeURIComponent(abertos[0].split('?text=')[1]))).toContain('Total em aberto hoje, com multa e juros: R$ 703,56')

    fireEvent.click(within(janela).getByRole('button', { name: 'Imprimir' }))
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1))
    // as folhas A4 existem só enquanto imprime
    expect(document.querySelector('.rl-impressao')).not.toBeNull()
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    await waitFor(() => expect(document.querySelector('.rl-impressao')).toBeNull())
    imprimir.mockRestore()
  })

  test('FI-03 · cliente sem telefone: o WhatsApp abre sem número, para escolher o contato', async () => {
    const semFone = { ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, telefone: null } } as ExtratoCliente
    render(<JanelaExtrato aberta extrato={semFone} contexto={contexto} nomeLoja="Smoke House PNZ" aoFechar={() => {}} />)
    const janela = await screen.findByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
    expect(within(janela).getByText(/Cliente sem telefone com DDD/)).toBeInTheDocument()
    fireEvent.click(within(janela).getByRole('button', { name: /WhatsApp/ }))
    expect(abertos[0].startsWith('https://wa.me/?text=')).toBe(true)
  })

  test('FI-03 · falha ao gerar o PDF mostra o aviso', async () => {
    m.baixar.mockImplementationOnce(() => {
      throw new Error('sem disco')
    })
    render(<JanelaExtrato aberta extrato={EXTRATO_EXEMPLO as ExtratoCliente} contexto={contexto} nomeLoja="Smoke House PNZ" aoFechar={() => {}} />)
    const janela = await screen.findByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
    fireEvent.click(within(janela).getByRole('button', { name: 'PDF' }))
    expect(await within(janela).findByText('Não foi possível gerar o PDF')).toBeInTheDocument()
  })
})

describe('FI-03 · recibos de lojas diferentes e campos da 1040 (loja_id, substitui_recibo_id, desfeito_em)', () => {
  const LEM = LOJA_LEM.id
  const r142 = LINHAS_RECIBOS.find((l) => l.recibo_id === 'r142')!
  const r143 = LINHAS_RECIBOS.find((l) => l.recibo_id === 'r143')!
  // A numeração é por loja: o mesmo cliente tem um 0142 desfeito e um 0143 que o substitui também na LEM, e essas linhas vêm antes.
  const daLem = [
    { ...r143, recibo_id: 'r143-lem', baixa_id: 'b143-lem', loja_id: LEM, substitui_recibo_id: 'r142-lem' },
    { ...r142, recibo_id: 'r142-lem', baixa_id: 'b142-lem', loja_id: LEM, desfeito_em: '2026-11-20T09:00:00-03:00' },
  ]
  const cupom = (nome: string) => screen.getByRole('document', { name: nome })

  test('FI-03 · o recibo que este substitui sai pelo substitui_recibo_id, não pelo número 0142 que também existe na outra loja', async () => {
    m.recibosCliente.mockResolvedValue([...daLem, ...LINHAS_RECIBOS])
    const d = await carregarRecibo(CLIENTE_ID, 'r143', LOJA_PNZ.id)
    expect(d.substituido).toMatchObject({ id: 'r142', desfeitoEm: '2026-11-24T14:28:00-03:00' })
    expect(m.recibo).toHaveBeenCalledWith({ p_recibo_id: 'r142' })
    expect(m.recibo).not.toHaveBeenCalledWith({ p_recibo_id: 'r142-lem' })
  })

  test('FI-03 · o recibo que substituiu este sai pelo substitui_recibo_id, não pelo 0143 da outra loja', async () => {
    m.recibosCliente.mockResolvedValue([...daLem, ...LINHAS_RECIBOS])
    const d = await carregarRecibo(CLIENTE_ID, 'r142', LOJA_PNZ.id)
    expect(d.substituidoPor).toEqual({ id: 'r143', numero: 143 })
    const outra = await carregarRecibo(CLIENTE_ID, 'r142-lem', LOJA_PNZ.id)
    expect(outra.substituidoPor).toEqual({ id: 'r143-lem', numero: 143 })
  })

  test('FI-03 · na tela o recibo desfeito é o da mesma loja, com a hora em que a baixa dele foi desfeita', async () => {
    m.recibosCliente.mockResolvedValue([...daLem, ...LINHAS_RECIBOS])
    abrir()
    await esperarRecibo()
    const antigo = screen.getByRole('region', { name: 'Recibo 0142' })
    expect(within(antigo).getByText('Desfeito por').nextElementSibling).toHaveTextContent('Lucas · 14:28')
    expect(within(antigo).getByText('Lançado em Dinheiro')).toBeInTheDocument()
  })

  test('FI-03 · a hora do desfeito é a da linha (desfeito_em de recibos_cliente), na tela e no cupom; sem ela, só some a hora', async () => {
    abrir([caminhoRecibo(CLIENTE_ID, 'r142')])
    await esperarRecibo('Recibo Nº 0142')
    expect(within(screen.getByRole('region', { name: 'Baixa desfeita' })).getByText('Desfeito por').nextElementSibling).toHaveTextContent('Lucas · 14:28')
    expect(within(cupom('Recibo 0142')).getByText(/^Desfeita por Lucas/)).toHaveTextContent('Desfeita por Lucas · 24/11/2026 14:28')
  })

  test('FI-03 · linha sem desfeito_em: a tela mostra "—" e o cupom não imprime hora (nada de data inválida)', async () => {
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r142' ? { ...l, desfeito_em: null as unknown as string } : l)))
    abrir([caminhoRecibo(CLIENTE_ID, 'r142')])
    await esperarRecibo('Recibo Nº 0142')
    expect(within(screen.getByRole('region', { name: 'Baixa desfeita' })).getByText('Desfeito por').nextElementSibling).toHaveTextContent('Lucas · —')
    const linha = within(cupom('Recibo 0142')).getByText(/^Desfeita por Lucas/)
    expect(linha.textContent?.trim()).toBe('Desfeita por Lucas')
    expect(document.body.textContent).not.toMatch(/Invalid|NaN/)
  })

  test('FI-03 · depois de desfazer, a hora que aparece é a da linha relida (o conteúdo do recibo não precisa trazer desfeito_em)', async () => {
    abrir()
    await esperarRecibo()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Valor errado' } })
    m.recibo.mockImplementation(async (a: { p_recibo_id: string }) => (a.p_recibo_id === 'r143' ? DESFEITO_143 : recibosPorId[a.p_recibo_id]))
    m.recibosCliente.mockResolvedValue(
      LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, desfeito: true, pode_desfazer: false, desfeito_em: '2026-11-24T15:10:00-03:00' } : l)),
    )
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Baixa desfeita' })).toHaveTextContent('Lucas · 15:10'))
    expect(DESFEITO_143).not.toHaveProperty('desfeito_em')
  })

  test('FI-03 · recibo da loja da sessão: sigla da sessão no cupom e formas dessa loja', async () => {
    abrir()
    await esperarRecibo()
    expect(within(cupom('Recibo 0143')).getByText(/^Loja PNZ/)).toBeInTheDocument()
    expect(m.formasPagamentoCaixa).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id })
  })

  test('FI-03 · recibo de outra loja: formas e contas, sigla do cupom e quem autoriza são os da loja do recibo (loja_id), não os da sessão', async () => {
    definirSessaoTeste({
      nome: 'Carla',
      perfil: 'operador_caixa',
      permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'],
      loja: LOJA_PNZ,
      lojas: [LOJA_PNZ, LOJA_LEM],
    })
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' ? { ...l, loja_id: LEM } : l)))
    m.desfazerBaixa.mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Precisa da senha do administrador', 'financeiro.desfazer_baixa'))
    abrir()
    await esperarRecibo()
    expect(m.formasPagamentoCaixa).toHaveBeenCalledWith({ p_loja_id: LEM })
    expect(m.formasPagamentoCaixa).not.toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id })
    expect(within(cupom('Recibo 0143')).getByText(/^Loja LEM/)).toBeInTheDocument()
    expect(within(cupom('Recibo 0143')).queryByText(/Loja PNZ/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/ }))
    expect(decodeURIComponent(abertos[0].split('?text=')[1])).toContain('da Smoke House LEM')
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer baixa' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Forma errada' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Desfazer baixa/ }))
    await screen.findByRole('dialog', { name: 'Senha do administrador' })
    expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'financeiro.desfazer_baixa', p_loja_id: LEM })
  })

  test('FI-03 · carregarRecibo: sem a linha do recibo na lista, as formas são as da loja da sessão', async () => {
    m.recibosCliente.mockResolvedValue(LINHAS_RECIBOS.filter((l) => l.recibo_id !== 'r143'))
    const d = await carregarRecibo(CLIENTE_ID, 'r143', LOJA_PNZ.id)
    expect(d.linha).toBeNull()
    expect(d.lojaId).toBe(LOJA_PNZ.id)
    expect(d.substituido).toBeNull()
    expect(m.formasPagamentoCaixa).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id })
  })
})
