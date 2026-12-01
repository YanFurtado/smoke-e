// D05 · Produto sem estoque na frente: o aviso do banco, as quantidades, o alerta de estoque baixo e o Esc.
// A integração com a D04 (pela busca e pelo leitor, "Esc volta à busca com o texto selecionado") está em D04/Tela.test.tsx.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { dividirMensagem, ProdutoSemEstoque, type ProdutoParaAviso } from './index'

const PRODUTO: ProdutoParaAviso = {
  id: 'p-5510',
  descricao: 'Essência Zomo Strong Mint 50 g',
  codigo_formatado: '005510',
  preco_venda: 18,
  foto_path: '',
  marca: 'Zomo',
  disponivel: 0,
  reservado: 0,
  fundo: 14,
  minimo_frente: 6,
}
const FUNDO = 'Sem estoque na frente de loja. Há 14 no fundo de loja: peça a reposição'

function montar(produto: Partial<ProdutoParaAviso> = {}, mensagem = FUNDO) {
  const aoVoltar = vi.fn()
  render(<ProdutoSemEstoque produto={{ ...PRODUTO, ...produto }} mensagem={mensagem} aoVoltar={aoVoltar} />)
  return aoVoltar
}
const janela = () => screen.getByRole('dialog', { name: 'Produto sem estoque' })

describe('D05 · Produto sem estoque na frente', () => {
  it('VE-02 · "Há 14 no fundo de loja: peça a reposição": produto, aviso, frente zerada em vermelho, fundo e mínimo', () => {
    montar()
    expect(janela()).toHaveTextContent('Essência Zomo Strong Mint 50 g')
    expect(janela()).toHaveTextContent('Cadastro 005510 · R$ 18,00')
    const aviso = within(janela()).getByRole('alert')
    expect(aviso).toHaveTextContent('Sem estoque na frente de loja')
    expect(aviso).toHaveTextContent('Há 14 no fundo de loja: peça a reposição')
    const estoque = within(janela()).getByLabelText('Estoque do produto')
    expect(within(estoque).getByText('Disponível na frente').nextSibling).toHaveTextContent('0')
    expect(within(estoque).getByText('Disponível na frente').nextSibling).toHaveClass('text-erro')
    expect(within(estoque).getByText('Fundo de loja').nextSibling).toHaveTextContent('14')
    expect(within(estoque).getByText('Mínimo na frente').nextSibling).toHaveTextContent('6')
    expect(janela()).toHaveTextContent('O produto não entrou na venda')
  })

  it('VE-02 · "Em falta na frente e no fundo": sem texto de reposição', () => {
    montar({ fundo: 0 }, 'Em falta na frente e no fundo')
    const aviso = within(janela()).getByRole('alert')
    expect(aviso).toHaveTextContent('Em falta na frente e no fundo')
    expect(aviso).not.toHaveTextContent('reposição')
  })

  it('VE-02 · "Só há 2 disponível na frente de loja": mostra a frente com 2 (sem vermelho)', () => {
    montar({ disponivel: 2, fundo: 0 }, 'Só há 2 disponível na frente de loja')
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Só há 2 disponível na frente de loja')
    expect(within(janela()).getByText('Disponível na frente').nextSibling).not.toHaveClass('text-erro')
  })

  it('VE-02 · alerta de estoque baixo: frente zerada ou no mínimo, com o mínimo; sem alerta acima dele ou sem mínimo cadastrado', () => {
    const { unmount } = render(<ProdutoSemEstoque produto={PRODUTO} mensagem={FUNDO} aoVoltar={() => {}} />)
    expect(janela()).toHaveTextContent('Estoque baixo na frente de loja')
    expect(janela()).toHaveTextContent('Frente de loja zerada, mínimo 6. O produto entrou em Para repor')
    unmount()
    const b = render(<ProdutoSemEstoque produto={{ ...PRODUTO, disponivel: 6 }} mensagem="Só há 6 disponível na frente de loja" aoVoltar={() => {}} />)
    expect(janela()).toHaveTextContent('Frente de loja com 6, mínimo 6')
    b.unmount()
    const c = render(<ProdutoSemEstoque produto={{ ...PRODUTO, disponivel: 7 }} mensagem="Só há 7 disponível na frente de loja" aoVoltar={() => {}} />)
    expect(janela()).not.toHaveTextContent('Estoque baixo')
    c.unmount()
    render(<ProdutoSemEstoque produto={{ ...PRODUTO, minimo_frente: 0 }} mensagem={FUNDO} aoVoltar={() => {}} />)
    expect(janela()).not.toHaveTextContent('Estoque baixo')
  })

  it('VE-02 · produto reservado em outra venda aberta mostra quanto está reservado', () => {
    montar({ reservado: 1 }, 'Sem estoque na frente de loja. Há 3 no fundo de loja: peça a reposição')
    expect(within(janela()).getByText('Reservado em vendas abertas').nextSibling).toHaveTextContent('1')
  })

  it('VE-02 · Esc e o botão "Voltar à busca" voltam (o foco começa no botão)', () => {
    const aoVoltar = montar()
    expect(screen.getByRole('button', { name: /Voltar à busca/ })).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(aoVoltar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Voltar à busca/ }))
    expect(aoVoltar).toHaveBeenCalledTimes(2)
  })

  it('divide a mensagem do banco em título e apoio', () => {
    expect(dividirMensagem(FUNDO)).toEqual({ titulo: 'Sem estoque na frente de loja', apoio: 'Há 14 no fundo de loja: peça a reposição' })
    expect(dividirMensagem('Em falta na frente e no fundo')).toEqual({ titulo: 'Em falta na frente e no fundo' })
    expect(dividirMensagem('Só há 2 disponível na frente de loja.')).toEqual({ titulo: 'Só há 2 disponível na frente de loja' })
  })
})
