// N08 no D16 (DAVs emitidos): "Importar no NFC-e" do menu ⋯ abre a janela da N08 com o DAV escolhido, que importa E emite (e abre a N07 se a SEFAZ
// não autorizar). Sem a N08 o D16 importa sem emitir; isto é o encaixe por glob (movimentos/D16/Tela.tsx). A janela da N08 tem testes próprios.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import type { DavEmitido } from '@/apps/caixa/movimentos/D16/banco'
import { AGORA, detalheExemplo, LISTA } from '@/apps/caixa/movimentos/D16/exemplo'
import DavsEmitidos from '@/apps/caixa/movimentos/D16/Tela'

const m = vi.hoisted(() => ({ listarDavs: vi.fn(), lerDetalhe: vi.fn(), importarNoNfce: vi.fn() }))
vi.mock('@/apps/caixa/movimentos/D16/banco', async (original) => ({
  ...(await original<typeof import('@/apps/caixa/movimentos/D16/banco')>()),
  listarDavs: m.listarDavs,
  lerDetalhe: m.lerDetalhe,
  importarNoNfce: m.importarNoNfce,
}))
// A janela da N08 só mostra com que DAV abriu e como fechou.
vi.mock('./index', async () => {
  const { createElement } = await import('react')
  type Props = { aberta: boolean; vendaId?: string | null; aoFechar: () => void; aoConcluir?: () => void }
  return {
    JanelaImportarDav: ({ aberta, vendaId, aoFechar, aoConcluir }: Props) =>
      aberta
        ? createElement(
            'div',
            { role: 'dialog', 'aria-label': 'Importar DAV no NFC-e', 'data-venda': vendaId ?? '' },
            createElement('button', { type: 'button', onClick: () => aoConcluir?.() }, 'Importado'),
            createElement('button', { type: 'button', onClick: aoFechar }, 'Fechar'),
          )
        : null,
  }
})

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

function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/davs']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="davs" element={<DavsEmitidos />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'venda.importar_nfce'] })
  m.listarDavs.mockReset().mockResolvedValue(davs)
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
  m.importarNoNfce.mockReset().mockResolvedValue('nfce-1')
})
afterEach(() => reiniciarSessaoTeste())

describe('N08 · encaixe no D16 (DAVs emitidos)', () => {
  it('P1/P12 · Importar no NFC-e abre a N08 com o DAV escolhido, sem Sim/Não e sem importar antes de emitir', async () => {
    montar()
    await screen.findByText('001485')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001485' }))
    const menu = await screen.findByRole('menu', { name: 'Ações do DAV 001485' })
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Importar no NFC-e' }))
    const janela = await screen.findByRole('dialog', { name: 'Importar DAV no NFC-e' })
    expect(janela).toHaveAttribute('data-venda', 'v-1485')
    expect(screen.queryByText('Importar o DAV 001485 no NFC-e?')).not.toBeInTheDocument()
    expect(m.importarNoNfce).not.toHaveBeenCalled() // quem importa (e emite) é a N08
  })

  it('DAV importado pela N08: o D16 relê a lista e o detalhe; fechar a janela volta aos DAVs', async () => {
    montar()
    await screen.findByText('001485')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001485' }))
    fireEvent.click(within(await screen.findByRole('menu', { name: 'Ações do DAV 001485' })).getByRole('menuitem', { name: 'Importar no NFC-e' }))
    const janela = await screen.findByRole('dialog', { name: 'Importar DAV no NFC-e' })
    const leituras = m.listarDavs.mock.calls.length
    fireEvent.click(within(janela).getByRole('button', { name: 'Importado' }))
    await waitFor(() => expect(m.listarDavs.mock.calls.length).toBeGreaterThan(leituras))
    fireEvent.click(within(janela).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Importar DAV no NFC-e' })).not.toBeInTheDocument())
  })
})
