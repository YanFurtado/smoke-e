import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))

import { comoTexto, criarSaidaMemoria, usarSaida, type SaidaMemoria } from '@/lib/dispositivos'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '@testes/unit/utilitarios/render'
import { usarFonteH03 } from './fonte'
import { criarFonteMemoriaH03, DIVERGENCIA_ANA, FORMA, resumoCego, resumosExemplo, type FonteMemoriaH03, type OpcoesMemoriaH03 } from './memoria'
import rota from './rota'
import Tela from './Tela'

const TODAS = ['host.acessar', 'host.caixas', 'relatorios.ver', 'caixa.desfazer_divergencia']
let fonte: FonteMemoriaH03
let saida: SaidaMemoria

async function abrir(o: OpcoesMemoriaH03 = {}, permissoes = TODAS, url = '/host/caixas') {
  definirSessaoTeste({ permissoes })
  fonte = criarFonteMemoriaH03(o)
  usarFonteH03(fonte)
  const r = renderComRoteador(<Tela />, { url, caminho: '/host/caixas' })
  await screen.findByLabelText('Dia dos caixas')
  await waitFor(() => expect(screen.queryByRole('grid', { name: 'Caixas do dia' }) ?? screen.queryByText('Nenhum caixa neste dia')).not.toBeNull())
  return r
}

const linha = (nome: RegExp) => within(screen.getByRole('grid', { name: 'Caixas do dia' })).getByRole('row', { name: nome })
const conferencia = () => screen.findByRole('region', { name: 'Conferência do caixa' })

beforeEach(() => {
  m.autorizadores.mockReset()
  m.autorizar.mockReset()
  saida = criarSaidaMemoria()
  usarSaida(saida)
})
afterEach(() => {
  usarFonteH03()
  usarSaida(null)
})

describe('RT-01 · H03 Caixas', () => {
  it('RT-01 · rota /host/caixas com host.caixas', () => {
    expect(rota).toMatchObject({ codigo: 'H03', app: 'host', caminho: 'caixas', permissao: 'host.caixas' })
  })

  it('RT-01 · lista os caixas do dia: terminal, operador, abertura, fechamento, vendido e situação', async () => {
    await abrir()
    const tabela = screen.getByRole('grid', { name: 'Caixas do dia' })
    for (const t of ['Terminal', 'Operador', 'Abertura', 'Fechamento', 'Vendido', 'Situação']) expect(within(tabela).getByRole('columnheader', { name: t })).toBeInTheDocument()
    const arthur = linha(/Arthur/)
    expect(arthur).toHaveTextContent('Terminal 01')
    expect(arthur).toHaveTextContent('07:58')
    expect(arthur).toHaveTextContent('1.846,20')
    expect(arthur).toHaveTextContent('Aberto')
    const ana = linha(/Ana/)
    expect(ana).toHaveTextContent('08:02')
    expect(ana).toHaveTextContent('13:10')
    expect(ana).toHaveTextContent('1.012,30')
    expect(ana).toHaveTextContent('Com divergência')
    expect(fonte.chamadas).toContain('caixas:loja-pnz:2026-11-24')
    expect(screen.getByText('Caixas do dia e os abertos · só leitura')).toBeInTheDocument()
  })

  it('RT-01 · só leitura: nenhum botão de abrir, fechar ou lançar', async () => {
    await abrir()
    await conferencia()
    for (const nome of [/Abrir caixa/, /Fechar caixa/, /Lançar divergência/, /Sangria/, /Suprimento/]) expect(screen.queryByRole('button', { name: nome })).toBeNull()
  })

  it('RT-01 · o dia abre em hoje do servidor, com a data em dd/mm/aaaa', async () => {
    await abrir()
    expect(screen.getByLabelText('Dia dos caixas')).toHaveValue('2026-11-24')
    expect(screen.getByText('24/11/2026')).toBeInTheDocument()
  })

  it('RT-01 · total do dia soma a coluna Vendido e confere com o relatório Vendas por período', async () => {
    await abrir()
    expect(await screen.findByText('Soma igual ao relatório Vendas por período')).toBeInTheDocument()
    expect(screen.getByText('3.482,50')).toBeInTheDocument()
    expect(fonte.chamadas).toContain('relatorio:loja-pnz:2026-11-24')
  })

  it('RT-01 · quando a soma não bate com o relatório, avisa com a diferença', async () => {
    await abrir({ totalRelatorio: 4133.55 })
    const aviso = await screen.findByText('A soma não bate com o relatório Vendas por período')
    expect(aviso.closest('[role]')).toHaveTextContent(/Relatório R\$\s4\.133,55 · diferença −R\$\s651,05/)
    expect(screen.queryByText('Soma igual ao relatório Vendas por período')).toBeNull()
  })

  it('RT-01 · sem relatorios.ver a conferência com o relatório não aparece e o relatório nem é pedido', async () => {
    await abrir({}, ['host.acessar', 'host.caixas'])
    await conferencia()
    expect(screen.getByText('3.482,50')).toBeInTheDocument()
    expect(screen.queryByText(/relatório Vendas por período/)).toBeNull()
    expect(fonte.chamadas.some((c) => c.startsWith('relatorio:'))).toBe(false)
  })

  it('RT-01 · relatório indisponível: diz que não conseguiu conferir, sem inventar que bateu', async () => {
    await abrir({ totalRelatorio: { erro: 'sem_conexao', mensagem: 'Sem conexão com o servidor' } })
    expect(await screen.findByText('Não foi possível conferir com o relatório Vendas por período')).toBeInTheDocument()
    expect(screen.queryByText('Soma igual ao relatório Vendas por período')).toBeNull()
  })

  it('RT-01 · dia anterior nunca aparece como Aberto: o caixa sem fechamento aparece como "Sem fechamento"', async () => {
    await abrir({
      dias: {
        '2026-11-24': [],
        '2026-11-23': [{ id: 'cx-ontem', terminal: 1, operadorId: 'u1', operador: 'Arthur', abertoEm: '2026-11-23T08:00:00-03:00', fechadoEm: null, vendido: 912.5, situacao: 'aberto', temDivergencia: false }],
      },
      resumos: { 'cx-ontem': { ...(await criarFonteMemoriaH03().resumo('cx-arthur')), caixa_id: 'cx-ontem', aberto_em: '2026-11-23T08:00:00-03:00', fechado_em: null } },
    })
    fireEvent.change(screen.getByLabelText('Dia dos caixas'), { target: { value: '2026-11-23' } })
    await waitFor(() => expect(linha(/Arthur/)).toHaveTextContent('Sem fechamento'))
    expect(linha(/Arthur/)).not.toHaveTextContent('Aberto')
    const c = await conferencia()
    expect(c).toHaveTextContent('sem fechamento registrado')
    expect(fonte.chamadas).toContain('caixas:loja-pnz:2026-11-23')
  })

  it('RT-01 · dia futuro não existe: ?data no futuro cai em hoje e o campo limita o máximo', async () => {
    await abrir({}, TODAS, '/host/caixas?data=2026-12-01')
    expect(screen.getByLabelText('Dia dos caixas')).toHaveValue('2026-11-24')
    expect(screen.getByLabelText('Dia dos caixas')).toHaveAttribute('max', '2026-11-24')
    fireEvent.change(screen.getByLabelText('Dia dos caixas'), { target: { value: '2026-12-05' } })
    await waitFor(() => expect(screen.getByLabelText('Dia dos caixas')).toHaveValue('2026-11-24'))
  })

  it('RT-01 · dia sem caixa mostra a mensagem e nenhum total', async () => {
    const r = await abrir()
    fireEvent.change(screen.getByLabelText('Dia dos caixas'), { target: { value: '2026-11-20' } })
    expect(await screen.findByText('Nenhum caixa neste dia')).toBeInTheDocument()
    expect(screen.queryByText('Total do dia')).toBeNull()
    r.unmount()
  })

  it('RT-01 · conferência do caixa clicado: sistema, informado e diferença por forma, com o total do servidor', async () => {
    await abrir()
    fireEvent.click(linha(/Ana/))
    const c = await conferencia()
    expect(c).toHaveTextContent('Caixa de Ana · aberto às 08:02 · 24/11/2026')
    expect(c).toHaveTextContent('Terminal 02 · fechado às 13:10 pelo DAV')
    const tabela = within(c).getByRole('table', { name: 'Conferência por forma de pagamento' })
    const dinheiro = within(tabela).getByRole('row', { name: /Dinheiro \(gaveta\)/ })
    expect(dinheiro).toHaveTextContent('412,00')
    expect(dinheiro).toHaveTextContent('402,00')
    expect(within(dinheiro).getByText('−10,00')).toHaveClass('text-erro')
    expect(within(tabela).getByRole('row', { name: /^Pix/ })).toHaveTextContent('318,40318,400,00')
    // total_recebido do banco, sem conta na tela
    expect(within(tabela).getByRole('row', { name: /Total recebido/ })).toHaveTextContent('962,30')
    expect(c).toHaveTextContent('PRAZO e Crédito do cliente não entram no total recebido')
    expect(fonte.chamadas).toContain('resumo:cx-ana')
  })

  describe('fechamento cego (migração 1020)', () => {
    const semDivergencia = () => ({ ...resumosExemplo()['cx-ana'], divergencias: [] })
    const informados = { [FORMA.dinheiro]: 402, [FORMA.pix]: 318.1, [FORMA.debito]: 146.9, [FORMA.credito]: 85, [FORMA.prazo]: 50, [FORMA.creditoCliente]: 0 }

    it('RT-01 · mostra o esperado, o informado e a diferença que o banco mandou, e o total conferido', async () => {
      await abrir({ resumos: { ...resumosExemplo(), 'cx-ana': resumoCego(semDivergencia(), informados) } })
      fireEvent.click(linha(/Ana/))
      const tabela = within(await conferencia()).getByRole('table', { name: 'Conferência por forma de pagamento' })
      const dinheiro = within(tabela).getByRole('row', { name: /Dinheiro \(gaveta\)/ })
      expect(dinheiro).toHaveTextContent('412,00402,00−10,00')
      expect(within(tabela).getByRole('row', { name: /^Pix/ })).toHaveTextContent('318,40318,10−0,30')
      // esperado_total, informado_total e diferenca_total: só as formas informadas que contam no total recebido
      const total = within(tabela).getByRole('row', { name: /Total conferido/ })
      expect(total).toHaveTextContent('962,30952,00−10,30')
      expect(within(total).getByText('−10,30')).toHaveClass('text-erro')
      // o Total recebido do banco continua como era
      expect(within(tabela).getByRole('row', { name: /Total recebido/ })).toHaveTextContent('962,30')
    })

    it('RT-01 · caixa fechado antes da 1020 (retrato sem esperado, diferença e totais): "—" no lugar, sem zero nem NaN', async () => {
      const antigo = resumoCego(semDivergencia(), informados, { retratoAntigo: true })
      await abrir({ resumos: { ...resumosExemplo(), 'cx-ana': antigo } })
      fireEvent.click(linha(/Ana/))
      const c = await conferencia()
      const tabela = within(c).getByRole('table', { name: 'Conferência por forma de pagamento' })
      const dinheiro = within(tabela).getByRole('row', { name: /^Dinheiro/ })
      expect(dinheiro).toHaveTextContent('—402,00—')
      expect(within(tabela).getByRole('row', { name: /Total conferido/ })).toHaveTextContent('———')
      expect(c.textContent).not.toMatch(/NaN|Infinity|undefined|null/)
    })

    it('RT-01 · caixa sem fechamento cego não ganha a linha de total conferido', async () => {
      await abrir()
      fireEvent.click(linha(/Ana/))
      const tabela = within(await conferencia()).getByRole('table', { name: 'Conferência por forma de pagamento' })
      expect(within(tabela).queryByRole('row', { name: /Total conferido/ })).toBeNull()
    })
  })

  it('RT-01 · divergência em vigor: forma, valor, motivo, quem lançou e até quando dá para desfazer', async () => {

    await abrir()
    fireEvent.click(linha(/Ana/))
    const c = await conferencia()
    const d = within(c).getByRole('list', { name: 'Divergências' })
    expect(d).toHaveTextContent(/Divergência em Dinheiro · −R\$\s10,00/)
    expect(d).toHaveTextContent('Motivo: troco dado a mais')
    expect(d).toHaveTextContent('Lançada por Ana às 13:08 · desfazer até 23:59 de hoje')
  })

  it('RT-01 · caixa aberto: sem divergência, sem Desfazer, informado e diferença ainda em branco', async () => {
    await abrir()
    const c = await conferencia() // o primeiro caixa (Arthur, aberto) vem selecionado
    expect(c).toHaveTextContent('Caixa de Arthur · aberto às 07:58 · 24/11/2026')
    expect(c).toHaveTextContent('Terminal 01 · caixa aberto')
    expect(within(c).queryByRole('button', { name: 'Desfazer divergência' })).toBeNull()
    expect(within(c).getByRole('button', { name: 'Comprovante' })).toBeEnabled()
    expect(within(c).getByRole('row', { name: /^Pix/ })).toHaveTextContent('720,00——')
  })

  it('RT-01 · comprovante reaproveita o do D22 e abre direto a impressão, sem prévia na tela', async () => {
    await abrir()
    fireEvent.click(linha(/Ana/))
    const c = await conferencia()
    fireEvent.click(within(c).getByRole('button', { name: 'Comprovante' }))
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    const texto = comoTexto(saida.trabalhos[0].documento)
    expect(texto).toContain('SMOKE HOUSE TABACARIA')
    expect(texto).toContain('FECHAMENTO DE CAIXA')
    expect(texto).toMatch(/Caixa de Ana\s+Terminal 02/)
    expect(texto).toMatch(/Dinheiro contado\s+402,00/)
    expect(screen.queryByLabelText('Comprovante de fechamento')).toBeNull()
  })

  it('RT-01 · duplo clique no Comprovante imprime uma vez só', async () => {
    await abrir({ atraso: 20 })
    fireEvent.click(linha(/Ana/))
    const botao = within(await conferencia()).getByRole('button', { name: 'Comprovante' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80))
    })
    expect(saida.trabalhos).toHaveLength(1)
  })

  it('RT-01 · comprovante de caixa aberto relê o caixa para sair com os valores de agora (prévia)', async () => {
    await abrir()
    const c = await conferencia()
    fonte.chamadas.length = 0
    fireEvent.click(within(c).getByRole('button', { name: 'Comprovante' }))
    await waitFor(() => expect(saida.trabalhos).toHaveLength(1))
    expect(fonte.chamadas).toContain('resumo:cx-arthur')
    expect(comoTexto(saida.trabalhos[0].documento)).toContain('FECHAMENTO DE CAIXA (PRÉVIA)')
  })

  it('RT-01 · falha na impressão aparece com "Imprimir de novo"', async () => {
    await abrir()
    saida.imprimir = async () => {
      throw new Error('A impressora não respondeu')
    }
    fireEvent.click(within(await conferencia()).getByRole('button', { name: 'Comprovante' }))
    expect(await screen.findByText('A impressora não respondeu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Imprimir de novo' })).toBeInTheDocument()
  })
})

describe('RT-01 · H03 desfazer divergência', () => {
  async function abrirDesfazer() {
    fireEvent.click(linha(/Ana/))
    const c = await conferencia()
    fireEvent.click(within(c).getByRole('button', { name: 'Desfazer divergência' }))
    return await screen.findByRole('dialog', { name: 'Desfazer divergência' })
  }

  it('RT-01 · no mesmo dia, com permissão: desfaz pelo banco, o caixa volta ao valor do sistema e a lista perde "Com divergência"', async () => {
    await abrir()
    const j = await abrirDesfazer()
    expect(j).toHaveTextContent('A divergência em Dinheiro (−R$ 10,00), lançada por Ana às 13:08, deixa de valer')
    fireEvent.change(within(j).getByLabelText('Motivo (opcional)'), { target: { value: 'Contei de novo' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Desfazer divergência' }))
    expect(await screen.findByText('Divergência em Dinheiro desfeita')).toBeInTheDocument()
    expect(fonte.desfeitas).toEqual([{ divergenciaId: DIVERGENCIA_ANA.id, motivo: 'Contei de novo', token: null }])
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(linha(/Ana/)).toHaveTextContent('Fechado'))
    expect(linha(/Ana/)).not.toHaveTextContent('Com divergência')
    const c = await conferencia()
    expect(within(c).queryByRole('button', { name: 'Desfazer divergência' })).toBeNull()
    expect(within(c).getByRole('row', { name: /^Dinheiro/ })).toHaveTextContent('412,00412,000,00')
  })

  it('RT-01 · duplo clique em Desfazer grava uma vez só', async () => {
    await abrir({ atraso: 20 })
    const j = await abrirDesfazer()
    const botao = within(j).getByRole('button', { name: 'Desfazer divergência' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    expect(await screen.findByText('Divergência em Dinheiro desfeita')).toBeInTheDocument()
    expect(fonte.chamadas.filter((c) => c.startsWith('desfazer:'))).toHaveLength(1)
  })

  it('RT-01 · sem a permissão, o banco pede a senha de quem tem e a tela repete com o token', async () => {
    m.autorizadores.mockResolvedValue([{ id: 'u-gerente', nome: 'Marina', perfil: 'Gerente' }])
    m.autorizar.mockResolvedValue('token-123')
    await abrir({ exigeSenha: true }, ['host.acessar', 'host.caixas'])
    const j = await abrirDesfazer()
    fireEvent.click(within(j).getByRole('button', { name: 'Desfazer divergência' }))
    const pedido = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(pedido).getByText(/Desfazer divergência em Dinheiro/)).toBeInTheDocument()
    fireEvent.change(within(pedido).getByLabelText('Senha de Marina'), { target: { value: '1234' } })
    fireEvent.click(within(pedido).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Divergência em Dinheiro desfeita')).toBeInTheDocument()
    expect(m.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'caixa.desfazer_divergencia', p_autorizador_id: 'u-gerente', p_senha: '1234' }))
    expect(fonte.desfeitas[0]).toMatchObject({ divergenciaId: DIVERGENCIA_ANA.id, token: 'token-123' })
  })

  it('RT-01 · fora do dia: o botão fica desligado e o texto diz que só se desfaz no dia do lançamento', async () => {
    // o servidor já está em 25/11; a divergência é de 24/11
    await abrir({
      hoje: '2026-11-25',
      dias: { '2026-11-25': [], '2026-11-24': [{ id: 'cx-ana', terminal: 2, operadorId: 'u', operador: 'Ana', abertoEm: '2026-11-24T08:02:00-03:00', fechadoEm: '2026-11-24T13:10:00-03:00', vendido: 1012.3, situacao: 'fechado', temDivergencia: true }] },
    })
    fireEvent.change(screen.getByLabelText('Dia dos caixas'), { target: { value: '2026-11-24' } })
    fireEvent.click(await within(await screen.findByRole('grid', { name: 'Caixas do dia' })).findByRole('row', { name: /Ana/ }))
    const painel = await conferencia()
    expect(within(painel).getByRole('button', { name: 'Desfazer divergência' })).toBeDisabled()
    expect(painel).toHaveTextContent('Lançada por Ana em 24/11 às 13:08 · só se desfaz no dia em que foi lançada')
  })

  it('RT-01 · o banco recusa (virou o dia na tela): mostra a recusa do servidor e a divergência continua', async () => {
    await abrir({ desfazerFalha: { codigo: 'fora_do_dia', mensagem: 'A divergência só pode ser desfeita no mesmo dia em que foi lançada' } })
    const j = await abrirDesfazer()
    fireEvent.click(within(j).getByRole('button', { name: 'Desfazer divergência' }))
    expect(await within(j).findByText('A divergência só pode ser desfeita no mesmo dia em que foi lançada')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Desfazer divergência' })).toBeInTheDocument()
  })

  it('RT-01 · resposta perdida: relê o banco e só afirma que desfez porque a divergência saiu', async () => {
    await abrir({ desfazerFalha: 'perder_resposta' })
    const j = await abrirDesfazer()
    fireEvent.click(within(j).getByRole('button', { name: 'Desfazer divergência' }))
    expect(await screen.findByText('Divergência em Dinheiro desfeita')).toBeInTheDocument()
    expect(fonte.chamadas.filter((c) => c === 'resumo:cx-ana').length).toBeGreaterThanOrEqual(2)
  })

  it('RT-01 · Esc fecha a janela sem desfazer', async () => {
    await abrir()
    await abrirDesfazer()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(fonte.desfeitas).toHaveLength(0)
  })
})

describe('RT-01 · H03 atualização e falhas', () => {
  it('RT-01 · tempo real: venda nova no caixa atualiza o Vendido e o total do dia', async () => {
    await abrir()
    fonte.dias['2026-11-24'][0].vendido = 2000
    act(() => fonte.mudar())
    expect(await screen.findByText('2.000,00', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('3.636,30')).toBeInTheDocument()
  })

  it('RT-01 · falha ao ler os caixas mostra o aviso e Tentar de novo', async () => {
    definirSessaoTeste({ permissoes: TODAS })
    fonte = criarFonteMemoriaH03({ falharCaixas: true })
    usarFonteH03(fonte)
    renderComRoteador(<Tela />, { url: '/host/caixas', caminho: '/host/caixas' })
    expect(await screen.findByText('Não foi possível carregar os caixas')).toBeInTheDocument()
    expect(screen.getByText('Sem conexão com o servidor')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('RT-01 · falha ao ler o caixa clicado mostra o aviso', async () => {
    definirSessaoTeste({ permissoes: TODAS })
    fonte = criarFonteMemoriaH03({ falharResumo: true })
    usarFonteH03(fonte)
    renderComRoteador(<Tela />, { url: '/host/caixas', caminho: '/host/caixas' })
    expect(await screen.findByText('Não foi possível carregar o caixa')).toBeInTheDocument()
  })
})
