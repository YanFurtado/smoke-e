import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste } from '@/lib/sessao/testes'
import { CadastroRapido, type CadastroRapidoProps } from './index'
import { campoDoTexto, cnpjValido, cpfValido, dataParaIso, mascaraData, mascaraDocumento, mascaraTelefone, validar } from './formato'
import rota from './rota'

const rpc = vi.hoisted(() => ({ cadastrarCliente: vi.fn() }))

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  return { ...real, cadastrarCliente: rpc.cadastrarCliente }
})

function abrir(props: Partial<CadastroRapidoProps> = {}) {
  const funcoes = { aoSalvar: vi.fn(), aoFechar: vi.fn() }
  render(<CadastroRapido aberta {...funcoes} {...props} />)
  return funcoes
}

const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement
const escrever = (rotulo: string, valor: string) => fireEvent.change(campo(rotulo), { target: { value: valor } })
const enter = () => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' }))
const erroDe = (rotulo: string) => document.getElementById(`${campo(rotulo).id}-mensagem`)?.textContent

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, permissoes: ['clientes.ver', 'clientes.editar'] })
  rpc.cadastrarCliente.mockResolvedValue('c-novo')
})
afterEach(() => {
  reiniciarSessaoTeste()
  vi.clearAllMocks()
})

describe('D14 · Cadastro rápido (F2)', () => {
  it('rota de desenvolvimento: código D14, permissão clientes.editar', () => {
    expect(rota).toMatchObject({ codigo: 'D14', app: 'caixa', permissao: 'clientes.editar' })
  })

  it('CL-01 · campos: CPF ou CNPJ, telefone, nome, nascimento, e-mail opcional, cidade, estado BA e aceita ofertas', () => {
    abrir()
    expect(screen.getByRole('dialog', { name: 'Novo cliente' })).toBeInTheDocument()
    for (const r of ['CPF ou CNPJ', 'Telefone/WhatsApp', 'Nome', 'Data de nascimento', 'E-mail (opcional)', 'Cidade']) {
      expect(campo(r)).toBeInTheDocument()
    }
    expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('BA')
    expect(screen.getByRole('checkbox', { name: 'Aceita ofertas pelo WhatsApp' })).not.toBeChecked()
    expect(campo('CPF ou CNPJ')).toHaveFocus()
  })

  it('CL-01 · nome obrigatório: "Informe o nome" e nada é gravado', async () => {
    abrir()
    escrever('Telefone/WhatsApp', '87998123344')
    await enter()
    expect(erroDe('Nome')).toBe('Informe o nome')
    expect(campo('Nome')).toHaveFocus()
    expect(rpc.cadastrarCliente).not.toHaveBeenCalled()
  })

  it('CL-01 · CPF com 11 e CNPJ com 14 dígitos, dígitos conferidos', async () => {
    abrir()
    escrever('Nome', 'Joana Prado')
    escrever('CPF ou CNPJ', '123.456.789-00')
    await enter()
    expect(erroDe('CPF ou CNPJ')).toBe('CPF com dígito errado')
    escrever('CPF ou CNPJ', '1234567')
    await enter()
    expect(erroDe('CPF ou CNPJ')).toBe('CPF com 11 ou CNPJ com 14 dígitos')
    escrever('CPF ou CNPJ', '12.345.678/0001-00')
    await enter()
    expect(erroDe('CPF ou CNPJ')).toBe('CNPJ com dígito errado')
    expect(rpc.cadastrarCliente).not.toHaveBeenCalled()
  })

  it('CL-01 · precisa de documento ou telefone com DDD', async () => {
    abrir()
    escrever('Nome', 'Joana Prado')
    await enter()
    expect(erroDe('CPF ou CNPJ')).toBe('Informe o documento ou o telefone com DDD')
    escrever('Telefone/WhatsApp', '998123')
    expect(erroDe('CPF ou CNPJ')).toBeFalsy() // digitar o telefone tira o aviso
    await enter()
    expect(erroDe('Telefone/WhatsApp')).toBe('Telefone com DDD')
    expect(rpc.cadastrarCliente).not.toHaveBeenCalled()
  })

  it('CL-01 · data no formato dd/mm/aaaa: 31/02/1996 é "Data inválida"', async () => {
    abrir()
    escrever('Nome', 'Joana Prado')
    escrever('Telefone/WhatsApp', '87998123344')
    escrever('Data de nascimento', '31021996')
    expect(campo('Data de nascimento').value).toBe('31/02/1996')
    await enter()
    expect(erroDe('Data de nascimento')).toBe('Data inválida')
    escrever('E-mail (opcional)', 'joana@')
    await enter()
    expect(erroDe('E-mail (opcional)')).toBe('E-mail inválido')
    expect(rpc.cadastrarCliente).not.toHaveBeenCalled()
  })

  it('CL-01 · Enter salva e já usa na venda (dígitos, data ISO, estado e loja da sessão)', async () => {
    const { aoSalvar } = abrir()
    escrever('CPF ou CNPJ', '12345678909')
    expect(campo('CPF ou CNPJ').value).toBe('123.456.789-09')
    escrever('Telefone/WhatsApp', '87998123344')
    expect(campo('Telefone/WhatsApp').value).toBe('(87) 99812-3344')
    escrever('Nome', '  Joana Prado ')
    escrever('Data de nascimento', '27/11/1997')
    escrever('Cidade', 'Juazeiro')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aceita ofertas pelo WhatsApp' }))
    await enter()
    expect(rpc.cadastrarCliente).toHaveBeenCalledWith({
      p_dados: {
        nome: 'Joana Prado',
        documento: '12345678909',
        telefone: '87998123344',
        nascimento: '1997-11-27',
        email: null,
        cidade: 'Juazeiro',
        uf: 'BA',
        aceita_ofertas: true,
      },
      p_loja_id: LOJA_PNZ.id,
    })
    expect(aoSalvar).toHaveBeenCalledWith({ id: 'c-novo', nome: 'Joana Prado', telefone: '87998123344' })
  })

  it('CL-01 · "Salvar e usar na venda" pelo toque', async () => {
    const { aoSalvar } = abrir()
    escrever('Telefone/WhatsApp', '8738611234')
    escrever('Nome', 'Bar do Zé')
    fireEvent.click(screen.getByRole('button', { name: /Salvar e usar na venda/ }))
    await waitFor(() => expect(aoSalvar).toHaveBeenCalledWith({ id: 'c-novo', nome: 'Bar do Zé', telefone: '8738611234' }))
  })

  it('CL-01 · documento repetido (recusa do banco) aparece no campo do documento', async () => {
    rpc.cadastrarCliente.mockRejectedValue(new ErroRpc('documento_repetido', 'Já existe cliente com esse documento'))
    const { aoSalvar } = abrir()
    escrever('CPF ou CNPJ', '12345678909')
    escrever('Nome', 'Joana Prado')
    await enter()
    await waitFor(() => expect(erroDe('CPF ou CNPJ')).toBe('Já existe cliente com esse documento'))
    expect(aoSalvar).not.toHaveBeenCalled()
  })

  it('CL-01 · o número digitado na busca do F1 já vem no campo certo', () => {
    const { unmount } = render(<CadastroRapido aberta aoSalvar={vi.fn()} aoFechar={vi.fn()} textoInicial="123.456.789-09" />)
    expect(campo('CPF ou CNPJ').value).toBe('123.456.789-09')
    expect(campo('Telefone/WhatsApp')).toHaveFocus()
    unmount()
    const r2 = render(<CadastroRapido aberta aoSalvar={vi.fn()} aoFechar={vi.fn()} textoInicial="87 99812" />)
    expect(campo('Telefone/WhatsApp').value).toBe('(87) 9981-2')
    expect(campo('CPF ou CNPJ').value).toBe('')
    r2.unmount()
    render(<CadastroRapido aberta aoSalvar={vi.fn()} aoFechar={vi.fn()} textoInicial="Joana" />)
    expect(campo('Nome').value).toBe('Joana')
  })

  it('CL-01 · falha ao usar na venda: mostra o erro e Enter tenta de novo sem cadastrar outra vez', async () => {
    const aoSalvar = vi.fn().mockRejectedValueOnce(new ErroRpc('caixa_fechado', 'Caixa fechado')).mockResolvedValueOnce(undefined)
    abrir({ aoSalvar })
    escrever('Telefone/WhatsApp', '87998123344')
    escrever('Nome', 'Joana Prado')
    await enter()
    expect(await screen.findByRole('alert')).toHaveTextContent('Caixa fechado')
    await enter()
    expect(aoSalvar).toHaveBeenCalledTimes(2)
    expect(rpc.cadastrarCliente).toHaveBeenCalledTimes(1)
  })

  it('CL-01 · Esc fecha sem gravar', () => {
    const { aoFechar } = abrir()
    escrever('Nome', 'Joana')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalled()
    expect(rpc.cadastrarCliente).not.toHaveBeenCalled()
  })

  it('CL-01 · máscaras e contas de CPF/CNPJ iguais às do banco', () => {
    expect(cpfValido('123.456.789-09')).toBe(true)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cnpjValido('12.345.678/0001-95')).toBe(true)
    expect(cnpjValido('11.111.111/1111-11')).toBe(false)
    expect(mascaraDocumento('12345678000195')).toBe('12.345.678/0001-95')
    expect(mascaraTelefone('87998123344')).toBe('(87) 99812-3344')
    expect(mascaraTelefone('8738611234')).toBe('(87) 3861-1234')
    expect(mascaraData('2711199')).toBe('27/11/199')
    expect(dataParaIso('29/02/2024')).toBe('2024-02-29')
    expect(dataParaIso('29/02/2023')).toBeNull()
    expect(campoDoTexto('87988412207')).toEqual({ campo: 'telefone', valor: '(87) 98841-2207' }) // 11 dígitos sem CPF válido
    expect(campoDoTexto('12345678000195')?.campo).toBe('documento')
    expect(validar({ documento: '', telefone: '87998123344', nome: 'Ana', nascimento: '', email: '', cidade: '', uf: 'BA', aceitaOfertas: false })).toEqual({})
  })
})
