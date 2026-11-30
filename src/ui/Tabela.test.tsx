import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { Tabela, type ColunaTabela } from './Tabela'

interface Produto {
  id: string
  nome: string
  preco: string
}

const PRODUTOS: Produto[] = [
  { id: '006264', nome: 'Seda Zomo King Size Brown', preco: '5,00' },
  { id: '004120', nome: 'Papelito Marrom c/ Piteira + Bandeja', preco: '15,00' },
  { id: '002210', nome: 'Isqueiro Clipper Largo Estampado', preco: '14,00' },
  { id: '007702', nome: 'Piteira de vidro Squadafum 6 mm', preco: '25,00' },
]

const COLUNAS: ColunaTabela<Produto>[] = [
  { id: 'id', titulo: 'Cadastro', largura: '80px', mono: true, celula: (p) => p.id },
  { id: 'nome', titulo: 'Produto', principal: true, celula: (p) => p.nome },
  { id: 'preco', titulo: 'Preço', alinhar: 'direita', mono: true, celula: (p) => p.preco },
]

function Controlada({ aoAbrir, inicial = null, capturarSetas = false }: { aoAbrir?: (p: Produto) => void; inicial?: string | null; capturarSetas?: boolean }) {
  const [sel, setSel] = useState<string | null>(inicial)
  return (
    <>
      <input aria-label="busca" />
      <Tabela rotulo="Produtos" colunas={COLUNAS} linhas={PRODUTOS} chave={(p) => p.id} selecionada={sel} aoSelecionar={setSel} aoAbrir={aoAbrir} capturarSetas={capturarSetas} />
      <output data-testid="sel">{sel ?? ''}</output>
    </>
  )
}

const selecionada = () => screen.getByTestId('sel').textContent

describe('Tabela', () => {
  it('setas movem a seleção, Home e End vão às pontas', () => {
    render(<Controlada />)
    const grade = screen.getByRole('grid', { name: 'Produtos' })
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    expect(selecionada()).toBe('006264')
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    expect(selecionada()).toBe('002210')
    fireEvent.keyDown(grade, { key: 'ArrowUp' })
    expect(selecionada()).toBe('004120')
    fireEvent.keyDown(grade, { key: 'End' })
    expect(selecionada()).toBe('007702')
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    expect(selecionada()).toBe('007702')
    fireEvent.keyDown(grade, { key: 'Home' })
    expect(selecionada()).toBe('006264')
  })

  it('Enter abre a linha selecionada', () => {
    const aoAbrir = vi.fn()
    render(<Controlada aoAbrir={aoAbrir} inicial="002210" />)
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Enter' })
    expect(aoAbrir).toHaveBeenCalledWith(PRODUTOS[2])
  })

  it('clique seleciona igual ao teclado e duplo clique abre', () => {
    const aoAbrir = vi.fn()
    render(<Controlada aoAbrir={aoAbrir} />)
    const linha = screen.getByText('Isqueiro Clipper Largo Estampado').closest('[role="row"]')!
    fireEvent.click(linha)
    expect(selecionada()).toBe('002210')
    expect(linha).toHaveAttribute('aria-selected', 'true')
    expect(linha.className).toContain('selecionado')
    fireEvent.doubleClick(linha)
    expect(aoAbrir).toHaveBeenCalledWith(PRODUTOS[2])
  })

  it('aria-activedescendant aponta para a linha selecionada', () => {
    render(<Controlada inicial="004120" />)
    const grade = screen.getByRole('grid')
    const id = grade.getAttribute('aria-activedescendant')!
    expect(document.getElementById(id)).toHaveTextContent('Papelito Marrom')
  })

  it('capturarSetas: setas e Enter funcionam com o foco na busca', () => {
    const aoAbrir = vi.fn()
    render(<Controlada aoAbrir={aoAbrir} capturarSetas />)
    const busca = screen.getByLabelText('busca')
    busca.focus()
    fireEvent.keyDown(busca, { key: 'ArrowDown' })
    fireEvent.keyDown(busca, { key: 'ArrowDown' })
    expect(selecionada()).toBe('004120')
    fireEvent.keyDown(busca, { key: 'Enter' })
    expect(aoAbrir).toHaveBeenCalledWith(PRODUTOS[1])
  })

  it('com o foco na tabela e capturarSetas, a seta anda uma linha só', () => {
    render(<Controlada capturarSetas inicial="006264" />)
    const grade = screen.getByRole('grid')
    grade.focus()
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    expect(selecionada()).toBe('004120')
  })

  it('sem a prop selecionada, guarda a seleção sozinha', () => {
    render(<Tabela rotulo="Livre" colunas={COLUNAS} linhas={PRODUTOS} chave={(p) => p.id} />)
    const grade = screen.getByRole('grid', { name: 'Livre' })
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    const marcadas = within(grade).getAllByRole('row').filter((r) => r.getAttribute('aria-selected') === 'true')
    expect(marcadas).toHaveLength(1)
    expect(marcadas[0]).toHaveTextContent('Seda Zomo')
  })

  it('sem linhas mostra o vazio', () => {
    render(<Tabela rotulo="Vazia" colunas={COLUNAS} linhas={[]} chave={(p) => p.id} vazio="Nenhum produto com esse nome" />)
    expect(screen.getByText('Nenhum produto com esse nome')).toBeInTheDocument()
  })
})
