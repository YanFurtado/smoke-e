import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH21 } from './fonte'
import { criarFonteMemoriaH21, fornecedoresExemplo, type FonteMemoriaH21, type OpcoesMemoriaH21 } from './memoria'
import { cnpjValido, filtrar, formVazio, mascaraCnpj, mascaraTelefone, validar } from './regras'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH21

async function abrir(o: OpcoesMemoriaH21 = {}) {
  definirSessaoTeste({ permissoes: ['host.acessar', 'fornecedores.editar'] })
  fonte = criarFonteMemoriaH21(o)
  usarFonteH21(fonte)
  renderComRoteador(<Tela />, { url: '/host/fornecedores' })
  await screen.findByText(/fornecedores$/, { selector: 'p' })
  await within(screen.getByRole('complementary')).findByLabelText('Razão social') // o painel abre no primeiro da lista
}

const painel = () => screen.getByRole('complementary')
const chamadas = (nome: string) => fonte.chamadas.filter((c) => c.nome === nome)
const clicarLinha = (nome: RegExp) => fireEvent.click(within(screen.getByRole('grid', { name: 'Fornecedores' })).getByText(nome))

afterEach(() => usarFonteH21())

describe('RT-05 · H21 Fornecedores', () => {
  it('RT-05 · rota /host/fornecedores com fornecedores.editar', () => {
    expect(rota).toMatchObject({ codigo: 'H21', app: 'host', caminho: 'fornecedores', permissao: 'fornecedores.editar' })
  })

  it('RT-05 · lista com razão social, CNPJ, contato e cidade; 7 fornecedores; o primeiro abre no painel Editar', async () => {
    await abrir()
    expect(screen.getByText('7 fornecedores')).toBeInTheDocument()
    const t = screen.getByRole('grid', { name: 'Fornecedores' })
    expect(within(t).getAllByRole('row')).toHaveLength(8)
    expect(within(t).getByText('45.678.901/0001-75')).toBeInTheDocument()
    expect(within(t).getByText('Petrolina-PE')).toBeInTheDocument()
    expect(within(painel()).getByRole('heading', { name: 'Editar fornecedor' })).toBeInTheDocument()
    expect(within(painel()).getByLabelText('Razão social')).toHaveValue('Bem Bolado Acessórios Ltda') // a lista é em ordem alfabética
  })

  it('RT-05 · escolher na lista mostra os dados no painel e quantos produtos estão ligados', async () => {
    await abrir()
    clicarLinha(/Vale Fumo/)
    const p = painel()
    expect(within(p).getByLabelText('Razão social')).toHaveValue('Vale Fumo Distribuidora ME')
    expect(within(p).getByLabelText('CNPJ')).toHaveValue('45.678.901/0001-75')
    expect(within(p).getByLabelText('Telefone')).toHaveValue('(87) 3862-1450')
    expect(within(p).getByLabelText('E-mail')).toHaveValue('joelma@valefumo.com.br')
    expect(within(p).getByLabelText('UF')).toHaveValue('PE')
    expect(await within(p).findByText('Ligado a 38 produtos')).toBeInTheDocument()
  })

  it('RT-05 · busca por razão social, CNPJ (com ou sem pontos) e cidade', async () => {
    await abrir()
    const buscar = (v: string) => fireEvent.change(screen.getByLabelText('Buscar fornecedor'), { target: { value: v } })
    const linhas = () => within(screen.getByRole('grid', { name: 'Fornecedores' })).getAllByRole('row').length - 1
    buscar('zomo')
    expect(linhas()).toBe(1)
    expect(screen.getByText('1 de 7 fornecedores')).toBeInTheDocument()
    buscar('45678901')
    expect(linhas()).toBe(1)
    buscar('45.678.901/0001')
    expect(linhas()).toBe(1)
    buscar('sao paulo')
    expect(linhas()).toBe(1)
    buscar('barueri')
    expect(linhas()).toBe(1)
    buscar('xyz')
    expect(screen.getByText('Nenhum fornecedor encontrado')).toBeInTheDocument()
  })

  it('RT-05 · Editar grava só pelo salvar_fornecedor com os dados limpos (CNPJ e telefone em dígitos)', async () => {
    await abrir()
    clicarLinha(/Vale Fumo/)
    const p = painel()
    fireEvent.change(within(p).getByLabelText('Contato'), { target: { value: 'Joelma Souza' } })
    fireEvent.change(within(p).getByLabelText('Telefone'), { target: { value: '87999991450' } })
    expect(within(p).getByLabelText('Telefone')).toHaveValue('(87) 99999-1450')
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(await screen.findByText('Fornecedor salvo')).toBeInTheDocument()
    expect(chamadas('salvar')).toHaveLength(1)
    expect(chamadas('salvar')[0].args[0]).toBe('f4')
    // o que a tela entrega à fonte (a máscara e a limpeza para o banco são conferidas em fonteReal.test.tsx)
    expect(chamadas('salvar')[0].args[1]).toMatchObject({ cnpj: '45.678.901/0001-75', telefone: '(87) 99999-1450', contato: 'Joelma Souza', uf: 'PE' })
    expect(fonte.lista.find((f) => f.id === 'f4')?.contato).toBe('Joelma Souza')
  })

  it('RT-05 · buscar no meio de uma edição mantém o fornecedor aberto e o que foi digitado', async () => {
    await abrir()
    const p = painel()
    expect(within(p).getByLabelText('Razão social')).toHaveValue('Bem Bolado Acessórios Ltda')
    fireEvent.change(within(p).getByLabelText('Contato'), { target: { value: 'Thiago Lima' } })
    fireEvent.change(screen.getByLabelText('Buscar fornecedor'), { target: { value: 'zomo' } })
    expect(within(screen.getByRole('grid', { name: 'Fornecedores' })).getAllByRole('row')).toHaveLength(2)
    expect(within(painel()).getByLabelText('Razão social')).toHaveValue('Bem Bolado Acessórios Ltda')
    expect(within(painel()).getByLabelText('Contato')).toHaveValue('Thiago Lima')
    fireEvent.change(screen.getByLabelText('Buscar fornecedor'), { target: { value: '' } })
    expect(within(painel()).getByLabelText('Contato')).toHaveValue('Thiago Lima')
  })

  it('RT-05 · trocar de fornecedor com algo digitado pergunta antes: Continuar editando mantém, Descartar troca', async () => {
    await abrir()
    fireEvent.change(within(painel()).getByLabelText('Contato'), { target: { value: 'Thiago Lima' } })
    clicarLinha(/Vale Fumo/)
    const j = await screen.findByRole('dialog', { name: 'Alterações não salvas' })
    expect(within(j).getByText('Descartar o que foi digitado?')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: /Continuar editando/ }))
    expect(within(painel()).getByLabelText('Razão social')).toHaveValue('Bem Bolado Acessórios Ltda')
    expect(within(painel()).getByLabelText('Contato')).toHaveValue('Thiago Lima')
    clicarLinha(/Vale Fumo/)
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Alterações não salvas' })).getByRole('button', { name: /Descartar/ }))
    expect(within(painel()).getByLabelText('Razão social')).toHaveValue('Vale Fumo Distribuidora ME')
    expect(chamadas('salvar')).toHaveLength(0)
  })

  it('RT-05 · sem nada digitado, trocar de fornecedor não pergunta', async () => {
    await abrir()
    clicarLinha(/Vale Fumo/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(painel()).getByLabelText('Razão social')).toHaveValue('Vale Fumo Distribuidora ME')
  })

  it('RT-05 · Novo fornecedor: razão social e CNPJ conferido; cria e passa a aparecer na lista', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Novo fornecedor' }))
    const p = painel()
    expect(within(p).getByRole('heading', { name: 'Novo fornecedor' })).toBeInTheDocument()
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(within(p).getByText('Informe a razão social')).toBeInTheDocument()
    expect(chamadas('salvar')).toHaveLength(0)
    fireEvent.change(within(p).getByLabelText('Razão social'), { target: { value: 'Alfa Tabacos Ltda' } })
    fireEvent.change(within(p).getByLabelText('CNPJ'), { target: { value: '11222333000180' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(within(p).getByText('CNPJ inválido')).toBeInTheDocument()
    fireEvent.change(within(p).getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(within(p).getByLabelText('Cidade'), { target: { value: 'Petrolina' } })
    fireEvent.change(within(p).getByLabelText('UF'), { target: { value: 'PE' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(await screen.findByText('Fornecedor criado')).toBeInTheDocument()
    expect(screen.getByText('8 fornecedores')).toBeInTheDocument()
    expect(within(screen.getByRole('grid', { name: 'Fornecedores' })).getByText('11.222.333/0001-81')).toBeInTheDocument()
  })

  it('RT-05 · CNPJ repetido é recusado na tela, sem chamar o banco', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Novo fornecedor' }))
    const p = painel()
    fireEvent.change(within(p).getByLabelText('Razão social'), { target: { value: 'Outra Zomo' } })
    fireEvent.change(within(p).getByLabelText('CNPJ'), { target: { value: '12345678000195' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(within(p).getByText('Já existe um fornecedor com esse CNPJ')).toBeInTheDocument()
    expect(chamadas('salvar')).toHaveLength(0)
  })

  it('RT-05 · recusa do banco (CNPJ repetido de outra tela) aparece no campo', async () => {
    await abrir()
    // a lista da tela não tinha o repetido: o banco recusa
    fonte.lista.push({ id: 'x9', razao_social: 'Escondido', cnpj: '11222333000181', contato: null, telefone: null, email: null, cidade: null, uf: null })
    fireEvent.click(screen.getByRole('button', { name: 'Novo fornecedor' }))
    const p = painel()
    fireEvent.change(within(p).getByLabelText('Razão social'), { target: { value: 'Alfa' } })
    fireEvent.change(within(p).getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    expect(await within(p).findByText('Já existe um fornecedor com esse CNPJ')).toBeInTheDocument()
  })

  it('RT-05 · Excluir pede confirmação; Não não exclui; Sim exclui e tira dos produtos ligados', async () => {
    await abrir()
    clicarLinha(/Vale Fumo/)
    await within(painel()).findByText('Ligado a 38 produtos')
    fireEvent.click(within(painel()).getByRole('button', { name: 'Excluir' }))
    const j = await screen.findByRole('dialog', { name: 'Excluir fornecedor' })
    expect(within(j).getByText('Excluir Vale Fumo Distribuidora ME?')).toBeInTheDocument()
    expect(within(j).getByText(/Ele sai do cadastro de 38 produtos/)).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: /Não/ }))
    expect(chamadas('excluir')).toHaveLength(0)
    fireEvent.click(within(painel()).getByRole('button', { name: 'Excluir' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Excluir fornecedor' })).getByRole('button', { name: /Excluir/ }))
    expect(await screen.findByText('Fornecedor excluído')).toBeInTheDocument()
    expect(chamadas('excluir')[0].args).toEqual(['f4'])
    expect(screen.getByText('6 fornecedores')).toBeInTheDocument()
    expect(within(screen.getByRole('grid', { name: 'Fornecedores' })).queryByText(/Vale Fumo/)).toBeNull()
  })

  it('RT-05 · servidor fora: erro com Tentar de novo', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar', 'fornecedores.editar'] })
    fonte = criarFonteMemoriaH21({ falhaCarregar: true })
    usarFonteH21(fonte)
    renderComRoteador(<Tela />, { url: '/host/fornecedores' })
    expect(await screen.findByText('Não foi possível carregar os fornecedores')).toBeInTheDocument()
    fonte.lista = fornecedoresExemplo()
    ;(fonte as unknown as { listar: () => Promise<unknown> }).listar = async () => fornecedoresExemplo()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(screen.getByText('7 fornecedores')).toBeInTheDocument())
  })
})

describe('RT-05 · H21 regras', () => {
  it('RT-05 · CNPJ conferido pelos dígitos e máscaras', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11222333000180')).toBe(false)
    expect(cnpjValido('11111111111111')).toBe(false)
    expect(mascaraCnpj('11222333000181')).toBe('11.222.333/0001-81')
    expect(mascaraTelefone('8738621450')).toBe('(87) 3862-1450')
    expect(mascaraTelefone('87')).toBe('87')
  })

  it('RT-05 · validação: razão social, CNPJ, telefone e e-mail', () => {
    const todos = fornecedoresExemplo()
    expect(validar(formVazio(), todos, null)).toEqual({ razao_social: 'Informe a razão social' })
    const f = { ...formVazio(), razao_social: 'A', cnpj: '12.345.678/0001-95', telefone: '123', email: 'a@b' }
    expect(validar(f, todos, null)).toEqual({ cnpj: 'Já existe um fornecedor com esse CNPJ', telefone: 'Telefone com DDD, 10 ou 11 dígitos', email: 'E-mail inválido' })
    // editar o próprio fornecedor não conta como repetido
    expect(validar({ ...f, telefone: '', email: '' }, todos, 'f1')).toEqual({})
  })

  it('RT-05 · busca ignora acento e caixa', () => {
    expect(filtrar(fornecedoresExemplo(), 'INDUSTRIA').map((f) => f.id)).toEqual(['f2'])
    expect(filtrar(fornecedoresExemplo(), 'sérgio').map((f) => f.id)).toEqual(['f7'])
  })
})
