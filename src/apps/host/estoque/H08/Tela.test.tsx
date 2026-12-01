import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { ErroRpc } from '@/lib/rpc'
import { CADASTROS_EXEMPLO, PRECOS_EXEMPLO, PRODUTO_EXEMPLO } from './exemplo'
import * as dados from './dados'
import * as foto from '@/lib/supabase/fotos'
import Tela from './Tela'

vi.mock('./dados', () => ({
  carregarCadastros: vi.fn(),
  carregarProduto: vi.fn(),
  carregarHistoricoPreco: vi.fn(),
  gerarCodigo: vi.fn(),
  idDaMarca: vi.fn(),
  gravarProduto: vi.fn(),
  gravarCategoria: vi.fn(),
}))
vi.mock('@/lib/supabase/fotos', () => ({
  enviarFotoProduto: vi.fn(),
  urlFotoProduto: (p: string | null) => (p ? `https://fotos.test/${p}` : null),
}))
vi.mock('./caminho', () => ({
  urlProduto: (id: string, local?: string) => `/host/estoque/produtos/${id}${local ? `?local=${local}` : ''}`,
  urlDaTela: (codigo: string, busca?: Record<string, string>) =>
    codigo === 'H06' ? `/host/estoque${busca?.local ? `?local=${busca.local}` : ''}` : null,
}))

const m = vi.mocked(dados)
const mf = vi.mocked(foto)
const CAMINHO = '/host/estoque/produtos/:id'

function abrir(id = PRODUTO_EXEMPLO.id, historico: string[] = []) {
  return renderComRoteador(<Tela />, {
    url: [...historico, `/host/estoque/produtos/${id}`],
    caminho: CAMINHO,
    rotas: [{ path: '/host/estoque', element: <p>Lista do estoque</p> }],
  })
}

const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'produtos.editar'] })
  m.carregarCadastros.mockResolvedValue(structuredClone(CADASTROS_EXEMPLO))
  m.carregarProduto.mockResolvedValue(structuredClone(PRODUTO_EXEMPLO))
  m.carregarHistoricoPreco.mockResolvedValue(structuredClone(PRECOS_EXEMPLO))
  m.idDaMarca.mockImplementation(async (nome: string) => (nome === 'Clipper' ? 'marca-clipper' : nome ? 'marca-nova' : null))
  m.gravarProduto.mockImplementation(async (id: string | null) => id ?? 'prod-novo')
  m.gerarCodigo.mockResolvedValue('2000000012346')
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:previa')
  globalThis.URL.revokeObjectURL = vi.fn()
})
afterEach(() => vi.clearAllMocks())

describe('H08 · Cadastro de produto', () => {
  test('ES-02 · edição mostra código, "cadastrado em … por …", última alteração e Produto ativo', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeInTheDocument()
    const meta = screen.getByTestId('h08-meta')
    expect(meta).toHaveTextContent('Código 002210 · cadastrado em 12/03/2025 por Lucas · última alteração 18/11/2026 por Lucas')
    expect(screen.getByRole('switch', { name: /Produto ativo/ })).toHaveAttribute('aria-checked', 'true')
    expect(m.carregarProduto).toHaveBeenCalledWith('prod-2210', 'loja-pnz')
  })

  test('ES-02 · produto já cadastrado: estoque só leitura (Frente 22, Fundo 48), sem estoque inicial', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(screen.getByText('Frente de loja').parentElement).toHaveTextContent('22')
    expect(screen.getByText('Fundo de loja').parentElement).toHaveTextContent('48')
    expect(screen.queryByLabelText('Estoque inicial')).toBeNull()
    expect(campo('Mínimo da frente').value).toBe('10')
    expect(campo('Mínimo do fundo').value).toBe('24')
  })

  test('ES-02 · cadastro novo pede estoque inicial (inteiro) e o local; grava pela RPC com o local escolhido', async () => {
    abrir('novo')
    expect(await screen.findByRole('heading', { name: 'Novo produto' })).toBeInTheDocument()
    expect(screen.getByTestId('h08-meta')).toHaveTextContent('O código é gerado ao salvar')
    fireEvent.change(campo('Descrição'), { target: { value: 'Seda Zomo Rosa' } })
    fireEvent.change(campo('Custo'), { target: { value: '2,10' } })
    fireEvent.change(campo('Preço de venda'), { target: { value: '4.50' } })
    fireEvent.change(campo('Estoque inicial'), { target: { value: '12' } })
    fireEvent.change(campo('Local do estoque inicial'), { target: { value: 'fundo' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    await waitFor(() => expect(m.gravarProduto).toHaveBeenCalled())
    const [id, p, loja] = m.gravarProduto.mock.calls[0]
    expect(id).toBeNull()
    expect(loja).toBe('loja-pnz')
    expect(p).toMatchObject({ descricao: 'Seda Zomo Rosa', custo: 2.1, preco_venda: 4.5, estoque_inicial: 12, local_inicial: 'fundo' })
  })

  test('ES-02 · estoque inicial fracionado fica vermelho e não grava', async () => {
    abrir('novo')
    await screen.findByRole('heading', { name: 'Novo produto' })
    fireEvent.change(campo('Descrição'), { target: { value: 'Seda Zomo Rosa' } })
    fireEvent.change(campo('Custo'), { target: { value: '2,10' } })
    fireEvent.change(campo('Preço de venda'), { target: { value: '4,50' } })
    fireEvent.change(campo('Estoque inicial'), { target: { value: '2,5' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Estoque inicial em número inteiro')).toBeInTheDocument()
    expect(m.gravarProduto).not.toHaveBeenCalled()
  })

  test('ES-02 · Gerar preenche código interno começando com 2', async () => {
    abrir('novo')
    await screen.findByRole('heading', { name: 'Novo produto' })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    await waitFor(() => expect(campo('Código de barras').value).toBe('2000000012346'))
    expect(screen.getByText('Código interno da loja (começa com 2)')).toBeInTheDocument()
  })

  test('ES-02 · dígito verificador errado deixa o código de barras vermelho', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('Código de barras'), { target: { value: '7891234100017' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Dígito verificador não confere')).toBeInTheDocument()
    expect(campo('Código de barras')).toHaveAttribute('aria-invalid', 'true')
    expect(m.gravarProduto).not.toHaveBeenCalled()
  })

  test('ES-02 · código de barras repetido (recusa do banco) fica vermelho no campo', async () => {
    m.gravarProduto.mockRejectedValueOnce(new ErroRpc('codigo_barras_repetido', 'Código de barras já usado em outro produto'))
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('Referência'), { target: { value: 'CP11-X' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Código de barras já usado em outro produto')).toBeInTheDocument()
    expect(campo('Código de barras')).toHaveAttribute('aria-invalid', 'true')
  })

  test('ES-02 · margem 50% sobre custo 7,70 dá venda 15,40, lucro R$ 7,70 e markup 100,0%', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(campo('Margem').value).toBe('45,0')
    fireEvent.change(campo('Margem'), { target: { value: '50' } })
    expect(campo('Preço de venda').value).toBe('15,40')
    expect(screen.getByTestId('h08-lucro')).toHaveTextContent('R$ 7,70')
    expect(screen.getByTestId('h08-markup')).toHaveTextContent('100,0%')
    fireEvent.change(campo('Preço de venda'), { target: { value: '11.00' } })
    expect(campo('Margem').value).toBe('30,0')
  })

  test('ES-02 · venda abaixo do custo e atacado acima da venda não gravam', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('Preço de venda'), { target: { value: '7,00' } })
    fireEvent.change(campo('Preço de atacado'), { target: { value: '9,00' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('O preço não pode ficar abaixo do custo')).toBeInTheDocument()
    expect(screen.getByText('O atacado não pode passar do preço de venda')).toBeInTheDocument()
    expect(m.gravarProduto).not.toHaveBeenCalled()
  })

  test('ES-02 · salvar edição manda id, mínimos e sem estoque inicial; mostra "Alterações salvas"', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('Mínimo da frente'), { target: { value: '12' } })
    fireEvent.change(campo('Custo'), { target: { value: '8,00' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
    const [id, p] = m.gravarProduto.mock.calls[0]
    expect(id).toBe('prod-2210')
    expect(p).toMatchObject({ minimo_frente: 12, minimo_fundo: 24, custo: 8, marca_id: 'marca-clipper', ncm: '96132000', origem: 2 })
    expect(p).not.toHaveProperty('estoque_inicial')
  })

  test('ES-02 · P5 vem da categoria: escolher Cigarros preenche NCM 2402, CEST, CFOP 5405 e CSOSN 500', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(screen.getByTestId('h08-aviso-p5')).toHaveTextContent('Regra fiscal provisória · aguarda contador')
    fireEvent.change(campo('Categoria'), { target: { value: 'cat-cigarros' } })
    expect(campo('NCM').value).toBe('2402.20.00')
    expect(campo('CEST').value).toBe('04.001.00')
    expect((screen.getByRole('combobox', { name: 'CFOP' }) as HTMLInputElement).value).toBe('5405')
    expect(campo('CSOSN').value).toBe('500')
    expect(screen.getAllByText('Padrão da categoria Cigarros').length).toBeGreaterThanOrEqual(3)
  })

  test('ES-02 · CEST obrigatório em NCM 2402 vem do banco e fica vermelho no CEST', async () => {
    m.gravarProduto.mockRejectedValueOnce(new ErroRpc('cest_obrigatorio', 'Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST'))
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('NCM'), { target: { value: '24022000' } })
    expect(campo('NCM').value).toBe('2402.20.00')
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST')).toBeInTheDocument()
    expect(campo('CEST')).toHaveAttribute('aria-invalid', 'true')
  })

  test('ES-02 · NCM com menos de 8 dígitos fica vermelho', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('NCM'), { target: { value: '9613' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('NCM com 8 dígitos')).toBeInTheDocument()
  })

  test('ES-02 · histórico de custo com gráfico e 3 últimos registros; aba Preço de venda', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(screen.getByRole('img', { name: 'Evolução do custo' })).toBeInTheDocument()
    const lista = screen.getByRole('list', { name: 'Últimos custos' })
    const itens = within(lista).getAllByRole('listitem')
    expect(itens).toHaveLength(3)
    expect(itens[0]).toHaveTextContent('R$ 7,70')
    expect(itens[0]).toHaveTextContent('6,9%')
    expect(itens[0]).toHaveTextContent('Nota 001.245 · Lucas')
    expect(itens[0]).toHaveTextContent('18/11/2026')
    fireEvent.click(screen.getByRole('tab', { name: 'Preço de venda' }))
    const precos = within(screen.getByRole('list', { name: 'Últimos preços' })).getAllByRole('listitem')
    expect(precos[0]).toHaveTextContent('R$ 14,00')
    expect(precos[0]).toHaveTextContent('7,7%')
  })

  test('ES-02 · foto: acrescentar mostra "Foto nova", salvar envia e grava foto_path', async () => {
    mf.enviarFotoProduto.mockResolvedValueOnce('abc.jpg')
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(screen.getByRole('button', { name: 'Acrescentar foto' })).toBeInTheDocument()
    const arquivo = new File(['x'], 'foto.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('h08-arquivo-foto'), { target: { files: [arquivo] } })
    expect(screen.getByRole('button', { name: 'Trocar foto' })).toBeInTheDocument()
    expect(screen.getByText(/Foto nova: entra ao salvar/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    await waitFor(() => expect(m.gravarProduto).toHaveBeenCalled())
    expect(mf.enviarFotoProduto).toHaveBeenCalledWith('prod-2210', arquivo)
    expect(m.gravarProduto.mock.calls[0][1]).toMatchObject({ foto_path: 'abc.jpg' })
  })

  test('ES-02 · foto no cadastro novo: grava o produto, envia com o id novo e liga a foto', async () => {
    mf.enviarFotoProduto.mockResolvedValueOnce('prod-novo/foto-1.jpg')
    abrir('novo')
    await screen.findByRole('heading', { name: 'Novo produto' })
    fireEvent.change(campo('Descrição'), { target: { value: 'Seda Zomo Rosa' } })
    fireEvent.change(campo('Custo'), { target: { value: '2,10' } })
    fireEvent.change(campo('Preço de venda'), { target: { value: '4,50' } })
    fireEvent.change(campo('Estoque inicial'), { target: { value: '5' } })
    const arquivo = new File(['x'], 'foto.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('h08-arquivo-foto'), { target: { files: [arquivo] } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    await waitFor(() => expect(m.gravarProduto).toHaveBeenCalledTimes(2))
    expect(m.gravarProduto.mock.calls[0][0]).toBeNull()
    expect(m.gravarProduto.mock.calls[0][1]).toMatchObject({ estoque_inicial: 5, foto_path: null })
    expect(mf.enviarFotoProduto).toHaveBeenCalledWith('prod-novo', arquivo)
    expect(m.gravarProduto.mock.calls[1][0]).toBe('prod-novo')
    expect(m.gravarProduto.mock.calls[1][1]).toMatchObject({ foto_path: 'prod-novo/foto-1.jpg' })
    expect(m.gravarProduto.mock.calls[1][1]).not.toHaveProperty('estoque_inicial')
  })

  test('ES-02 · foto acima de 5 MB é recusada na escolha', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    const grande = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'g.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('h08-arquivo-foto'), { target: { files: [grande] } })
    expect(screen.getByText('Foto com até 5 MB')).toBeInTheDocument()
  })

  test('ES-02 · foto: remover grava foto_path vazio', async () => {
    m.carregarProduto.mockResolvedValue({ ...structuredClone(PRODUTO_EXEMPLO), foto_path: 'velha.jpg' })
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    expect(screen.getByRole('button', { name: 'Acrescentar foto' })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    await waitFor(() => expect(m.gravarProduto).toHaveBeenCalled())
    expect(m.gravarProduto.mock.calls[0][1]).toMatchObject({ foto_path: null })
  })

  test('ES-02 · foto recusada pelo Storage: avisa e não grava', async () => {
    mf.enviarFotoProduto.mockRejectedValueOnce(new Error('Você não tem permissão para trocar a foto'))
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(screen.getByTestId('h08-arquivo-foto'), { target: { files: [new File(['x'], 'f.png', { type: 'image/png' })] } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar/ })[0])
    expect(await screen.findByText('Você não tem permissão para trocar a foto')).toBeInTheDocument()
    expect(m.gravarProduto).not.toHaveBeenCalled()
  })

  test('ES-02 · Esc com alteração pergunta "Descartar alterações?"; Continuar editando mantém', async () => {
    const { rotaAtual } = abrir(PRODUTO_EXEMPLO.id, ['/host/estoque'])
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    fireEvent.change(campo('Referência'), { target: { value: 'CP11-NOVA' } })
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Descartar alterações?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Continuar editando/ }))
    await waitFor(() => expect(screen.queryByText('Descartar alterações?')).toBeNull())
    expect(rotaAtual()).toBe('/host/estoque/produtos/prod-2210')
    expect(campo('Referência').value).toBe('CP11-NOVA')
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    fireEvent.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-02 · Esc sem alteração volta direto', async () => {
    abrir(PRODUTO_EXEMPLO.id, ['/host/estoque'])
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-02 · sem produtos.editar abre só para leitura, sem Salvar', async () => {
    definirSessaoTeste({ perfil: 'faturista', permissoes: ['host.acessar', 'estoque.ver'] })
    abrir()
    await screen.findByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
    expect(campo('Descrição')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Gerar' })).toBeNull()
  })
})
