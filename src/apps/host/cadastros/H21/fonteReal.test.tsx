// H21 · o que a fonte real manda ao banco (a tela inteira com a fonte de verdade, só o Supabase e as RPCs são falsos).
import { fireEvent, screen, within } from '@testing-library/react'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { fornecedoresExemplo } from './memoria'
import { fonteReal, usarFonteH21 } from './fonte'
import { formVazio } from './regras'
import Tela from './Tela'

const salvarFornecedor = vi.fn(async (_a: unknown) => 'f4')
const excluirFornecedor = vi.fn(async (_a: unknown) => undefined)

vi.mock('@/lib/rpc', async (original) => ({
  ...(await original<typeof import('@/lib/rpc')>()),
  salvarFornecedor: (a: unknown) => salvarFornecedor(a),
  excluirFornecedor: (a: unknown) => excluirFornecedor(a),
}))

vi.mock('@/lib/supabase/cliente', () => {
  const fornecedores = [
    { id: 'f4', razao_social: 'Vale Fumo Distribuidora ME', cnpj: '45678901000175', contato: 'Joelma', telefone: '8738621450', email: 'joelma@valefumo.com.br', cidade: 'Petrolina', uf: 'PE' },
    { id: 'f1', razao_social: 'Zomo Distribuidora de Tabacaria Ltda', cnpj: '12345678000195', contato: 'Rogério', telefone: null, email: null, cidade: 'São Paulo', uf: 'SP' },
  ]
  return {
    supabase: {
      from: (tabela: string) => ({
        select: () => ({
          is: () => ({ order: async () => ({ data: tabela === 'fornecedores' ? fornecedores : [], error: null }) }),
          eq: async () => ({ count: 38, error: null }),
        }),
      }),
    },
  }
})

beforeEach(() => {
  salvarFornecedor.mockClear()
  excluirFornecedor.mockClear()
  usarFonteH21(fonteReal)
  definirSessaoTeste({ permissoes: ['host.acessar', 'fornecedores.editar'] })
})
afterEach(() => usarFonteH21())

const painel = () => screen.getByRole('complementary')

describe('RT-05 · H21 fonte real', () => {
  it('RT-05 · Salvar manda ao salvar_fornecedor o id e os dados limpos: CNPJ e telefone só com dígitos, vazio como null', async () => {
    renderComRoteador(<Tela />, { url: '/host/fornecedores' })
    await screen.findByText('2 fornecedores')
    const p = painel()
    expect(await within(p).findByLabelText('Razão social')).toHaveValue('Vale Fumo Distribuidora ME')
    expect(within(p).getByLabelText('CNPJ')).toHaveValue('45.678.901/0001-75')
    fireEvent.change(within(p).getByLabelText('Contato'), { target: { value: '  Joelma Souza ' } })
    fireEvent.change(within(p).getByLabelText('Telefone'), { target: { value: '87999991450' } })
    fireEvent.change(within(p).getByLabelText('E-mail'), { target: { value: '' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    await screen.findByText('Fornecedor salvo')
    expect(salvarFornecedor).toHaveBeenCalledTimes(1)
    expect(salvarFornecedor).toHaveBeenCalledWith({
      p_id: 'f4',
      p_dados: { razao_social: 'Vale Fumo Distribuidora ME', cnpj: '45678901000175', contato: 'Joelma Souza', telefone: '87999991450', email: null, cidade: 'Petrolina', uf: 'PE' },
    })
  })

  it('RT-05 · Novo fornecedor manda p_id nulo', async () => {
    renderComRoteador(<Tela />, { url: '/host/fornecedores' })
    await screen.findByText('2 fornecedores')
    fireEvent.click(screen.getByRole('button', { name: 'Novo fornecedor' }))
    const p = painel()
    fireEvent.change(within(p).getByLabelText('Razão social'), { target: { value: 'Alfa Tabacos Ltda' } })
    fireEvent.change(within(p).getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.click(within(p).getByRole('button', { name: /Salvar/ }))
    await screen.findByText('Fornecedor criado')
    expect(salvarFornecedor).toHaveBeenCalledWith({ p_id: null, p_dados: { ...formVazioParaBanco(), razao_social: 'Alfa Tabacos Ltda', cnpj: '11222333000181' } })
  })

  it('RT-05 · Excluir manda só o id ao excluir_fornecedor', async () => {
    renderComRoteador(<Tela />, { url: '/host/fornecedores' })
    await screen.findByText('2 fornecedores')
    await within(painel()).findByText('Ligado a 38 produtos')
    fireEvent.click(within(painel()).getByRole('button', { name: 'Excluir' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Excluir fornecedor' })).getByRole('button', { name: /Excluir/ }))
    await screen.findByText('Fornecedor excluído')
    expect(excluirFornecedor).toHaveBeenCalledWith({ p_id: 'f4' })
  })
})

function formVazioParaBanco() {
  const v = formVazio()
  return { razao_social: v.razao_social, cnpj: null, contato: null, telefone: null, email: null, cidade: null, uf: null }
}

void fornecedoresExemplo
