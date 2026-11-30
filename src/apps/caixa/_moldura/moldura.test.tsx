import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from './moldura'
import { useTeclasDaTela } from './teclas'

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function TelaComTeclas() {
  useTeclasDaTela([
    { tecla: 'F1', rotulo: 'Cliente', acao: () => {} },
    { tecla: 'F3', rotulo: 'Pagamento', acao: () => {} },
  ])
  return <p>tela</p>
}

function montar(inicio: string, fonte: () => Promise<Date> = () => Promise.resolve(new Date('2026-11-24T20:42:08Z'))) {
  return render(
    <MemoryRouter initialEntries={[inicio]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={fonte} />}>
          <Route index element={<TelaComTeclas />} />
          <Route path="fechamento" element={<p>fechamento</p>} />
          <Route path="nfce" element={<p>nfce</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const esperar = () => act(async () => {})

describe('VE-01 · moldura do caixa', () => {
  it('topo com logo, "Smoke House", "Terminal 01" e só "Usuário: nome"', async () => {
    montar('/caixa')
    await esperar()
    const topo = screen.getByRole('banner')
    expect(within(topo).getByRole('img', { name: 'Smoke House' })).toBeInTheDocument()
    expect(within(topo).getByText('Smoke House')).toBeInTheDocument()
    expect(within(topo).getByText('Terminal 01')).toBeInTheDocument()
    expect(within(topo).getByText('Usuário: Arthur')).toBeInTheDocument()
    // sem avatar, sem "caixa aberto", sem número do caixa
    expect(topo).not.toHaveTextContent(/caixa aberto|Caixa \d/i)
    expect(within(topo).getAllByRole('img')).toHaveLength(1)
  })

  it('navegação DAV / NFC-e / HOST no topo, com o aplicativo atual marcado', async () => {
    montar('/caixa')
    await esperar()
    const nav = screen.getByRole('navigation', { name: 'Aplicativos' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Frente de caixa', '/caixa'],
      ['Cupom fiscal', '/caixa/nfce'],
      ['Retaguarda', '/host'],
    ])
    expect(within(nav).getByRole('link', { name: 'Frente de caixa' })).toHaveAttribute('aria-current', 'page')
  })

  it('abas da frente de caixa; no NFC-e a cor e as abas mudam', async () => {
    const { container, unmount } = montar('/caixa/fechamento')
    await esperar()
    const abas = screen.getByRole('navigation', { name: 'Abas do caixa' })
    expect(within(abas).getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Venda',
      'DAVs emitidos',
      'Fechamento de caixa',
    ])
    expect(within(abas).getByRole('link', { name: 'Fechamento de caixa' })).toHaveAttribute('aria-current', 'page')
    expect(container.querySelector('.caixa-raiz')).toHaveAttribute('data-modo', 'dav')
    unmount()

    const nfce = montar('/caixa/nfce')
    await esperar()
    expect(within(screen.getByRole('navigation', { name: 'Abas do caixa' })).getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Venda',
      'Notas emitidas',
    ])
    expect(nfce.container.querySelector('.caixa-raiz')).toHaveAttribute('data-modo', 'nfce')
    expect(screen.getByRole('link', { name: 'Cupom fiscal' })).toHaveAttribute('aria-current', 'page')
  })

  it('rodapé só com as teclas da tela e a situação do servidor', async () => {
    montar('/caixa')
    await esperar()
    const rodape = screen.getByRole('contentinfo')
    expect(within(rodape).getAllByRole('button').map((b) => b.textContent)).toEqual(['F1Cliente', 'F3Pagamento'])
    expect(within(rodape).getByRole('status')).toHaveTextContent('Servidor conectado')
  })

  it('servidor fora do ar aparece no rodapé', async () => {
    montar('/caixa', () => Promise.reject(new Error('sem rede')))
    await esperar()
    expect(within(screen.getByRole('contentinfo')).getByRole('status')).toHaveTextContent('Sem conexão com o servidor')
  })

  it('Esc sem janela fora da Venda volta para a Venda; na Venda não faz nada', async () => {
    montar('/caixa/fechamento')
    await esperar()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
  })
})
