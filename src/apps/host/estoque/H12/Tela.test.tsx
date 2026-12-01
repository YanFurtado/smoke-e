import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as rpc from '@/lib/rpc'
import { NOTA_EXEMPLO, XML_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({
  ...(await orig<typeof import('./dados')>()),
  dataDeHoje: vi.fn(),
  lerArquivoXml: vi.fn(),
  lerNota: vi.fn(),
  darEntrada: vi.fn(),
  procurarProdutos: vi.fn(),
  cadastrarProduto: vi.fn(),
}))
vi.mock('@/lib/rpc', async (orig) => ({ ...(await orig<typeof import('@/lib/rpc')>()), autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('../H06/Tela', () => ({ default: () => <p>Lista do estoque (atrás da janela)</p> }))
vi.mock('@/app/roteador', () => ({ listarTelas: () => [{ codigo: 'H06', app: 'host', caminho: 'estoque' }] }))

const m = vi.mocked(dados)
const r = vi.mocked(rpc)
const uuid = '11111111-2222-4333-8444-555555555555'

function abrir() {
  return renderComRoteador(<Tela />, {
    url: '/host/estoque/importar',
    caminho: '/host/estoque/importar',
    rotas: [
      { path: '/host/estoque', element: <p>Lista do estoque</p> },
      { path: '/host/estoque/produtos/:id', element: <p>Cadastro do produto aberto</p> },
    ],
  })
}

async function enviarArquivo(nome = 'NFe1245.xml') {
  const arquivo = new File([XML_EXEMPLO], nome, { type: 'text/xml' })
  const entrada = await screen.findByTestId('h12-arquivo')
  fireEvent.change(entrada, { target: { files: [arquivo] } })
  await screen.findByTestId('h12-nota')
}
const botaoDar = () => screen.getByRole('button', { name: /Dar entrada/ })
const itens = () => within(screen.getByRole('list', { name: 'Itens da nota' }))

/** Resolve o item 06 (escolhe um produto) e o 07 (deixa de fora). */
async function resolverTudo() {
  fireEvent.click(screen.getByRole('button', { name: 'Deixar o item 07 de fora' }))
  fireEvent.click(screen.getByRole('button', { name: 'Escolher produto do item 06' }))
  const j = await screen.findByRole('dialog', { name: 'Escolher produto' })
  fireEvent.change(within(j).getByRole('searchbox', { name: 'Buscar produto' }), { target: { value: 'slim preta' } })
  fireEvent.click(await within(j).findByRole('button', { name: /Seda Slim Preta/ }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Escolher produto' })).toBeNull())
}

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'estoque.importar_xml'] })
  m.dataDeHoje.mockResolvedValue('2026-11-30')
  m.lerArquivoXml.mockResolvedValue(XML_EXEMPLO)
  m.lerNota.mockResolvedValue(structuredClone(NOTA_EXEMPLO))
  m.darEntrada.mockResolvedValue('nota-1')
  m.procurarProdutos.mockResolvedValue([{ id: 'prod-9', descricao: 'Seda Slim Preta', codigo_formatado: '009001', codigo_barras: null, unidade: 'UN', frente: 3, fundo: 10, custo: null }])
  r.autorizadores.mockResolvedValue([{ id: 'u-adm', nome: 'Lucas', perfil: 'Administrador' }])
  r.autorizar.mockResolvedValue(uuid)
})
afterEach(() => vi.clearAllMocks())

describe('H12 · Importar XML de compra', () => {
  test('ES-06 · lê fornecedor, número, data, valor e itens da nota', async () => {
    abrir()
    await enviarArquivo()
    const nota = screen.getByTestId('h12-nota')
    expect(nota).toHaveTextContent('Distribuidora Sertão Tabacaria Ltda')
    expect(nota).toHaveTextContent('CNPJ 23.456.789/0001-10')
    expect(nota).toHaveTextContent('001.245')
    expect(nota).toHaveTextContent('18/11/2026')
    expect(nota).toHaveTextContent('R$ 1.473,40')
    expect(nota).toHaveTextContent('7 itens')
    expect(itens().getAllByRole('listitem')).toHaveLength(7)
    expect(m.lerNota).toHaveBeenCalledWith('loja-pnz', XML_EXEMPLO)
    expect(screen.getByTestId('h12-nome-arquivo')).toHaveTextContent('NFe1245.xml')
  })

  test('ES-06 · liga por código de barras ou por código do fornecedor usado antes', async () => {
    abrir()
    await enviarArquivo()
    const l = itens().getAllByRole('listitem')
    expect(l[0]).toHaveTextContent('Seda Zomo King Size Brown')
    expect(l[0]).toHaveTextContent('Código de barras')
    expect(l[2]).toHaveTextContent('Essência Zomo Strong Mint 50 g')
    expect(l[2]).toHaveTextContent('Código do fornecedor')
  })

  test('ES-06 · Destino Fundo de loja já marcado e vencimento 30 dias depois da emissão', async () => {
    abrir()
    await enviarArquivo()
    expect(screen.getByRole('radio', { name: 'Fundo de loja' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Frente de loja' })).not.toBeChecked()
    expect(screen.getByLabelText('Vencimento')).toHaveValue('18/12/2026')
    expect(screen.getByText('30 dias')).toBeInTheDocument()
  })

  test('ES-06 · item sem ligação e item fracionado travam o Dar entrada', async () => {
    abrir()
    await enviarArquivo()
    expect(botaoDar()).toBeDisabled()
    expect(screen.getByTestId('h12-motivo')).toHaveTextContent('Quantidade fracionada no item 07: deixe de fora')
    const sem = itens().getAllByRole('listitem')[5]
    expect(sem).toHaveTextContent('Sem ligação')
    expect(within(sem).getByRole('button', { name: 'Escolher produto do item 06' })).toBeInTheDocument()
    expect(within(sem).getByRole('button', { name: 'Cadastrar novo para o item 06' })).toBeInTheDocument()
    expect(within(sem).getByRole('button', { name: 'Não dar entrada no item 06' })).toBeInTheDocument()
    const frac = itens().getAllByRole('listitem')[6]
    expect(frac).toHaveTextContent('Quantidade fracionada bloqueia a entrada')
    fireEvent.click(within(frac).getByRole('button', { name: 'Deixar o item 07 de fora' }))
    expect(itens().getAllByRole('listitem')[6]).toHaveTextContent('Não entra')
    expect(botaoDar()).toBeDisabled() // falta decidir o 06
    expect(screen.getByTestId('h12-motivo')).toHaveTextContent('Decida o item 06')
  })

  test('ES-06 · escolher produto liga o item; dar entrada manda os itens, o Fundo e o vencimento', async () => {
    abrir()
    await enviarArquivo()
    await resolverTudo()
    expect(itens().getAllByRole('listitem')[5]).toHaveTextContent('Seda Slim Preta')
    expect(botaoDar()).toBeEnabled()
    fireEvent.click(botaoDar())
    expect(await screen.findByTestId('h12-concluido')).toHaveTextContent('Nota 001.245 importada')
    expect(screen.getByTestId('h12-concluido')).toHaveTextContent('6 itens deram entrada no Fundo de loja')
    expect(screen.getByTestId('h12-concluido')).toHaveTextContent('R$ 1.473,40 vence em 18/12/2026')
    expect(m.darEntrada).toHaveBeenCalledTimes(1)
    expect(m.darEntrada).toHaveBeenCalledWith({
      lojaId: 'loja-pnz',
      xml: XML_EXEMPLO,
      destino: 'fundo',
      vencimento: '2026-12-18',
      itens: [
        { n_item: 1, produto_id: 'prod-6264' },
        { n_item: 2, produto_id: 'prod-6265' },
        { n_item: 3, produto_id: 'prod-5510' },
        { n_item: 4, produto_id: 'prod-5514' },
        { n_item: 5, produto_id: 'prod-7001' },
        { n_item: 6, produto_id: 'prod-9' },
        { n_item: 7, produto_id: null },
      ],
    })
  })

  test('ES-06 · destino Frente de loja e vencimento editado vão para a RPC', async () => {
    abrir()
    await enviarArquivo()
    await resolverTudo()
    fireEvent.click(screen.getByRole('radio', { name: 'Frente de loja' }))
    fireEvent.change(screen.getByLabelText('Vencimento'), { target: { value: '05012027' } })
    expect(screen.getByLabelText('Vencimento')).toHaveValue('05/01/2027')
    expect(screen.getByText('48 dias')).toBeInTheDocument()
    fireEvent.click(botaoDar())
    await screen.findByTestId('h12-concluido')
    expect(m.darEntrada).toHaveBeenCalledWith(expect.objectContaining({ destino: 'frente', vencimento: '2027-01-05' }))
    expect(screen.getByTestId('h12-concluido')).toHaveTextContent('entrada na Frente de loja')
  })

  test('ES-06 · vencimento antes da emissão ou incompleto trava o botão', async () => {
    abrir()
    await enviarArquivo()
    await resolverTudo()
    fireEvent.change(screen.getByLabelText('Vencimento'), { target: { value: '17/11/2026' } })
    expect(await screen.findByText('O vencimento não pode ser antes da emissão da nota')).toBeInTheDocument()
    expect(botaoDar()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Vencimento'), { target: { value: '1712' } })
    expect(await screen.findByTestId('h12-motivo')).toHaveTextContent('Informe o vencimento')
    expect(botaoDar()).toBeDisabled()
  })

  test('ES-06 · não aceita a mesma nota duas vezes (número + CNPJ)', async () => {
    m.lerNota.mockResolvedValue({ ...structuredClone(NOTA_EXEMPLO), ja_importada: true })
    abrir()
    await enviarArquivo()
    expect(screen.getByText('Esta nota já foi importada')).toBeInTheDocument()
    expect(botaoDar()).toBeDisabled()
    expect(m.darEntrada).not.toHaveBeenCalled()
  })

  test('ES-06 · resposta perdida e novo toque: o banco recusa a nota repetida e a tela mostra isso', async () => {
    m.darEntrada.mockRejectedValueOnce(new rpc.ErroRpc('nota_repetida', 'Esta nota já foi importada'))
    abrir()
    await enviarArquivo()
    await resolverTudo()
    fireEvent.click(botaoDar())
    expect(await screen.findByText('Esta nota já foi importada')).toBeInTheDocument()
    expect(botaoDar()).toBeDisabled()
    expect(screen.queryByTestId('h12-concluido')).toBeNull()
  })

  test('ES-06 · erro do banco na entrada (quantidade fracionada) aparece e não conclui', async () => {
    m.darEntrada.mockRejectedValueOnce(new rpc.ErroRpc('quantidade_fracionada', 'Item 7 tem quantidade fracionada: deixe-o de fora'))
    abrir()
    await enviarArquivo()
    await resolverTudo()
    fireEvent.click(botaoDar())
    expect(await screen.findByText('Item 7 tem quantidade fracionada: deixe-o de fora')).toBeInTheDocument()
    expect(screen.queryByTestId('h12-concluido')).toBeNull()
    expect(botaoDar()).toBeEnabled()
  })

  test('ES-06 · cadastrar novo: preenche com os dados da nota, grava o produto e liga o item', async () => {
    m.cadastrarProduto.mockResolvedValue('prod-novo')
    abrir()
    await enviarArquivo()
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo para o item 06' }))
    const j = await screen.findByRole('dialog', { name: 'Cadastrar produto novo' })
    expect(within(j).getByLabelText('Descrição')).toHaveValue('Seda zomo slim ks preta')
    expect(within(j).getByLabelText('Custo (da nota)')).toHaveValue('2,90')
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('Informe o preço de venda')).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Preço de venda'), { target: { value: '2,50' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText(/O preço não pode ficar abaixo do custo/)).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Preço de venda'), { target: { value: '6,90' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cadastrar produto novo' })).toBeNull())
    expect(m.cadastrarProduto).toHaveBeenCalledWith('loja-pnz', { descricao: 'Seda zomo slim ks preta', codigo_barras: '', unidade: 'UN', custo: 2.9, preco_venda: 6.9, ncm: '', cest: '', origem: null }, null)
    const l = itens().getAllByRole('listitem')[5]
    expect(l).toHaveTextContent('Seda zomo slim ks preta')
    expect(l).toHaveTextContent('Cadastrado agora')
    expect(l).toHaveTextContent('dados fiscais pendentes')
  })

  test('ES-06 · cadastrar novo sem a permissão pede a senha de quem tem', async () => {
    m.cadastrarProduto.mockRejectedValueOnce(new rpc.ErroRpc('senha_administrador', 'Senha do administrador', 'produtos.editar')).mockResolvedValueOnce('prod-novo')
    abrir()
    await enviarArquivo()
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo para o item 06' }))
    const j = await screen.findByRole('dialog', { name: 'Cadastrar produto novo' })
    fireEvent.change(within(j).getByLabelText('Preço de venda'), { target: { value: '6,90' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '9999' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(itens().getAllByRole('listitem')[5]).toHaveTextContent('Cadastrado agora'))
    expect(m.cadastrarProduto).toHaveBeenLastCalledWith('loja-pnz', expect.any(Object), uuid)
  })

  test('ES-06 · item pode ficar de fora e voltar atrás', async () => {
    abrir()
    await enviarArquivo()
    fireEvent.click(screen.getByRole('button', { name: 'Não dar entrada no item 06' }))
    expect(itens().getAllByRole('listitem')[5]).toHaveTextContent('Não entra')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar atrás no item 06' }))
    expect(itens().getAllByRole('listitem')[5]).toHaveTextContent('Sem ligação')
  })

  test('ES-06 · arquivo inválido mostra o erro do banco e continua pedindo o arquivo', async () => {
    m.lerNota.mockRejectedValueOnce(new rpc.ErroRpc('xml_nao_nfe', 'O arquivo não é uma NF-e'))
    abrir()
    const entrada = await screen.findByTestId('h12-arquivo')
    fireEvent.change(entrada, { target: { files: [new File(['<a/>'], 'qualquer.xml', { type: 'text/xml' })] } })
    expect(await screen.findByText('O arquivo não é uma NF-e')).toBeInTheDocument()
    expect(screen.getByText('Arraste o arquivo XML da NF-e para cá')).toBeInTheDocument()
    fireEvent.change(entrada, { target: { files: [new File(['x'], 'foto.png', { type: 'image/png' })] } })
    expect(await screen.findByText('Escolha o arquivo XML da NF-e')).toBeInTheDocument()
  })

  test('ES-06 · soltar o arquivo na área também lê a nota', async () => {
    abrir()
    const zona = await screen.findByTestId('h12-solte')
    fireEvent.drop(zona, { dataTransfer: { files: [new File([XML_EXEMPLO], 'solto.xml', { type: 'text/xml' })] } })
    await screen.findByTestId('h12-nota')
    expect(m.lerNota).toHaveBeenCalledTimes(1)
  })

  test('ES-06 · Esc com a nota lida pergunta antes de descartar; sem nota volta direto', async () => {
    abrir()
    await enviarArquivo()
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Descartar a importação?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await waitFor(() => expect(screen.queryByText('Descartar a importação?')).toBeNull())
    expect(screen.getByTestId('h12-nota')).toBeInTheDocument()
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    fireEvent.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-06 · Esc sem arquivo lido volta para a lista do estoque', async () => {
    abrir()
    await screen.findByText('Arraste o arquivo XML da NF-e para cá')
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-06 · fornecedor novo é avisado (cadastra junto com a entrada)', async () => {
    m.lerNota.mockResolvedValue({ ...structuredClone(NOTA_EXEMPLO), fornecedor_id: null })
    abrir()
    await enviarArquivo()
    expect(screen.getByText('Fornecedor novo')).toBeInTheDocument()
  })

  test('ES-06 · produto cadastrado pela nota nasce pendente de dados fiscais: aviso na conclusão com o caminho do cadastro', async () => {
    m.cadastrarProduto.mockResolvedValue('prod-novo')
    abrir()
    await enviarArquivo()
    fireEvent.click(screen.getByRole('button', { name: 'Deixar o item 07 de fora' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo para o item 06' }))
    const j = await screen.findByRole('dialog', { name: 'Cadastrar produto novo' })
    expect(within(j).getByText(/O produto nasce fora do site, com os dados fiscais pendentes/)).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Preço de venda'), { target: { value: '6,90' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cadastrar produto novo' })).toBeNull())
    fireEvent.click(botaoDar())
    const fim = await screen.findByTestId('h12-concluido')
    expect(fim).toHaveTextContent('1 produto novo está com os dados fiscais pendentes')
    expect(fim).toHaveTextContent('Ficam fora do site')
    fireEvent.click(within(fim).getByRole('button', { name: 'Completar o cadastro de Seda zomo slim ks preta' }))
    expect(await screen.findByText('Cadastro do produto aberto')).toBeInTheDocument()
  })

  test('ES-06 · sem produto novo, a conclusão não fala em dados fiscais', async () => {
    abrir()
    await enviarArquivo()
    await resolverTudo()
    fireEvent.click(botaoDar())
    const fim = await screen.findByTestId('h12-concluido')
    expect(fim).not.toHaveTextContent('dados fiscais')
  })

  test('ES-06 · NCM, CEST e origem da nota (quando o banco devolver) já vêm no cadastro novo; tabaco exige CEST', async () => {
    const nota = structuredClone(NOTA_EXEMPLO)
    Object.assign(nota.itens[5], { ncm: '24022000', cest: '', origem: 0 })
    m.lerNota.mockResolvedValue(nota)
    m.cadastrarProduto.mockResolvedValue('prod-novo')
    abrir()
    await enviarArquivo()
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo para o item 06' }))
    const j = await screen.findByRole('dialog', { name: 'Cadastrar produto novo' })
    expect(within(j).getByLabelText('NCM (opcional)')).toHaveValue('24022000')
    fireEvent.change(within(j).getByLabelText('Preço de venda'), { target: { value: '6,90' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    expect(await within(j).findByText('Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST')).toBeInTheDocument()
    expect(m.cadastrarProduto).not.toHaveBeenCalled()
    fireEvent.change(within(j).getByLabelText('CEST (opcional)'), { target: { value: '0200100' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(m.cadastrarProduto).toHaveBeenCalledWith('loja-pnz', expect.objectContaining({ ncm: '24022000', cest: '0200100', origem: 0 }), null))
  })

  test('ES-06 · trocar arquivo que falha mostra o erro na conferência e mantém a nota aberta', async () => {
    abrir()
    await enviarArquivo()
    m.lerNota.mockRejectedValueOnce(new rpc.ErroRpc('xml_invalido', 'Arquivo XML inválido'))
    fireEvent.change(screen.getByTestId('h12-arquivo'), { target: { files: [new File(['x'], 'outra.xml', { type: 'text/xml' })] } })
    expect(await screen.findByText('Não foi possível trocar o arquivo: Arquivo XML inválido')).toBeInTheDocument()
    expect(screen.getByTestId('h12-nota')).toHaveTextContent('001.245')
    expect(screen.getByTestId('h12-nome-arquivo')).toHaveTextContent('NFe1245.xml')
    // trocar certo limpa o erro
    fireEvent.change(screen.getByTestId('h12-arquivo'), { target: { files: [new File(['x'], 'certa.xml', { type: 'text/xml' })] } })
    await waitFor(() => expect(screen.queryByText(/Não foi possível trocar o arquivo/)).toBeNull())
    expect(screen.getByTestId('h12-nome-arquivo')).toHaveTextContent('certa.xml')
  })

  test('ES-06 · a data do servidor só é pedida quando a nota não traz emissão (nunca o relógio do computador)', async () => {
    abrir()
    await enviarArquivo()
    expect(m.dataDeHoje).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Vencimento')).toHaveValue('18/12/2026')
  })

  test('ES-06 · nota sem emissão e sem a data do servidor: erro, nota não abre', async () => {
    m.lerNota.mockResolvedValue({ ...structuredClone(NOTA_EXEMPLO), data_emissao: null })
    m.dataDeHoje.mockRejectedValueOnce(new Error('rede'))
    abrir()
    const entrada = await screen.findByTestId('h12-arquivo')
    fireEvent.change(entrada, { target: { files: [new File([XML_EXEMPLO], 'a.xml', { type: 'text/xml' })] } })
    expect(await screen.findByText('Não foi possível obter a data do servidor para sugerir o vencimento. Tente de novo')).toBeInTheDocument()
    expect(screen.queryByTestId('h12-nota')).toBeNull()
    // tentando de novo, com a data do servidor, o vencimento conta de hoje (30/11/2026 + 30 dias)
    fireEvent.change(entrada, { target: { files: [new File([XML_EXEMPLO], 'a.xml', { type: 'text/xml' })] } })
    await screen.findByTestId('h12-nota')
    expect(screen.getByLabelText('Vencimento')).toHaveValue('30/12/2026')
  })
})
