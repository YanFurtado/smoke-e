import { lazy } from 'react'
import { describe, expect, test } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { useNavigate, useParams } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { renderComRoteador, renderTela } from './render'

describe('helper de render com roteador', () => {
  test('QA-01 · renderComRoteador entrega os parâmetros do caminho', () => {
    function Ficha() {
      const { id } = useParams()
      return <h1>Cliente {id}</h1>
    }
    renderComRoteador(<Ficha />, { url: '/host/clientes/42', caminho: '/host/clientes/:id' })
    expect(screen.getByRole('heading', { name: 'Cliente 42' })).toBeInTheDocument()
  })

  test('QA-01 · renderComRoteador mostra para onde o componente navegou', () => {
    function Botao() {
      const navegar = useNavigate()
      return <button onClick={() => navegar('/caixa/fechamento?aba=resumo')}>Fechar caixa</button>
    }
    const { rotaAtual } = renderComRoteador(<Botao />, { url: '/caixa' })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar caixa' }))
    expect(rotaAtual()).toBe('/caixa/fechamento?aba=resumo')
    expect(screen.getByTestId('rota-desconhecida')).toHaveTextContent('/caixa/fechamento?aba=resumo')
  })

  test('QA-01 · renderTela abre a tela lazy pelo rota.tsx', async () => {
    const rota: RotaTela = {
      codigo: 'X01',
      app: 'host',
      caminho: 'exemplo',
      titulo: 'Exemplo',
      Componente: lazy(async () => ({ default: () => <h1>Tela de exemplo</h1> })),
    }
    const { rotaAtual } = renderTela(rota)
    expect(await screen.findByRole('heading', { name: 'Tela de exemplo' })).toBeInTheDocument()
    expect(rotaAtual()).toBe('/host/exemplo')
  })
})
