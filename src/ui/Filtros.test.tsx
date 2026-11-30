import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Abas } from './Abas'
import { Filtros } from './Filtros'

const OPCOES = [
  { id: 'todos', rotulo: 'Todos', contagem: 1284 },
  { id: 'finalizados', rotulo: 'Finalizados', contagem: 41 },
  { id: 'cancelados', rotulo: 'Cancelados', contagem: 3 },
]

function ComFiltros() {
  const [ativo, setAtivo] = useState('todos')
  return <Filtros rotulo="Filtrar DAVs" opcoes={OPCOES} ativo={ativo} aoMudar={setAtivo} />
}

describe('Filtros', () => {
  it('mostra a contagem formatada e troca com setas', () => {
    render(<ComFiltros />)
    expect(screen.getByRole('radio', { name: /Todos/ })).toHaveTextContent('1.284')
    const todos = screen.getByRole('radio', { name: /Todos/ })
    fireEvent.keyDown(todos, { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: /Finalizados/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: /Finalizados/ })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('radio', { name: /Finalizados/ }), { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('radio', { name: /Todos/ }), { key: 'ArrowLeft' })
    expect(screen.getByRole('radio', { name: /Cancelados/ })).toHaveAttribute('aria-checked', 'true')
  })
})

describe('Abas', () => {
  it('setas trocam a aba e só a ativa entra no Tab', () => {
    function ComAbas() {
      const [ativa, setAtiva] = useState('frente')
      return (
        <Abas
          rotulo="Estoque"
          itens={[
            { id: 'frente', rotulo: 'Frente de loja' },
            { id: 'fundo', rotulo: 'Fundo de loja' },
          ]}
          ativa={ativa}
          aoMudar={setAtiva}
        />
      )
    }
    render(<ComAbas />)
    const frente = screen.getByRole('tab', { name: 'Frente de loja' })
    expect(frente).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Fundo de loja' })).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(frente, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Fundo de loja' })).toHaveAttribute('aria-selected', 'true')
  })
})
