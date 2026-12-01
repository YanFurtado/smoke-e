import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from './moldura'
import { useTeclasDaTela } from './teclas'

beforeEach(() => definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.vender'] }))
afterEach(() => reiniciarSessaoTeste())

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
    const logos = topo.querySelectorAll('img')
    expect(logos).toHaveLength(1) // só o logo: sem avatar
    expect(logos[0].getAttribute('src')).toMatch(/logo-verde/)
    expect(within(topo).getByText('Smoke House')).toBeInTheDocument()
    expect(within(topo).getByText('Terminal 01')).toBeInTheDocument()
    expect(within(topo).getByText('Usuário: Arthur')).toBeInTheDocument()
    // sem "caixa aberto" e sem número do caixa
    expect(topo).not.toHaveTextContent(/caixa aberto|Caixa \d/i)
  })

  it('terminal e usuário vêm da sessão; sem sessão não aparece "Usuário:" vazio', async () => {
    definirSessaoTeste({ nome: 'Ana', terminal: { ...TERMINAL_01, id: 't2', numero: 2, nome: 'Terminal 02', serieNfce: 2 } })
    const { unmount } = montar('/caixa')
    await esperar()
    expect(within(screen.getByRole('banner')).getByText('Terminal 02')).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Usuário: Ana')).toBeInTheDocument()
    unmount()

    // sessão ainda carregando (sem login o portão leva ao H01: ver portao.test.tsx)
    definirSessaoTeste({ situacao: 'carregando' })
    montar('/caixa')
    await esperar()
    const topo = screen.getByRole('banner')
    expect(topo).not.toHaveTextContent('Usuário:')
    expect(within(topo).getByText('Sem terminal')).toBeInTheDocument()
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
    const abas = screen.getByRole('tablist', { name: 'Abas do caixa' })
    expect(within(abas).getAllByRole('tab').map((l) => l.textContent)).toEqual([
      'Venda',
      'DAVs emitidos',
      'Fechamento de caixa',
    ])
    expect(within(abas).getByRole('tab', { name: 'Fechamento de caixa' })).toHaveAttribute('aria-selected', 'true')
    expect(container.querySelector('[data-app]')).toHaveAttribute('data-app', 'dav')

    fireEvent.click(within(abas).getByRole('tab', { name: 'Venda' }))
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
    unmount()

    const nfce = montar('/caixa/nfce')
    await esperar()
    expect(within(screen.getByRole('tablist', { name: 'Abas do caixa' })).getAllByRole('tab').map((l) => l.textContent)).toEqual([
      'Venda',
      'Notas emitidas',
    ])
    expect(nfce.container.querySelector('[data-app]')).toHaveAttribute('data-app', 'nfce')
    expect(screen.getByRole('link', { name: 'Cupom fiscal' })).toHaveAttribute('aria-current', 'page')
  })

  it('trocar de aplicativo pelo topo navega sem recarregar', async () => {
    montar('/caixa')
    await esperar()
    fireEvent.click(screen.getByRole('link', { name: 'Cupom fiscal' }))
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/nfce')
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
