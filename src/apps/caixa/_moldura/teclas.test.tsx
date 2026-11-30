import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Janela } from '@/ui'
import { ProvedorConfirmar, useConfirmar } from './confirmar'
import { ProvedorRodape, useGuardaDeTeclas, useTeclasDaTela, useTeclasDoRodape, type TeclaDaTela } from './teclas'

function Rodape() {
  const { teclas, acionar } = useTeclasDoRodape()
  return (
    <ul aria-label="Teclas">
      {teclas.map((t) => (
        <li key={t.tecla}>
          <button onClick={() => acionar(t.tecla)} disabled={t.desativada}>
            {t.tecla} {t.rotulo}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Guarda({ esc = () => false }: { esc?: () => boolean }) {
  useGuardaDeTeclas(esc)
  return null
}

const teclar = (key: string, extra: Record<string, unknown> = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...extra })

describe('VE-01 · teclas do caixa', () => {
  it('F1 a F11 nunca chegam ao navegador, com ou sem dono; F12 fica livre', () => {
    render(
      <ProvedorRodape>
        <Guarda />
      </ProvedorRodape>,
    )
    for (let i = 1; i <= 11; i++) expect(teclar(`F${i}`), `F${i}`).toBe(false) // false = preventDefault
    expect(teclar('F12')).toBe(true)
  })

  it('a tecla da tela dispara; desativada ou segurada não dispara (e o navegador também não age)', () => {
    const f3 = vi.fn()
    const f6 = vi.fn()
    function Tela() {
      useTeclasDaTela([
        { tecla: 'F3', rotulo: 'Pagamento', acao: f3 },
        { tecla: 'F6', rotulo: 'Cancelar cupom', acao: f6, desativada: true },
      ])
      return <input aria-label="Buscar produto" autoFocus />
    }
    render(
      <ProvedorRodape>
        <Guarda />
        <Tela />
      </ProvedorRodape>,
    )
    expect(teclar('F3')).toBe(false)
    expect(teclar('F3', { repeat: true })).toBe(false)
    expect(teclar('F6')).toBe(false)
    expect(f3).toHaveBeenCalledTimes(1) // com o foco no campo de busca
    expect(f6).not.toHaveBeenCalled()
  })

  it('rodapé mostra as teclas com rótulo na ordem declarada e acompanha a tela', () => {
    const acaoF7 = vi.fn()
    function Tela() {
      const [vazia, setVazia] = useState(true)
      const teclas: TeclaDaTela[] = [
        { tecla: 'F1', rotulo: 'Cliente', acao: () => {} },
        { tecla: 'F7', rotulo: 'Nova venda', acao: acaoF7, desativada: vazia },
        { tecla: 'F9', acao: () => {} },
      ]
      useTeclasDaTela(teclas)
      return <button onClick={() => setVazia(false)}>lançar</button>
    }
    function Teste() {
      const [tela, setTela] = useState(true)
      return (
        <ProvedorRodape>
          {tela && <Tela />}
          <button onClick={() => setTela(false)}>sair</button>
          <Rodape />
        </ProvedorRodape>
      )
    }
    render(<Teste />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['F1 Cliente', 'F7 Nova venda'])
    expect(screen.getByRole('button', { name: 'F7 Nova venda' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'lançar' }))
    fireEvent.click(screen.getByRole('button', { name: 'F7 Nova venda' }))
    expect(acaoF7).toHaveBeenCalledTimes(1)
    teclar('F7')
    expect(acaoF7).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'sair' }))
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('Esc sem dono chama a volta da moldura; com tecla Esc na tela, a tela ganha', () => {
    const voltar = vi.fn(() => true)
    const escTela = vi.fn()
    function Tela({ comEsc }: { comEsc: boolean }) {
      useTeclasDaTela(comEsc ? [{ tecla: 'Esc', acao: escTela }] : [])
      return null
    }
    const { rerender } = render(
      <ProvedorRodape>
        <Guarda esc={voltar} />
        <Tela comEsc={false} />
      </ProvedorRodape>,
    )
    expect(teclar('Escape')).toBe(false)
    expect(voltar).toHaveBeenCalledTimes(1)

    rerender(
      <ProvedorRodape>
        <Guarda esc={voltar} />
        <Tela comEsc />
      </ProvedorRodape>,
    )
    teclar('Escape')
    expect(escTela).toHaveBeenCalledTimes(1)
    expect(voltar).toHaveBeenCalledTimes(1)
  })
})

describe('VE-01 · Esc fecha a janela e volta à anterior', () => {
  function Tela({ aoF1, voltar }: { aoF1: () => void; voltar: () => boolean }) {
    const [aberta, setAberta] = useState(false)
    useTeclasDaTela([{ tecla: 'F1', rotulo: 'Cliente', acao: aoF1 }])
    return (
      <>
        <Guarda esc={voltar} />
        <input aria-label="Buscar produto" autoFocus />
        <button onClick={() => setAberta(true)}>abrir janela</button>
        <Janela aberta={aberta} titulo="Observação no cupom" aoFechar={() => setAberta(false)}>
          <textarea aria-label="Observação" />
        </Janela>
      </>
    )
  }

  it('com a janela aberta: F1 da tela não dispara, F5 não recarrega, Esc fecha só a janela e o foco volta', () => {
    const f1 = vi.fn()
    const voltar = vi.fn(() => true)
    render(
      <ProvedorRodape>
        <Tela aoF1={f1} voltar={voltar} />
      </ProvedorRodape>,
    )
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    expect(busca).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'abrir janela' }))
    expect(screen.getByRole('dialog', { name: 'Observação no cupom' })).toBeInTheDocument()

    teclar('F1')
    expect(f1).not.toHaveBeenCalled()
    expect(teclar('F5')).toBe(false)

    teclar('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(voltar).not.toHaveBeenCalled() // o Esc foi da janela, não da tela
    expect(busca).toHaveFocus()
    teclar('F1')
    expect(f1).toHaveBeenCalledTimes(1)
  })
})

describe('VE-01 · Sim/Não aceita S/Enter e N/Esc', () => {
  function Tela() {
    const [resposta, setResposta] = useState('nenhuma')
    const confirmar = useConfirmar()
    return (
      <>
        <button
          onClick={async () => setResposta((await confirmar({ pergunta: 'Cancelar o cupom?', perigo: true })) ? 'sim' : 'não')}
        >
          perguntar
        </button>
        <p>resposta: {resposta}</p>
      </>
    )
  }

  async function responderCom(key: string) {
    const voltar = vi.fn(() => true)
    render(
      <ProvedorRodape>
        <ProvedorConfirmar>
          <Guarda esc={voltar} />
          <Tela />
        </ProvedorConfirmar>
      </ProvedorRodape>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'perguntar' }))
    expect(screen.getByRole('dialog', { name: 'Confirmar' })).toHaveTextContent('Cancelar o cupom?')
    expect(screen.getByRole('button', { name: 'Sim' })).toHaveFocus()
    await act(async () => {
      teclar(key)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(voltar).not.toHaveBeenCalled()
    return screen.getByText(/^resposta:/).textContent
  }

  it.each([
    ['s', 'resposta: sim'],
    ['S', 'resposta: sim'],
    ['n', 'resposta: não'],
    ['N', 'resposta: não'],
    ['Escape', 'resposta: não'],
  ])('%s responde %s', async (key, esperado) => {
    expect(await responderCom(key)).toBe(esperado)
  })

  it('Enter confirma: o foco abre no Sim e o Enter fica com o navegador, que clica no botão em foco', async () => {
    render(
      <ProvedorRodape>
        <ProvedorConfirmar>
          <Guarda />
          <Tela />
        </ProvedorConfirmar>
      </ProvedorRodape>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'perguntar' }))
    const sim = screen.getByRole('button', { name: 'Sim' })
    expect(sim).toHaveFocus()
    // o jsdom não faz a ação padrão do Enter num botão; o navegador faz (o e2e do D02 roda no Chromium)
    expect(teclar('Enter')).toBe(true)
    await act(async () => {
      fireEvent.click(document.activeElement as HTMLElement)
    })
    expect(screen.getByText('resposta: sim')).toBeInTheDocument()
  })
})
