/**
 * Exemplo de teste de componente para as telas copiarem.
 * O componente fica aqui só como exemplo; numa tela de verdade ele vem de ./Tela ou de @/ui.
 * Regra exercitada (VE-01): Esc fecha qualquer janela e volta à anterior; Sim/Não aceita S/Enter e N/Esc.
 */
import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { useNavigate } from 'react-router-dom'
import { renderComRoteador } from '../utilitarios/render'

function ConfirmarSimNao({ pergunta, aoSim }: { pergunta: string; aoSim: () => void }) {
  const navegar = useNavigate()
  const voltar = () => navegar(-1)
  return (
    <div
      role="dialog"
      aria-label={pergunta}
      tabIndex={-1}
      onKeyDown={(e) => {
        const tecla = e.key.toLowerCase()
        if (tecla === 's' || tecla === 'enter') aoSim()
        if (tecla === 'n' || tecla === 'escape') voltar()
      }}
    >
      <p>{pergunta}</p>
      <button onClick={aoSim}>Sim</button>
      <button onClick={voltar}>Não</button>
    </div>
  )
}

describe('exemplo: janela Sim/Não', () => {
  test.each(['Escape', 'n', 'N'])('QA-01 · exemplo: %s fecha a janela e volta à tela anterior', (tecla) => {
    const aoSim = vi.fn()
    const { rotaAtual } = renderComRoteador(<ConfirmarSimNao pergunta="Cancelar o item" aoSim={aoSim} />, {
      url: ['/caixa/venda', '/caixa/venda/cancelar-item'],
    })
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Cancelar o item' }), { key: tecla })
    expect(rotaAtual()).toBe('/caixa/venda')
    expect(aoSim).not.toHaveBeenCalled()
  })

  test.each(['Enter', 's', 'S'])('QA-01 · exemplo: %s confirma', (tecla) => {
    const aoSim = vi.fn()
    renderComRoteador(<ConfirmarSimNao pergunta="Cancelar o item" aoSim={aoSim} />, { url: '/caixa/venda/cancelar-item' })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: tecla })
    expect(aoSim).toHaveBeenCalledTimes(1)
  })
})
