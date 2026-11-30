import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { BarraSuperior } from './BarraSuperior'
import { CampoCombo } from './CampoCombo'
import { Janela } from './Janela'

interface Pessoa {
  login: string
  nome: string
}
const PESSOAS: Pessoa[] = [
  { login: 'lucas', nome: 'Lucas' },
  { login: 'ana', nome: 'Ana Júlia' },
  { login: 'carla', nome: 'Carla' },
]

function Combo({ aoEscolher }: { aoEscolher?: (p: Pessoa) => void }) {
  const [texto, setTexto] = useState('')
  const [escolhida, setEscolhida] = useState<Pessoa | null>(null)
  return (
    <>
      <CampoCombo<Pessoa>
        rotulo="Usuário"
        texto={texto}
        opcoes={PESSOAS}
        chaveDe={(p) => p.login}
        rotuloDe={(p) => p.nome}
        detalheDe={(p) => p.login}
        aoMudar={(t, p) => {
          setTexto(t)
          setEscolhida(p)
        }}
        aoEscolher={aoEscolher}
        rotuloBotao="Escolher usuário"
      />
      <output data-testid="escolhida">{escolhida?.login ?? ''}</output>
    </>
  )
}

describe('CampoCombo', () => {
  it('seta abre a lista, setas andam e Enter escolhe', () => {
    const aoEscolher = vi.fn()
    render(<Combo aoEscolher={aoEscolher} />)
    const campo = screen.getByRole('combobox', { name: 'Usuário' })
    fireEvent.keyDown(campo, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')).toHaveLength(3)
    fireEvent.keyDown(campo, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: /Ana Júlia/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(campo).toHaveValue('Ana Júlia')
    expect(screen.getByTestId('escolhida')).toHaveTextContent('ana')
    expect(aoEscolher).toHaveBeenCalledWith(PESSOAS[1])
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('digitar filtra sem acento e devolve a opção nula', () => {
    render(<Combo />)
    const campo = screen.getByRole('combobox', { name: 'Usuário' })
    fireEvent.change(campo, { target: { value: 'julia' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Ana Júliaana'])
    expect(screen.getByTestId('escolhida')).toHaveTextContent('')
  })

  it('Esc fecha só a lista, não a janela de trás', () => {
    const aoFechar = vi.fn()
    function NaJanela() {
      const [texto, setTexto] = useState('')
      return (
        <Janela aberta titulo="Trocar operador" aoFechar={aoFechar}>
          <CampoCombo rotulo="Usuário" texto={texto} opcoes={PESSOAS} chaveDe={(p) => p.login} rotuloDe={(p) => p.nome} aoMudar={(t) => setTexto(t)} />
        </Janela>
      )
    }
    render(<NaJanela />)
    const campo = screen.getByRole('combobox', { name: 'Usuário' })
    fireEvent.keyDown(campo, { key: 'ArrowDown' })
    fireEvent.keyDown(campo, { key: 'Escape' })
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    fireEvent.keyDown(campo, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
  })
})

describe('BarraSuperior', () => {
  it('sem a prop apps mostra os três aplicativos; com ela, só os liberados', () => {
    const { rerender } = render(<BarraSuperior app="host" usuario="Lucas" />)
    const nav = () => screen.getByRole('navigation', { name: 'Aplicativos' })
    expect(nav().querySelectorAll('button')).toHaveLength(3)
    rerender(<BarraSuperior app="host" usuario="Lucas" apps={['host', 'dav']} />)
    const nomes = Array.from(nav().querySelectorAll('button')).map((b) => b.textContent)
    expect(nomes).toEqual(['Frente de caixa', 'Retaguarda'])
    rerender(<BarraSuperior app="host" usuario="Lucas" apps={[]} />)
    expect(screen.queryByRole('navigation', { name: 'Aplicativos' })).not.toBeInTheDocument()
  })
})
