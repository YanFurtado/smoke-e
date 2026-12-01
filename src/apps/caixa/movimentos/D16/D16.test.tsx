import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { comoTexto, montarCupomDav } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import type { DavEmitido } from './banco'
import { AGORA, detalheExemplo, LISTA } from './exemplo'
import { acoesDoDav, cupomDoDetalhe, passaNoFiltro, situacaoDoDav } from './regras'
import rota from './rota'
import DavsEmitidos, { abreviarPagamento } from './Tela'

const m = vi.hoisted(() => ({ listarDavs: vi.fn(), lerDetalhe: vi.fn(), imprimir: vi.fn() }))
vi.mock('./banco', () => ({ listarDavs: m.listarDavs, lerDetalhe: m.lerDetalhe }))
vi.mock('@/lib/dispositivos', async (original) => ({ ...(await original<typeof import('@/lib/dispositivos')>()), imprimir: m.imprimir }))

const davs: DavEmitido[] = LISTA.map((l) => ({
  id: l.id,
  numero: l.numero,
  finalizadaEm: l.finalizada_em,
  cliente: l.cliente,
  pagamento: l.pagamento,
  vendedor: l.vendedor,
  desconto: l.desconto,
  total: l.total,
  situacao: l.situacao,
  devolvido: l.devolvido,
  terminal: l.terminal,
}))

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/davs']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="davs" element={<DavsEmitidos />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const detalhe = () => screen.getByRole('region', { name: 'Detalhe da venda' })

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas'] })
  m.listarDavs.mockReset().mockResolvedValue(davs)
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
  m.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
})
afterEach(() => reiniciarSessaoTeste())

describe('D16 · DAVs emitidos', () => {
  it('rota: /caixa/davs (aba da moldura), código D16, permissão venda.ver_emitidas', () => {
    expect(rota).toMatchObject({ codigo: 'D16', app: 'caixa', caminho: 'davs', titulo: 'DAVs emitidos', permissao: 'venda.ver_emitidas' })
  })

  it('CX-04 · período começa hoje: a primeira leitura vai sem data (o banco usa o dia do servidor) e mostra a data de hoje', async () => {
    montar()
    await waitFor(() => expect(m.listarDavs).toHaveBeenCalled())
    expect(m.listarDavs.mock.calls[0][0]).toEqual({ lojaId: 'loja-pnz', de: undefined, ate: undefined, busca: '' })
    expect(await screen.findByRole('button', { name: 'Período 24/11/2026 a 24/11/2026' })).toBeInTheDocument()
  })

  it('CX-04 · filtros com contagem: Todos 12, Finalizados 10, Cancelados 1, Importados 1, Devolvidos 1', async () => {
    montar()
    expect(await screen.findByRole('radio', { name: /Todos.*12/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Finalizados.*10/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Cancelados.*1/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Devolvidos/ }))
    const grade = screen.getByRole('grid', { name: 'DAVs emitidos' })
    expect(within(grade).getByText('001479')).toBeInTheDocument()
    expect(within(grade).queryByText('001486')).not.toBeInTheDocument()
  })

  it('CX-04 · busca por número, cliente ou produto vai ao banco', async () => {
    montar()
    await screen.findByRole('radio', { name: /Todos.*12/ })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar DAV' }), { target: { value: 'larissa' } })
    await waitFor(() => expect(m.listarDavs).toHaveBeenLastCalledWith(expect.objectContaining({ busca: 'larissa' })), { timeout: 2000 })
  })

  it('CX-04 · período escolhido vai ao banco como AAAA-MM-DD', async () => {
    montar()
    fireEvent.click(await screen.findByRole('button', { name: /Período/ }))
    const j = await screen.findByRole('dialog', { name: 'Período' })
    fireEvent.change(within(j).getByLabelText('De'), { target: { value: '2026-11-20' } })
    fireEvent.click(within(j).getByRole('button', { name: /Aplicar/ }))
    await waitFor(() => expect(m.listarDavs).toHaveBeenLastCalledWith(expect.objectContaining({ de: '2026-11-20', ate: '2026-11-24' })))
  })

  it('CX-04 · o primeiro DAV vem escolhido; o detalhe mostra itens, totais e a devolução', async () => {
    montar()
    await waitFor(() => expect(within(detalhe()).getByText('DAV 001486')).toBeInTheDocument())
    fireEvent.click(screen.getByText('Larissa Menezes'))
    await waitFor(() => expect(within(detalhe()).getByText('DAV 001479')).toBeInTheDocument())
    expect(within(detalhe()).getByText('15:40 · Terminal 01 · Arthur')).toBeInTheDocument()
    expect(within(detalhe()).getByText('Carvão de coco Zomo 1 kg')).toBeInTheDocument()
    expect(within(detalhe()).getByText('Devolução às 16:10')).toBeInTheDocument()
  })

  it('CX-04 · menu ⋯: reimpressão manda o cupom com o terminal e a hora da venda', async () => {
    montar()
    await screen.findByText('001479')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001479' }))
    const menu = await screen.findByRole('menu', { name: 'Ações do DAV 001479' })
    expect(within(menu).getByRole('menuitem', { name: 'Reimpressão do cupom' })).toHaveFocus()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reimpressão do cupom' }))
    expect(await screen.findByText('DAV 001479 enviado para a impressora')).toBeInTheDocument()
    const texto = comoTexto(m.imprimir.mock.calls[0][0])
    expect(texto).toMatch(/DAV 001479\s+24\/11\/2026 15:40/)
    expect(texto).toContain('Terminal 01')
  })

  it('CX-04 · reimpressão com falha na impressora mostra o erro', async () => {
    m.imprimir.mockRejectedValue(new Error('Impressora desligada'))
    montar()
    await screen.findByText('001479')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001479' }))
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Reimpressão do cupom' }))
    expect(await screen.findByText('Impressora desligada')).toBeInTheDocument()
  })

  it('CX-04 · clique direito na linha abre o menu dela; Esc fecha só o menu', async () => {
    montar()
    await screen.findByText('Pedro Brandão')
    fireEvent.contextMenu(screen.getByText('Pedro Brandão'))
    expect(await screen.findByRole('menu', { name: 'Ações do DAV 001485' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/davs')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
  })

  it('erro da lista aparece', async () => {
    m.listarDavs.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    montar()
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })
})

describe('D16 · regras de exibição', () => {
  it('situação: cancelado, devolvido, importado, finalizado', () => {
    expect(situacaoDoDav({ situacao: 'cancelada', devolvido: false }).texto).toBe('Cancelado')
    expect(situacaoDoDav({ situacao: 'finalizada', devolvido: true }).texto).toBe('Devolvido')
    expect(situacaoDoDav({ situacao: 'importada', devolvido: false }).texto).toBe('Importado')
    expect(situacaoDoDav({ situacao: 'finalizada', devolvido: false }).texto).toBe('Finalizado')
  })

  it('filtros iguais aos do banco', () => {
    expect(passaNoFiltro({ situacao: 'finalizada', devolvido: true }, 'finalizados')).toBe(true)
    expect(passaNoFiltro({ situacao: 'finalizada', devolvido: true }, 'devolvidos')).toBe(true)
    expect(passaNoFiltro({ situacao: 'importada', devolvido: false }, 'finalizados')).toBe(false)
  })

  it('menu: cancelar, troca e devolução só quando a tela da Onda 2 existir e a venda permitir', () => {
    const sem = acoesDoDav({ situacao: 'finalizada', devolvido: false }, { cancelar: false, troca: false, devolucao: false })
    expect(sem.filter((a) => !a.desativado).map((a) => a.acao)).toEqual(['reimpressao', 'whatsapp', 'ticket', 'importar', 'alterar_pagamento'])
    const com = acoesDoDav({ situacao: 'finalizada', devolvido: false }, { cancelar: true, troca: true, devolucao: true })
    expect(com.filter((a) => !a.desativado).map((a) => a.acao)).toEqual(['reimpressao', 'whatsapp', 'ticket', 'importar', 'alterar_pagamento', 'cancelar', 'troca', 'devolucao'])
    const devolvido = acoesDoDav({ situacao: 'finalizada', devolvido: true }, { cancelar: true, troca: true, devolucao: true })
    expect(devolvido.find((a) => a.acao === 'cancelar')?.desativado).toBe(true) // venda com devolução não cancela
    const cancelado = acoesDoDav({ situacao: 'cancelada', devolvido: false }, { cancelar: true, troca: true, devolucao: true })
    expect(cancelado.filter((a) => !a.desativado)).toEqual([]) // cancelado: nada sai como cupom válido
  })

  it('pagamento com várias formas cabe na coluna', () => {
    expect(abreviarPagamento('Pix + Dinheiro + Débito')).toBe('Pix + 2')
    expect(abreviarPagamento('PRAZO')).toBe('PRAZO')
  })

  it('cupom da reimpressão: itens renumerados, cancelados à parte, pagamentos ativos', () => {
    const v = detalheExemplo()
    v.itens[1] = { ...v.itens[1], cancelado: true }
    const c = cupomDoDetalhe(v)
    expect(c.itens.map((i) => i.numero)).toEqual([1, 2])
    expect(c.cancelados).toHaveLength(1)
    expect(comoTexto(montarCupomDav(c))).toContain('PARABÉNS POR SUA COMPRA!')
  })
})
