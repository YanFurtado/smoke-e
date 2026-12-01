import { fireEvent, render, screen, within } from '@testing-library/react'
import Dicas from './Dicas'

const linhas = (grupo: string) =>
  within(screen.getByRole('region', { name: grupo }))
    .getAllByRole('definition')
    .map((dd) => `${dd.previousElementSibling?.textContent} ${dd.textContent}`)

describe('D24 · Dicas', () => {
  it('VE-07 · tabela de teclas da especificação: F1, F3, F6, F7, F8, F9, F10, F11 e Esc; sem F2, F4 e F5', () => {
    render(<Dicas aoFechar={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Dicas' })).toBeInTheDocument()
    expect(linhas('Teclas')).toEqual([
      'F1 Identificar cliente',
      'F3 Formas de pagamento',
      'F6 Cancelar cupom',
      'F7 Nova venda, guarda a atual (até 4)',
      'F8 Trocar de venda',
      'F9 Observação no cupom',
      'F10 Alterar o valor de um item',
      'F11 Menu principal',
      'Esc Volta para a tela anterior',
    ])
  })

  it('VE-07 · na busca: "2*produto", "-1", cadastro sem zeros, sem acento, Enter e Esc', () => {
    render(<Dicas aoFechar={vi.fn()} />)
    expect(linhas('Na busca')).toEqual([
      '2*006264 Lança 2 unidades. Só quantidade inteira',
      '-1 Cancela o item 1 do cupom, sem senha. Os itens são renumerados',
      '6264 O cadastro pode ser digitado sem os zeros',
      'essencia A busca não liga para acento',
      'Enter Lança direto quando o código de barras ou o cadastro bate',
      'Esc Depois de um aviso, volta à busca com o texto selecionado',
    ])
  })

  it('VE-07 · vendas simultâneas, cliente e pagamento e listas', () => {
    render(<Dicas aoFechar={vi.fn()} />)
    expect(linhas('Vendas simultâneas')).toEqual(['F7 Abre outra venda sem esperar a atual terminar', 'F8 Troca entre as vendas abertas'])
    expect(screen.getByText('Cada venda guarda os seus itens, cliente, desconto e observação')).toBeInTheDocument()
    expect(linhas('Cliente e pagamento')).toEqual([
      'F2 Novo cadastro, dentro do F1',
      'F4 Histórico completo, dentro do F1',
      'F1 Cliente, dentro do pagamento',
      'F8 Desconto e acréscimo, dentro do pagamento',
    ])
    expect(linhas('Nas listas')).toEqual(['↑↓ Escolhe na lista', 'HomeEnd Primeiro e último', 'PgUpPgDn Pulam 10', 'Enter Usa o que está escolhido'])
  })

  it('VE-01 · Esc fecha (e o botão Fechar também)', () => {
    const aoFechar = vi.fn()
    render(<Dicas aoFechar={aoFechar} />)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(aoFechar).toHaveBeenCalledTimes(2)
  })
})
