import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  agora: vi.fn(),
  fichaCliente: vi.fn(),
  creditosCliente: vi.fn(),
  parcelasCliente: vi.fn(),
  salvarCliente: vi.fn(),
  ajustarCreditoCliente: vi.fn(),
  alterarLimitePrazo: vi.fn(),
  excluirCliente: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderComRoteador } from '@testes/unit/utilitarios/render'
import { AGORA_EXEMPLO, FICHA_MARIANA, FICHA_SEM_DIVIDA, ID_MARIANA, MOVIMENTOS_EXEMPLO, PARCELAS_EXEMPLO } from './exemplo'
import {
  dataDeHoje,
  deFicha,
  FORMULARIO_NOVO,
  lerValor,
  mudou,
  paraDados,
  rotuloVenda,
  situacaoDaParcela,
  validar,
  voltarParaLista,
} from './regras'
import Tela from './Tela'
import rota from './rota'

const HOJE = '2026-11-24'
const lista = { path: '/host/clientes', element: <h1>Lista de clientes</h1> }

function abrir(id = ID_MARIANA) {
  return renderComRoteador(<Tela />, { url: `/host/clientes/${id}`, caminho: '/host/clientes/:clienteId', rotas: [lista, { path: '/host/outra', element: <h1>Outra tela</h1> }] })
}

const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement
const digitar = (nome: string, valor: string) => fireEvent.change(campo(nome), { target: { value: valor } })
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome })
const esperarCadastro = async () => await screen.findByDisplayValue('Mariana Albuquerque')

function comoGerente() {
  definirSessaoTeste({ nome: 'Ana', perfil: 'gerente', permissoes: ['host.acessar', 'clientes.ver', 'clientes.editar'], loja: LOJA_PNZ })
}

/** O banco pede a senha do administrador quando a gravação vem sem token. */
function pedeSenha(chave: string, quandoTem: (a: Record<string, unknown>) => unknown = () => null) {
  return async (a: Record<string, unknown>) => {
    if (!a.p_token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', chave)
    return quandoTem(a)
  }
}

async function digitarSenha(senha = '1234') {
  const j = await screen.findByRole('dialog', { name: 'Senha do administrador' })
  fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: senha } })
  fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
  return j
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.agora.mockResolvedValue(AGORA_EXEMPLO)
  rpc.fichaCliente.mockResolvedValue(FICHA_MARIANA)
  rpc.creditosCliente.mockResolvedValue(MOVIMENTOS_EXEMPLO)
  rpc.parcelasCliente.mockResolvedValue(PARCELAS_EXEMPLO)
  rpc.salvarCliente.mockResolvedValue(ID_MARIANA)
  rpc.ajustarCreditoCliente.mockResolvedValue('mov-1')
  rpc.alterarLimitePrazo.mockResolvedValue(null)
  rpc.excluirCliente.mockResolvedValue('excl-1')
  rpc.autorizadores.mockResolvedValue([{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }])
  rpc.autorizar.mockResolvedValue('token-1')
})

describe('CL-04 · H05 Editar cliente', () => {
  test('rota: código H05, /host/clientes/:clienteId, permissão clientes.editar', () => {
    expect(rota).toMatchObject({ codigo: 'H05', app: 'host', caminho: 'clientes/:clienteId', permissao: 'clientes.editar' })
  })

  test('CL-04 · o cadastro abre preenchido, com máscara no CPF, nascimento e telefone', async () => {
    abrir()
    await esperarCadastro()
    expect(rpc.fichaCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA })
    expect(campo('CPF ou CNPJ')).toHaveValue('123.456.789-09')
    expect(campo('Nascimento')).toHaveValue('27/11/1994')
    expect(campo('Telefone ou WhatsApp')).toHaveValue('(87) 98841-2207')
    expect(campo('E-mail')).toHaveValue('mariana.alb@gmail.com')
    expect(campo('Cidade')).toHaveValue('Petrolina')
    expect(campo('Estado')).toHaveValue('PE')
    expect(screen.getByRole('checkbox', { name: 'Aceita ofertas pelo WhatsApp' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Sempre VIP' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: /Bloquear vendas/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByLabelText('Observação que aparece no F1')).toHaveValue('Prefere seda brown. Avisar quando chegar Zomo Love 66')
    expect(screen.getByRole('heading', { name: 'Editar cliente', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText('Alterações não salvas')).toBeNull()
  })

  test('CL-05 · crédito do cliente: saldo e movimentos com data, valor, origem, documento e quem fez', async () => {
    abrir()
    await esperarCadastro()
    const cartao = await screen.findByRole('region', { name: 'Crédito do cliente' })
    expect(cartao).toHaveTextContent('SaldoR$ 42,00')
    const t = await within(cartao).findByRole('table', { name: 'Movimentos do crédito' })
    expect(within(t).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Data', 'Valor', 'Origem', 'Documento', 'Quem fez'])
    const linhas = within(t).getAllByRole('row').slice(1)
    expect(linhas[0]).toHaveTextContent('24/11/2026')
    expect(linhas[0]).toHaveTextContent('+12,00')
    expect(linhas[0]).toHaveTextContent('Sobra de troca')
    expect(linhas[0]).toHaveTextContent('TRC-000031')
    expect(linhas[0]).toHaveTextContent('Ana')
    expect(linhas[1]).toHaveTextContent('-20,00')
    expect(linhas[1]).toHaveTextContent('Uso no pagamento')
    expect(linhas[2]).toHaveTextContent('Ajuste no HOST')
    expect(linhas[2]).toHaveTextContent('Cortesia pela demora na troca') // o motivo do ajuste fica visível
    expect(rpc.creditosCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA })
  })

  test('CL-04 · venda a prazo: limite, em aberto, disponível e as parcelas (paga com "—")', async () => {
    abrir()
    await esperarCadastro()
    const cartao = await screen.findByRole('region', { name: 'Venda a prazo' })
    expect(cartao).toHaveTextContent('LimiteR$ 500,00')
    expect(cartao).toHaveTextContent('Em abertoR$ 214,00')
    expect(cartao).toHaveTextContent('DisponívelR$ 286,00')
    const t = await within(cartao).findByRole('table', { name: 'Parcelas' })
    const linhas = within(t).getAllByRole('row').slice(1)
    expect(linhas[0]).toHaveTextContent('DAV 004433')
    expect(linhas[0]).toHaveTextContent('1 de 2')
    expect(linhas[0]).toHaveTextContent('03/12/2026')
    expect(linhas[0]).toHaveTextContent('107,00')
    expect(linhas[0]).toHaveTextContent('Em aberto')
    expect(linhas[2]).toHaveTextContent('DAV 004102')
    expect(linhas[2]).toHaveTextContent('Paga')
    expect(linhas[2]).toHaveTextContent('—')
    expect(rpc.parcelasCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_filtro: 'todas' })
  })

  test('CL-04 · sem permissão nas parcelas o cadastro abre assim mesmo, com aviso no cartão', async () => {
    rpc.parcelasCliente.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    abrir()
    await esperarCadastro()
    const cartao = await screen.findByRole('region', { name: 'Venda a prazo' })
    expect(await within(cartao).findByText('Parcelas indisponíveis')).toBeInTheDocument()
    expect(cartao).toHaveTextContent('LimiteR$ 500,00')
  })

  test('CL-04 · cliente novo: só identificação, contato e relacionamento; "Salvar cliente" e BA já selecionado', async () => {
    abrir('novo')
    expect(await screen.findByRole('heading', { name: 'Novo cliente', level: 1 })).toBeInTheDocument()
    expect(campo('Estado')).toHaveValue('BA')
    expect(screen.queryByRole('region', { name: 'Crédito do cliente' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Venda a prazo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Excluir cliente' })).toBeNull()
    expect(botao('Salvar cliente')).toBeInTheDocument()
    expect(rpc.fichaCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · erro ao abrir mostra "Tentar de novo" e "Voltar"', async () => {
    rpc.fichaCliente.mockRejectedValueOnce(new ErroRpc('cliente_inexistente', 'Cliente não encontrado'))
    abrir()
    expect(await screen.findByText('Cliente não encontrado')).toBeInTheDocument()
    fireEvent.click(botao('Tentar de novo'))
    await esperarCadastro()
  })
})

describe('CL-04 · H05 validações do cadastro', () => {
  test('CL-04 · e-mail inválido aparece no campo e nada vai ao banco', async () => {
    abrir()
    await esperarCadastro()
    digitar('E-mail', 'mariana@')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('E-mail inválido')).toBeInTheDocument()
    expect(campo('E-mail')).toHaveAttribute('aria-invalid', 'true')
    expect(rpc.salvarCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · nome vazio: "Informe o nome"', async () => {
    abrir()
    await esperarCadastro()
    digitar('Nome', '   ')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('Informe o nome')).toBeInTheDocument()
    expect(rpc.salvarCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · CPF com dígito errado e CNPJ com dígito errado são recusados no campo', async () => {
    abrir()
    await esperarCadastro()
    digitar('CPF ou CNPJ', '12345678900')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('CPF com dígito errado')).toBeInTheDocument()
    digitar('CPF ou CNPJ', '12345678000100')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('CNPJ com dígito errado')).toBeInTheDocument()
    digitar('CPF ou CNPJ', '1234567')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('CPF com 11 ou CNPJ com 14 dígitos')).toBeInTheDocument()
    expect(rpc.salvarCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · nascimento precisa ser data real no passado (hoje é o do servidor, 24/11/2026)', async () => {
    abrir()
    await esperarCadastro()
    const salvar = () => fireEvent.click(botao('Salvar alterações'))
    digitar('Nascimento', '31/02/1990')
    salvar()
    expect(await screen.findByText('Data no formato dd/mm/aaaa')).toBeInTheDocument()
    digitar('Nascimento', '01/01/2030')
    salvar()
    expect(await screen.findByText('O nascimento precisa ser uma data no passado')).toBeInTheDocument()
    digitar('Nascimento', '24/11/2026') // hoje não é passado
    salvar()
    expect(await screen.findByText('O nascimento precisa ser uma data no passado')).toBeInTheDocument()
    expect(rpc.salvarCliente).not.toHaveBeenCalled()
    digitar('Nascimento', '23/11/2026')
    salvar()
    await waitFor(() => expect(rpc.salvarCliente).toHaveBeenCalledTimes(1))
  })

  test('CL-04 · sem documento e sem telefone: "Informe o documento ou o telefone com DDD"', async () => {
    abrir()
    await esperarCadastro()
    digitar('CPF ou CNPJ', '')
    digitar('Telefone ou WhatsApp', '')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('Informe o documento ou o telefone com DDD')).toBeInTheDocument()
  })

  test('CL-04 · nome ou documento repetido (recusa do banco) cai no campo certo e a tela fica', async () => {
    abrir()
    await esperarCadastro()
    rpc.salvarCliente.mockRejectedValueOnce(new ErroRpc('nome_repetido', 'Já existe cliente com esse nome'))
    digitar('Nome', 'Rafael Coelho Nunes')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('Já existe cliente com esse nome')).toBeInTheDocument()
    expect(campo('Nome')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('heading', { name: 'Editar cliente' })).toBeInTheDocument()

    rpc.salvarCliente.mockRejectedValueOnce(new ErroRpc('documento_repetido', 'Já existe cliente com esse documento'))
    digitar('Nome', 'Mariana Albuquerque')
    fireEvent.click(botao('Salvar alterações'))
    expect(await screen.findByText('Já existe cliente com esse documento')).toBeInTheDocument()
    expect(campo('CPF ou CNPJ')).toHaveAttribute('aria-invalid', 'true')
  })

  test('CL-04 · a máscara acompanha a digitação do CPF, do CNPJ, do telefone e da data', async () => {
    abrir('novo')
    await screen.findByRole('heading', { name: 'Novo cliente' })
    digitar('CPF ou CNPJ', '12345678909')
    expect(campo('CPF ou CNPJ')).toHaveValue('123.456.789-09')
    digitar('CPF ou CNPJ', '12345678000195')
    expect(campo('CPF ou CNPJ')).toHaveValue('12.345.678/0001-95')
    digitar('Telefone ou WhatsApp', '87988412207')
    expect(campo('Telefone ou WhatsApp')).toHaveValue('(87) 98841-2207')
    digitar('Nascimento', '27111994')
    expect(campo('Nascimento')).toHaveValue('27/11/1994')
  })
})

describe('CL-04 · H05 salvar e descartar', () => {
  test('CL-04 · salvar manda todos os campos ao banco (p_id e p_dados) e volta à lista com o cliente escolhido', async () => {
    const { rotaAtual } = abrir()
    await esperarCadastro()
    digitar('Cidade', 'Juazeiro')
    fireEvent.change(campo('Estado'), { target: { value: 'BA' } })
    fireEvent.click(screen.getByRole('switch', { name: /Bloquear vendas/ }))
    expect(screen.getByText('Alterações não salvas')).toBeInTheDocument()
    fireEvent.click(botao('Salvar alterações'))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rpc.salvarCliente).toHaveBeenCalledWith({
      p_id: ID_MARIANA,
      p_dados: {
        nome: 'Mariana Albuquerque',
        documento: '12345678909',
        nascimento: '1994-11-27',
        telefone: '87988412207',
        email: 'mariana.alb@gmail.com',
        cidade: 'Juazeiro',
        uf: 'BA',
        aceita_ofertas: true,
        sempre_vip: true,
        bloqueado: true,
        observacao: 'Prefere seda brown. Avisar quando chegar Zomo Love 66',
      },
    })
    expect(rotaAtual()).toBe(`/host/clientes?c=${ID_MARIANA}`)
    expect(screen.queryByRole('dialog')).toBeNull() // salvou: não pergunta "Descartar alterações?"
  })

  test('CL-04 · cliente novo: salvar manda p_id nulo e abre a lista no cliente criado', async () => {
    rpc.salvarCliente.mockResolvedValue('00000000-0000-4000-8000-000000000999')
    const { rotaAtual } = abrir('novo')
    await screen.findByRole('heading', { name: 'Novo cliente' })
    digitar('Nome', 'Bruno Cavalcanti')
    digitar('Telefone ou WhatsApp', '87981230000')
    fireEvent.click(botao('Salvar cliente'))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rpc.salvarCliente).toHaveBeenCalledWith({
      p_id: null,
      p_dados: expect.objectContaining({ nome: 'Bruno Cavalcanti', telefone: '87981230000', documento: '', nascimento: '', uf: 'BA', sempre_vip: false, bloqueado: false }),
    })
    expect(rotaAtual()).toBe('/host/clientes?c=00000000-0000-4000-8000-000000000999')
  })

  test('CL-04 · sem alterações, Cancelar e a seta voltam direto, sem perguntar', async () => {
    const { rotaAtual } = abrir()
    await esperarCadastro()
    fireEvent.click(botao('Cancelar'))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rotaAtual()).toBe(`/host/clientes?c=${ID_MARIANA}`)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('CL-04 · com alterações, Cancelar pergunta "Descartar alterações?": continuar editando mantém, descartar sai', async () => {
    abrir()
    await esperarCadastro()
    digitar('Nome', 'Mariana A. Souza')
    fireEvent.click(botao('Cancelar'))
    const j = await screen.findByRole('dialog', { name: 'Confirmar' })
    expect(j).toHaveTextContent('Descartar alterações?')
    fireEvent.click(within(j).getByRole('button', { name: /Continuar editando/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(campo('Nome')).toHaveValue('Mariana A. Souza')
    fireEvent.click(botao('Cancelar'))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Descartar/ }))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rpc.salvarCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · Esc com alterações pergunta; sem alterações volta', async () => {
    const primeira = abrir()
    await esperarCadastro()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    primeira.unmount()

    abrir()
    await esperarCadastro()
    digitar('E-mail', 'outro@exemplo.com')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(await screen.findByRole('dialog', { name: 'Confirmar' })).toHaveTextContent('Descartar alterações?')
  })

  test('CL-04 · sair por outro caminho (menu, voltar do navegador) com alterações também pergunta', async () => {
    const { roteador, rotaAtual } = abrir()
    await esperarCadastro()
    digitar('Cidade', 'Lagoa Grande')
    await act(async () => {
      void roteador.navigate('/host/outra')
    })
    const j = await screen.findByRole('dialog', { name: 'Confirmar' })
    expect(rotaAtual()).toBe(`/host/clientes/${ID_MARIANA}`)
    fireEvent.click(within(j).getByRole('button', { name: /Descartar/ }))
    await screen.findByRole('heading', { name: 'Outra tela' })
  })

  test('CL-04 · desfazer a mudança à mão tira o aviso "Alterações não salvas"', async () => {
    abrir()
    await esperarCadastro()
    digitar('Cidade', 'Outra')
    expect(screen.getByText('Alterações não salvas')).toBeInTheDocument()
    digitar('Cidade', 'Petrolina')
    expect(screen.queryByText('Alterações não salvas')).toBeNull()
  })
})

describe('CL-05 · H05 Ajustar crédito (senha do administrador)', () => {
  const abrirAjuste = async () => {
    abrir()
    await esperarCadastro()
    await screen.findByRole('table', { name: 'Movimentos do crédito' })
    fireEvent.click(botao('Ajustar crédito'))
    return await screen.findByRole('dialog', { name: 'Ajustar crédito' })
  }
  const confirmar = (j: HTMLElement) => fireEvent.click(within(j).getByRole('button', { name: 'Confirmar ajuste' }))

  test('CL-05 · motivo é obrigatório e o valor precisa ser maior que zero: nada vai ao banco', async () => {
    const j = await abrirAjuste()
    confirmar(j)
    expect(await within(j).findByText('Informe o motivo')).toBeInTheDocument()
    expect(within(j).getByText('Informe um valor maior que zero')).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '0' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'x' } })
    confirmar(j)
    expect(await within(j).findByText('Informe um valor maior que zero')).toBeInTheDocument()
    expect(rpc.ajustarCreditoCliente).not.toHaveBeenCalled()
  })

  test('CL-05 · não deixa retirar mais do que o saldo (R$ 42,00)', async () => {
    const j = await abrirAjuste()
    fireEvent.click(within(j).getByRole('radio', { name: 'Retirar' }))
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '42,01' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Correção' } })
    confirmar(j)
    expect(await within(j).findByText(/Não dá para retirar mais do que o saldo \(R\$\s42,00\)/)).toBeInTheDocument()
    expect(rpc.ajustarCreditoCliente).not.toHaveBeenCalled()
  })

  test('CL-05 · Adicionar com motivo grava no banco, sem mexer no caixa, e relê saldo e movimentos', async () => {
    const j = await abrirAjuste()
    expect(j).toHaveTextContent('R$ 42,00')
    expect(j).toHaveTextContent('não mexe no caixa')
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '30,50' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Cortesia da loja' } })
    rpc.fichaCliente.mockResolvedValue({ ...FICHA_MARIANA, credito_saldo: 72.5 })
    fireEvent.click(within(j).getByRole('button', { name: 'Confirmar ajuste' }))
    await waitFor(() => expect(rpc.ajustarCreditoCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_tipo: 'adicionar', p_valor: 30.5, p_motivo: 'Cortesia da loja' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ajustar crédito' })).toBeNull())
    await waitFor(() => expect(screen.getByRole('region', { name: 'Crédito do cliente' })).toHaveTextContent('SaldoR$ 72,50'))
    expect(rpc.creditosCliente.mock.calls.length).toBeGreaterThan(1)
  })

  test('CL-05 · Retirar manda p_tipo retirar com o valor positivo', async () => {
    const j = await abrirAjuste()
    fireEvent.click(within(j).getByRole('radio', { name: 'Retirar' }))
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '10' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Lançado em duplicidade' } })
    confirmar(j)
    await waitFor(() => expect(rpc.ajustarCreditoCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_tipo: 'retirar', p_valor: 10, p_motivo: 'Lançado em duplicidade' }))
  })

  test('CL-05 · sem a permissão o banco pede a senha do administrador e repete a gravação com o token', async () => {
    comoGerente()
    rpc.ajustarCreditoCliente.mockImplementation(pedeSenha('clientes.credito_ajustar', () => 'mov-1'))
    const j = await abrirAjuste()
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '15' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Cortesia' } })
    confirmar(j)
    await digitarSenha()
    await waitFor(() => expect(rpc.ajustarCreditoCliente).toHaveBeenCalledTimes(2))
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'clientes.credito_ajustar', p_autorizador_id: 'u-lucas', p_senha: '1234' }))
    expect(rpc.ajustarCreditoCliente.mock.calls[1][0]).toMatchObject({ p_tipo: 'adicionar', p_valor: 15, p_token: 'token-1' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ajustar crédito' })).toBeNull())
  })

  test('CL-05 · senha errada: a janela da senha fica, nada é gravado', async () => {
    comoGerente()
    rpc.ajustarCreditoCliente.mockImplementation(pedeSenha('clientes.credito_ajustar'))
    rpc.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    const j = await abrirAjuste()
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '15' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Cortesia' } })
    confirmar(j)
    const senha = await digitarSenha('0000')
    expect(await within(senha).findByText('Senha incorreta')).toBeInTheDocument()
    expect(rpc.ajustarCreditoCliente).toHaveBeenCalledTimes(1) // só a tentativa sem token, que o banco recusou
  })

  test('CL-05 · recusa do banco (saldo insuficiente) aparece na janela, que continua aberta', async () => {
    rpc.ajustarCreditoCliente.mockRejectedValue(new ErroRpc('credito_insuficiente', 'Não dá para retirar mais do que o saldo (R$ 12,00)'))
    const j = await abrirAjuste()
    fireEvent.click(within(j).getByRole('radio', { name: 'Retirar' }))
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '20' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Ajuste' } })
    confirmar(j)
    expect(await within(j).findByText('Não dá para retirar mais do que o saldo (R$ 12,00)')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Ajustar crédito' })).toBeInTheDocument()
  })

  test('CL-05 · Esc na janela da senha cancela sem gravar e sem mostrar erro', async () => {
    comoGerente()
    rpc.ajustarCreditoCliente.mockImplementation(pedeSenha('clientes.credito_ajustar'))
    const j = await abrirAjuste()
    fireEvent.change(within(j).getByLabelText('Valor (R$)'), { target: { value: '15' } })
    fireEvent.change(within(j).getByLabelText('Motivo'), { target: { value: 'Cortesia' } })
    confirmar(j)
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.keyDown(senha, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Senha do administrador' })).toBeNull())
    expect(within(screen.getByRole('dialog', { name: 'Ajustar crédito' })).queryByRole('alert')).toBeNull()
    expect(rpc.ajustarCreditoCliente).toHaveBeenCalledTimes(1)
  })
})

describe('CL-04 · H05 Alterar limite e bloqueio a prazo (senha do administrador)', () => {
  const abrirLimite = async () => {
    abrir()
    await esperarCadastro()
    await screen.findByRole('table', { name: 'Parcelas' })
    fireEvent.click(botao('Alterar limite e bloqueio'))
    return await screen.findByRole('dialog', { name: 'Alterar limite e bloqueio' })
  }

  test('CL-04 · a janela traz o limite de hoje; salvar manda limite e bloqueio ao banco e relê o cartão', async () => {
    const j = await abrirLimite()
    expect(within(j).getByLabelText('Limite a prazo (R$)')).toHaveValue('500')
    expect(j).toHaveTextContent('Em aberto hoje: R$ 214,00')
    fireEvent.change(within(j).getByLabelText('Limite a prazo (R$)'), { target: { value: '800,00' } })
    fireEvent.click(within(j).getByRole('switch', { name: /Bloquear vendas a prazo/ }))
    rpc.fichaCliente.mockResolvedValue({ ...FICHA_MARIANA, prazo: { ...FICHA_MARIANA.prazo, limite: 800, disponivel: 586, bloqueado: true } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(rpc.alterarLimitePrazo).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_limite: 800, p_bloqueado: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Alterar limite e bloqueio' })).toBeNull())
    const cartao = screen.getByRole('region', { name: 'Venda a prazo' })
    await waitFor(() => expect(cartao).toHaveTextContent('LimiteR$ 800,00'))
    expect(cartao).toHaveTextContent('DisponívelR$ 586,00')
    expect(cartao).toHaveTextContent('Bloqueado a prazo')
  })

  test('CL-04 · limite abaixo do que já deve é aceito e o aviso do banco aparece no cartão', async () => {
    rpc.alterarLimitePrazo.mockResolvedValue('Limite abaixo do que o cliente já deve (R$ 214,00)')
    const j = await abrirLimite()
    fireEvent.change(within(j).getByLabelText('Limite a prazo (R$)'), { target: { value: '100' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Limite abaixo do que o cliente já deve (R$ 214,00)')).toBeInTheDocument()
    expect(rpc.alterarLimitePrazo).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_limite: 100, p_bloqueado: false })
  })

  test('CL-04 · limite vazio ou negativo não vai ao banco', async () => {
    const j = await abrirLimite()
    fireEvent.change(within(j).getByLabelText('Limite a prazo (R$)'), { target: { value: '-5' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await within(j).findByText(/Informe o limite/)).toBeInTheDocument()
    expect(rpc.alterarLimitePrazo).not.toHaveBeenCalled()
  })

  test('CL-04 · sem a permissão o banco pede a senha do administrador e a gravação repete com o token', async () => {
    comoGerente()
    rpc.alterarLimitePrazo.mockImplementation(pedeSenha('clientes.limite_prazo', () => null))
    const j = await abrirLimite()
    fireEvent.change(within(j).getByLabelText('Limite a prazo (R$)'), { target: { value: '700' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    await digitarSenha()
    await waitFor(() => expect(rpc.alterarLimitePrazo).toHaveBeenCalledTimes(2))
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'clientes.limite_prazo' }))
    expect(rpc.alterarLimitePrazo.mock.calls[1][0]).toMatchObject({ p_limite: 700, p_bloqueado: false, p_token: 'token-1' })
  })
})

describe('CL-04 · H05 Excluir cliente', () => {
  const abrirExclusao = async (ficha = FICHA_SEM_DIVIDA) => {
    rpc.fichaCliente.mockResolvedValue(ficha)
    abrir()
    await esperarCadastro()
    fireEvent.click(botao('Excluir cliente'))
    return await screen.findByRole('dialog', { name: 'Excluir cliente' })
  }
  const motivo = (j: HTMLElement, rotulo: string) => fireEvent.click(within(j).getByRole('radio', { name: rotulo }))

  test('CL-04 · é preciso escolher o motivo; "Outro" exige descrição', async () => {
    const j = await abrirExclusao()
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    expect(await within(j).findByText('Escolha o motivo')).toBeInTheDocument()
    motivo(j, 'Outro')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    expect(await within(j).findByText('Descreva o motivo')).toBeInTheDocument()
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
    expect(within(j).getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? r.closest('label')?.textContent)).toEqual([
      'Cadastro duplicado',
      'Cliente pediu a exclusão',
      'Cadastro com erro',
      'Outro',
    ])
  })

  test('CL-04 · cliente com parcela em aberto não exclui: aviso e Continuar desligado', async () => {
    const j = await abrirExclusao(FICHA_MARIANA)
    expect(within(j).getByText('Cliente com parcelas em aberto não pode ser excluído')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · recusa do banco por parcela em aberto (ficha velha) aparece na janela', async () => {
    rpc.excluirCliente.mockRejectedValue(new ErroRpc('cliente_com_parcelas', 'Cliente com parcelas em aberto não pode ser excluído'))
    const j = await abrirExclusao()
    motivo(j, 'Cadastro com erro')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByRole('dialog', { name: 'Confirmar exclusão' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, excluir' }))
    expect(await screen.findByText('Cliente com parcelas em aberto não pode ser excluído')).toBeInTheDocument()
  })

  test('CL-04 · "Deseja mesmo excluir o cadastro de…?" vem com "Não, manter cadastro" já selecionado; Não não apaga nada', async () => {
    const j = await abrirExclusao()
    motivo(j, 'Cadastro duplicado')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    const pergunta = await screen.findByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
    const dialogo = pergunta.closest('[role="dialog"]') as HTMLElement
    expect(dialogo).toHaveTextContent('não poderão ser recuperados')
    expect(within(dialogo).getByRole('button', { name: /Não, manter cadastro/ })).toHaveFocus()
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
    fireEvent.click(within(dialogo).getByRole('button', { name: /Não, manter cadastro/ }))
    await waitFor(() => expect(screen.queryByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')).toBeNull())
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull() // manter o cadastro não é erro
  })

  test('CL-04 · N e Esc na pergunta mantêm o cadastro; só "Sim, excluir" apaga', async () => {
    const j = await abrirExclusao()
    motivo(j, 'Cadastro duplicado')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
    fireEvent.keyDown(document.body, { key: 'n' })
    await waitFor(() => expect(screen.queryByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')).toBeNull())
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Excluir cliente' })).getByRole('button', { name: 'Continuar' }))
    const q = await screen.findByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
    fireEvent.keyDown(q.closest('[role="dialog"]')!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')).toBeNull())
    expect(rpc.excluirCliente).not.toHaveBeenCalled()
  })

  test('CL-04 · administrador: Sim, excluir grava com motivo e descrição, sem senha, e volta à lista', async () => {
    rpc.fichaCliente.mockResolvedValue(FICHA_SEM_DIVIDA)
    const { rotaAtual } = abrir()
    await esperarCadastro()
    fireEvent.click(botao('Excluir cliente'))
    const j = await screen.findByRole('dialog', { name: 'Excluir cliente' })
    motivo(j, 'Outro')
    fireEvent.change(within(j).getByLabelText('Descrição do motivo'), { target: { value: 'Pediu por telefone' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, excluir' }))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rpc.excluirCliente).toHaveBeenCalledTimes(1)
    expect(rpc.excluirCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA, p_motivo: 'outro', p_descricao: 'Pediu por telefone' })
    expect(rpc.autorizar).not.toHaveBeenCalled()
    expect(rotaAtual()).toBe('/host/clientes')
  })

  test('CL-04 · quem não tem clientes.excluir: motivo, senha do administrador e só então a pergunta; grava com o token', async () => {
    comoGerente()
    rpc.excluirCliente.mockImplementation(pedeSenha('clientes.excluir', () => 'excl-1'))
    const j = await abrirExclusao()
    motivo(j, 'Cliente pediu a exclusão')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    await digitarSenha()
    const q = await screen.findByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
    expect(rpc.excluirCliente).toHaveBeenCalledTimes(1) // só a tentativa sem token, que o banco recusou
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'clientes.excluir', p_autorizador_id: 'u-lucas', p_senha: '1234' }))
    fireEvent.click(within(q.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Sim, excluir' }))
    await screen.findByRole('heading', { name: 'Lista de clientes' })
    expect(rpc.excluirCliente).toHaveBeenCalledTimes(2)
    expect(rpc.excluirCliente.mock.calls[1][0]).toMatchObject({ p_cliente_id: ID_MARIANA, p_motivo: 'cliente_pediu', p_token: 'token-1' })
  })

  test('CL-04 · senha errada: nada é apagado e a pergunta nem aparece', async () => {
    comoGerente()
    rpc.excluirCliente.mockImplementation(pedeSenha('clientes.excluir'))
    rpc.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    const j = await abrirExclusao()
    motivo(j, 'Cadastro duplicado')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    const senha = await digitarSenha('0000')
    expect(await within(senha).findByText('Senha incorreta')).toBeInTheDocument()
    expect(screen.queryByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')).toBeNull()
    expect(rpc.excluirCliente).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('heading', { name: 'Lista de clientes' })).toBeNull()
  })

  test('CL-04 · senha certa mas "Não, manter cadastro": nada é gravado e a tela fica', async () => {
    comoGerente()
    rpc.excluirCliente.mockImplementation(pedeSenha('clientes.excluir', () => 'excl-1'))
    const j = await abrirExclusao()
    motivo(j, 'Cadastro duplicado')
    fireEvent.click(within(j).getByRole('button', { name: 'Continuar' }))
    await digitarSenha()
    const q = await screen.findByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
    fireEvent.click(within(q.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: /Não, manter cadastro/ }))
    await waitFor(() => expect(screen.queryByText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')).toBeNull())
    expect(rpc.excluirCliente).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Editar cliente' })).toBeInTheDocument()
  })
})

describe('CL-04 · H05 · regras de tela', () => {
  test('CL-04 · validar confere nome, documento, telefone, e-mail e nascimento', () => {
    const ok = { ...FORMULARIO_NOVO, nome: 'Ana', telefone: '(87) 98841-2207' }
    expect(validar(ok, HOJE)).toEqual({})
    expect(validar({ ...ok, nome: ' ' }, HOJE).nome).toBe('Informe o nome')
    expect(validar({ ...ok, email: 'a@b' }, HOJE).email).toBe('E-mail inválido')
    expect(validar({ ...ok, email: 'a@b.co' }, HOJE)).toEqual({})
    expect(validar({ ...ok, telefone: '(87) 9884' }, HOJE).telefone).toBe('Telefone com DDD')
    expect(validar({ ...ok, telefone: '', documento: '' }, HOJE).documento).toBe('Informe o documento ou o telefone com DDD')
    expect(validar({ ...ok, documento: '123.456.789-09' }, HOJE)).toEqual({})
    expect(validar({ ...ok, documento: '111.111.111-11' }, HOJE).documento).toBe('CPF com dígito errado')
    expect(validar({ ...ok, documento: '11.222.333/0001-81' }, HOJE)).toEqual({})
    expect(validar({ ...ok, nascimento: '23/11/2026' }, HOJE)).toEqual({})
    expect(validar({ ...ok, nascimento: '24/11/2026' }, HOJE).nascimento).toBeTruthy()
    expect(validar({ ...ok, nascimento: '30/02/2000' }, HOJE).nascimento).toBe('Data no formato dd/mm/aaaa')
    expect(validar({ ...ok, nascimento: '01/01/2030' }, null)).toEqual({}) // sem a data do servidor, o banco confere
  })

  test('CL-04 · deFicha, mudou e paraDados: espaços nas pontas não contam como mudança e os dados saem limpos', () => {
    const f = deFicha(FICHA_MARIANA)
    expect(f).toMatchObject({ documento: '123.456.789-09', nascimento: '27/11/1994', telefone: '(87) 98841-2207', uf: 'PE', sempreVip: true })
    expect(mudou(f, { ...f, nome: `${f.nome} ` })).toBe(false)
    expect(mudou(f, { ...f, documento: '12345678909' })).toBe(false) // mesma coisa sem a máscara
    expect(mudou(f, { ...f, bloqueado: true })).toBe(true)
    expect(paraDados({ ...f, nome: ' Mariana ', observacao: '  ' })).toMatchObject({ nome: 'Mariana', documento: '12345678909', nascimento: '1994-11-27', telefone: '87988412207', observacao: '' })
    expect(deFicha({ ...FICHA_MARIANA, documento: null, nascimento: null, telefone: null, email: null, cidade: null, uf: null, observacao: null })).toMatchObject({ documento: '', nascimento: '', telefone: '', email: '', uf: '' })
  })

  test('CL-04 · hoje do servidor no fuso da loja; lerValor; rótulos; caminho de volta', () => {
    expect(dataDeHoje('2026-11-24T14:40:00-03:00')).toBe('2026-11-24')
    expect(dataDeHoje('2026-12-01T02:30:00Z')).toBe('2026-11-30') // 23:30 de 30/11 em Recife
    expect(dataDeHoje(null)).toBeNull()
    expect(lerValor('1.234,56')).toBe(1234.56)
    expect(lerValor('50')).toBe(50)
    expect(lerValor('0,5')).toBe(0.5)
    expect(lerValor('')).toBeNull()
    expect(lerValor('-3')).toBeNull()
    expect(lerValor('1,234')).toBeNull()
    expect(rotuloVenda('dav', 4433)).toBe('DAV 004433')
    expect(rotuloVenda('nfce', 331)).toBe('NFC-e 000.331')
    expect(voltarParaLista('abc')).toBe('/host/clientes?c=abc')
    expect(voltarParaLista('novo')).toBe('/host/clientes')
    expect(voltarParaLista(null)).toBe('/host/clientes')
  })

  test('CL-04 · situação da parcela: paga, vencida, em aberto e venda cancelada', () => {
    expect(situacaoDaParcela({ situacao: 'quitado', dias_atraso: 0, venda_cancelada: false })).toEqual({ rotulo: 'Paga', tom: 'positivo' })
    expect(situacaoDaParcela({ situacao: 'aberto', dias_atraso: 3, venda_cancelada: false })).toEqual({ rotulo: 'Vencida', tom: 'erro' })
    expect(situacaoDaParcela({ situacao: 'aberto', dias_atraso: 0, venda_cancelada: false })).toEqual({ rotulo: 'Em aberto', tom: 'positivo' })
    expect(situacaoDaParcela({ situacao: 'aberto', dias_atraso: 9, venda_cancelada: true })).toEqual({ rotulo: 'Venda cancelada', tom: 'apagado' })
  })
})
