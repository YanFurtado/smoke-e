import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Botao } from './Botao'
import { Campo } from './Campo'
import { FolhaDeBaixo } from './FolhaDeBaixo'
import { Janela } from './Janela'

describe('Janela', () => {
  it('Esc fecha e mostra a tecla Esc no botão Fechar', () => {
    const aoFechar = vi.fn()
    render(
      <Janela aberta titulo="Sangria" aoFechar={aoFechar}>
        <p>conteúdo</p>
      </Janela>,
    )
    const janela = screen.getByRole('dialog', { name: 'Sangria' })
    expect(janela).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveTextContent('Esc')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
  })

  it('Esc funciona com o foco num campo da janela', () => {
    const aoFechar = vi.fn()
    render(
      <Janela aberta titulo="Sangria" aoFechar={aoFechar}>
        <Campo rotulo="Valor" />
      </Janela>,
    )
    const campo = screen.getByLabelText('Valor')
    expect(campo).toHaveFocus()
    fireEvent.keyDown(campo, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
  })

  it('o botão Fechar fecha', () => {
    const aoFechar = vi.fn()
    render(
      <Janela aberta titulo="Sangria" aoFechar={aoFechar}>
        <p>conteúdo</p>
      </Janela>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(aoFechar).toHaveBeenCalledTimes(1)
  })

  it('leva o foco para dentro e devolve ao fechar (volta para onde estava)', () => {
    function Tela() {
      const [aberta, setAberta] = useState(false)
      return (
        <>
          <Botao onClick={() => setAberta(true)}>Abrir</Botao>
          <Janela aberta={aberta} titulo="Suprimento" aoFechar={() => setAberta(false)} rodape={<Botao variante="principal">Confirmar</Botao>}>
            <Campo rotulo="Valor" />
          </Janela>
        </>
      )
    }
    render(<Tela />)
    const abrir = screen.getByRole('button', { name: 'Abrir' })
    abrir.focus()
    fireEvent.click(abrir)
    expect(screen.getByLabelText('Valor')).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(abrir).toHaveFocus()
  })

  it('com duas janelas, Esc fecha só a de cima', () => {
    const fecharBaixo = vi.fn()
    const fecharCima = vi.fn()
    render(
      <>
        <Janela aberta titulo="Formas de pagamento" aoFechar={fecharBaixo}>
          <p>pagamento</p>
        </Janela>
        <Janela aberta titulo="Senha do supervisor" aoFechar={fecharCima}>
          <p>senha</p>
        </Janela>
      </>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(fecharCima).toHaveBeenCalledTimes(1)
    expect(fecharBaixo).not.toHaveBeenCalled()
  })

  it('fechada, não renderiza nada', () => {
    render(
      <Janela aberta={false} titulo="Sangria" aoFechar={() => {}}>
        <p>conteúdo</p>
      </Janela>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('FolhaDeBaixo', () => {
  it('Esc e o toque fora fecham', () => {
    const aoFechar = vi.fn()
    render(
      <FolhaDeBaixo aberta titulo="Menu" aoFechar={aoFechar}>
        <p>itens</p>
      </FolhaDeBaixo>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
    const veu = screen.getByRole('dialog').parentElement!
    fireEvent.mouseDown(veu)
    expect(aoFechar).toHaveBeenCalledTimes(2)
  })
})
