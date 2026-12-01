import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import rota from './rota'
import CaixaLivre from './Tela'

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

// Servidor em 24/11/2026 17:42:08 (Recife). O computador, de propósito, está em outra data e hora.
const HORA_DO_SERVIDOR = new Date('2026-11-24T20:42:08.000Z')
const RELOGIO_DO_COMPUTADOR = new Date('2026-01-01T09:15:00.000Z')

// O servidor anda junto com o tempo do teste, mas com outra data e hora.
const servidor = () =>
  Promise.resolve(new Date(HORA_DO_SERVIDOR.getTime() + (Date.now() - RELOGIO_DO_COMPUTADOR.getTime())))

function montar(fonte: () => Promise<Date> = servidor) {
  return render(
    <MemoryRouter initialEntries={['/caixa']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={fonte} monotonico={() => Date.now()} />}>
          <Route index element={<CaixaLivre />} />
          <Route path="fechamento" element={<p>Fechamento de caixa (D22)</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const andar = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('D02 · Caixa livre', () => {
  beforeEach(() => {
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    vi.useFakeTimers({ now: RELOGIO_DO_COMPUTADOR, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })
  afterEach(() => {
    reiniciarSessaoTeste()
    vi.useRealTimers()
  })

  it('rota: índice do caixa, código D02, permissão de vender', () => {
    expect(rota).toMatchObject({ codigo: 'D02', app: 'caixa', caminho: '', titulo: 'Caixa livre', permissao: 'caixa.vender' })
  })

  it('VE-01 · "CAIXA LIVRE", "Operador nome · data" e relógio com segundos na hora do servidor', async () => {
    montar()
    await andar(0)
    expect(screen.getByRole('heading', { level: 1, name: 'CAIXA LIVRE' })).toBeInTheDocument()
    expect(screen.getByText('Operador Arthur · terça, 24 de novembro de 2026')).toBeInTheDocument()
    expect(screen.getByText('17:42:08')).toBeInTheDocument()
    // nada da hora do computador (01/01, 06:15 em Recife)
    expect(screen.queryByText(/06:15/)).not.toBeInTheDocument()
    expect(screen.queryByText(/janeiro/)).not.toBeInTheDocument()

    await andar(1010) // o tique cai logo depois da virada do segundo
    expect(screen.getByText('17:42:09')).toBeInTheDocument()
    await andar(60_000)
    expect(screen.getByText('17:43:09')).toBeInTheDocument()
  })

  it('VE-01 · sem resposta do servidor não inventa hora: mostra traços e "Sem conexão"', async () => {
    montar(() => Promise.reject(new Error('sem rede')))
    await andar(0)
    expect(screen.getByText('--:--:--')).toBeInTheDocument()
    expect(screen.getByText('Operador Arthur')).toBeInTheDocument()
    expect(within(screen.getByRole('contentinfo')).getByRole('status')).toHaveTextContent('Sem conexão com o servidor')
  })

  it('sem a frase "bipe um produto" e sem o número do caixa; busca sem texto de exemplo e com o foco', async () => {
    montar()
    await andar(0)
    const main = screen.getByRole('main')
    expect(main).not.toHaveTextContent(/bipe|comece a digitar|caixa \d/i)
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    expect(busca).not.toHaveAttribute('placeholder')
    expect(busca).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Menu principal' })).toBeInTheDocument()
  })

  it('VE-07 · rodapé com F1, F3, F6, F7, F8, F10 e F11, nessa ordem', async () => {
    montar()
    await andar(0)
    const teclas = within(screen.getByRole('list', { name: 'Teclas' }))
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(teclas).toEqual([
      'F1Cliente',
      'F3Pagamento',
      'F6Cancelar cupom',
      'F7Nova venda',
      'F8Trocar venda',
      'F10Alterar valor',
      'F11Menu',
    ])
  })

  it('F2, F4 e F5 não fazem nada (nem recarregam a página)', async () => {
    montar()
    await andar(0)
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    for (const key of ['F2', 'F4', 'F5']) {
      const passou = fireEvent.keyDown(busca, { key })
      expect(passou, key).toBe(false) // preventDefault: o navegador não age
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
    expect(busca).toHaveFocus()
  })

  it('VE-01 · Dicas abre a janela; Esc fecha e volta para a busca', async () => {
    montar()
    await andar(0)
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    const botaoDicas = screen.getAllByRole('button', { name: 'Dicas' })[0]
    botaoDicas.focus() // como chegaria pelo Tab
    fireEvent.click(botaoDicas)
    // a janela do D24 chega por import sob demanda (lazy): espera ela aparecer
    const dicas = await vi.waitFor(() => screen.getByRole('dialog', { name: 'Dicas' }))
    expect(dicas).toHaveTextContent('Identificar cliente')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(busca).toHaveFocus()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
  })

  it('VE-01 · Fechar caixa leva à aba Fechamento', async () => {
    montar()
    await andar(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/fechamento')
    expect(screen.getByText('Fechamento de caixa (D22)')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Fechamento de caixa' })).toHaveAttribute('aria-selected', 'true')
  })
})
