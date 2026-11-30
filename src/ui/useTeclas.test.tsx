import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Janela } from './Janela'
import { normalizarTecla, useTeclas, type MapaTeclas, type OpcoesTeclas } from './useTeclas'

function Atalhos({ mapa, opcoes }: { mapa: MapaTeclas; opcoes?: OpcoesTeclas }) {
  useTeclas(mapa, opcoes)
  return null
}

describe('normalizarTecla', () => {
  it('aceita os nomes de vários jeitos', () => {
    expect(normalizarTecla('esc')).toBe('Esc')
    expect(normalizarTecla('Escape')).toBe('Esc')
    expect(normalizarTecla('f3')).toBe('F3')
    expect(normalizarTecla('s')).toBe('S')
    expect(normalizarTecla('ctrl+k')).toBe('Ctrl+K')
    expect(normalizarTecla('shift+F3')).toBe('Shift+F3')
    expect(normalizarTecla('up')).toBe('ArrowUp')
  })
})

describe('useTeclas', () => {
  it('dispara F1–F12 e Esc e impede a ação do navegador', () => {
    const f3 = vi.fn()
    const esc = vi.fn()
    render(<Atalhos mapa={{ F3: f3, Esc: esc }} />)
    const evento = new KeyboardEvent('keydown', { key: 'F3', bubbles: true, cancelable: true })
    window.dispatchEvent(evento)
    expect(f3).toHaveBeenCalledTimes(1)
    expect(evento.defaultPrevented).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(esc).toHaveBeenCalledTimes(1)
  })

  it('no campo de texto só F e Esc disparam; letras ficam com o campo', () => {
    const f3 = vi.fn()
    const s = vi.fn()
    render(
      <>
        <Atalhos mapa={{ F3: f3, S: s }} />
        <input aria-label="busca" />
      </>,
    )
    const campo = screen.getByLabelText('busca')
    fireEvent.keyDown(campo, { key: 's' })
    expect(s).not.toHaveBeenCalled()
    fireEvent.keyDown(campo, { key: 'F3' })
    expect(f3).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document.body, { key: 's' })
    expect(s).toHaveBeenCalledTimes(1)
  })

  it('tambemEmCampo libera setas dentro do campo', () => {
    const baixo = vi.fn()
    render(
      <>
        <Atalhos mapa={{ ArrowDown: baixo }} opcoes={{ tambemEmCampo: true }} />
        <input aria-label="busca" />
      </>,
    )
    fireEvent.keyDown(screen.getByLabelText('busca'), { key: 'ArrowDown' })
    expect(baixo).toHaveBeenCalledTimes(1)
  })

  it('ativo: false desliga sem desmontar', () => {
    const f7 = vi.fn()
    const { rerender } = render(<Atalhos mapa={{ F7: f7 }} opcoes={{ ativo: false }} />)
    fireEvent.keyDown(window, { key: 'F7' })
    expect(f7).not.toHaveBeenCalled()
    rerender(<Atalhos mapa={{ F7: f7 }} opcoes={{ ativo: true }} />)
    fireEvent.keyDown(window, { key: 'F7' })
    expect(f7).toHaveBeenCalledTimes(1)
  })

  it('Enter em cima de um botão fica com o botão', () => {
    const enter = vi.fn()
    render(
      <>
        <Atalhos mapa={{ Enter: enter }} />
        <button type="button">Ok</button>
      </>,
    )
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
    expect(enter).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(enter).toHaveBeenCalledTimes(1)
  })

  it('quem devolve false passa a tecla adiante; quem chamou preventDefault antes ganha', () => {
    const primeiro = vi.fn()
    const segundo = vi.fn(() => false as const)
    render(
      <>
        <Atalhos mapa={{ F8: primeiro }} />
        <Atalhos mapa={{ F8: segundo }} />
        <input aria-label="proprio" onKeyDown={(e) => e.key === 'F9' && e.preventDefault()} />
      </>,
    )
    fireEvent.keyDown(window, { key: 'F8' })
    expect(segundo).toHaveBeenCalledTimes(1)
    expect(primeiro).toHaveBeenCalledTimes(1)

    const f9 = vi.fn()
    render(<Atalhos mapa={{ F9: f9 }} />)
    fireEvent.keyDown(screen.getByLabelText('proprio'), { key: 'F9' })
    expect(f9).not.toHaveBeenCalled()
  })

  it('com uma janela aberta só os atalhos da janela respondem', () => {
    const escTela = vi.fn()
    const f3Tela = vi.fn()
    function Tela() {
      const [aberta, setAberta] = useState(true)
      useTeclas({ Esc: escTela, F3: f3Tela })
      return (
        <Janela aberta={aberta} titulo="Formas de pagamento" aoFechar={() => setAberta(false)}>
          <p>conteúdo</p>
        </Janela>
      )
    }
    render(<Tela />)
    fireEvent.keyDown(window, { key: 'F3' })
    expect(f3Tela).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(escTela).not.toHaveBeenCalled()
    // fechada a janela, a tela volta a responder
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(escTela).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'F3' })
    expect(f3Tela).toHaveBeenCalledTimes(1)
  })
})
