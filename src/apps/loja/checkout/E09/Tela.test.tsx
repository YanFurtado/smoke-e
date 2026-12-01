import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '@/apps/loja/_moldura/armazenamento'
import { CHAVE_ATRIBUICAO } from '@/apps/loja/vitrine/E15'
import * as rpc from '@/lib/rpc'
import { rpcLojaExemplo } from '@/apps/loja/_moldura/exemplos-rpc'
import { chaveRascunho, CHAVE_CLIENTE_SALVO, lerRascunho } from '../_comum/rascunho'
import rota from './rota'

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  // dados completos da moldura (lojas, categorias, catálogo); o teste só troca o que precisa
  return { ...real, ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo, lojaCatalogo: vi.fn() }
})

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'papelito', nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: 'lion', nome: 'Lion Rolling Circus KS Alfafa', preco: 9, quantidade: 1 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
  { produtoId: 'piteira', nome: 'Piteira de vidro 6 mm', preco: 25, quantidade: 1 },
]
const PRECO: Record<string, number> = { zomo: 5, papelito: 7, lion: 9, macarico: 45, piteira: 25 }
const linha = (id: string, marca: string, promo: boolean) =>
  ({ id, marca, preco: PRECO[id], promocao_3por2: promo, disponivel: 10 }) as unknown as Awaited<ReturnType<typeof rpc.lojaCatalogo>>[number]
const CATALOGO = [linha('zomo', 'Zomo', true), linha('papelito', 'Papelito', true), linha('lion', 'Lion', true), linha('macarico', 'Smoking', false), linha('piteira', 'Squadafum', false)]

function preparar(carrinho: unknown[] = CARRINHO) {
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
  localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  localStorage.setItem(CHAVES.carrinho('pnz'), JSON.stringify(carrinho))
}

async function abrir() {
  const r = renderApp('/loja/pnz/checkout')
  await screen.findByRole('heading', { level: 1, name: /Finalizar pedido/i }, { timeout: 4000 })
  return r
}

const campo = (nome: RegExp | string) => screen.getByLabelText(nome)
function preencher(nome: string, whatsapp: string, nascimento: string) {
  fireEvent.change(campo('Nome completo'), { target: { value: nome } })
  fireEvent.change(campo('WhatsApp'), { target: { value: whatsapp } })
  fireEvent.change(campo('Data de nascimento'), { target: { value: nascimento } })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(rpc.lojaCatalogo).mockReset().mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? CATALOGO : rpcLojaExemplo.lojaCatalogo(a)))
})

describe('E09 · Checkout · dados', () => {
  test('E09 · rota /loja/<sigla>/checkout, pública', () => {
    expect(rota.app).toBe('loja')
    expect(rota.caminho).toBe(':sigla/checkout')
    expect(rota.permissao).toBeUndefined()
  })

  test('E09 · resumo da loja PNZ com 3 por 2 e Pix: total R$ 86,45', async () => {
    // a resposta do catálogo só chega quando o teste mandar: nada depende de quanto tempo a máquina leva
    let responder: (linhas: typeof CATALOGO) => void = () => {}
    vi.mocked(rpc.lojaCatalogo).mockImplementation(() => new Promise((ok) => (responder = ok)))
    preparar()
    await abrir()
    const resumo = await screen.findByRole('complementary', { name: 'Resumo do pedido · loja PNZ' })
    await waitFor(() => expect(rpc.lojaCatalogo).toHaveBeenCalledWith({ p_loja: 'PNZ', p_ids: expect.arrayContaining(['zomo', 'piteira']) }))
    expect(resumo).toHaveAttribute('aria-busy', 'true')
    expect(within(resumo).getByText('6 itens')).toBeInTheDocument()
    expect(within(resumo).getAllByRole('listitem')).toHaveLength(5)

    act(() => responder(CATALOGO))
    await waitFor(() => expect(resumo).toHaveAttribute('aria-busy', 'false'))
    expect(await within(resumo).findByText('R$ 86,45')).toBeInTheDocument()
    expect(within(resumo).getByText('Promoção 3 por 2')).toBeInTheDocument()
    expect(within(resumo).getByText('-R$ 5,00')).toBeInTheDocument()
    expect(within(resumo).getByText('-R$ 4,55')).toBeInTheDocument()
  })

  test('E09 · sem resposta do catálogo: resumo sem promoção e com aviso', async () => {
    vi.mocked(rpc.lojaCatalogo).mockRejectedValue(new Error('rede'))
    preparar()
    await abrir()
    const resumo = screen.getByRole('complementary')
    expect(await within(resumo).findByRole('note')).toHaveTextContent('Os descontos são confirmados no fim do pedido.')
    expect(within(resumo).queryByText('Promoção 3 por 2')).not.toBeInTheDocument()
  })

  test('E09 · etapas 2 e 3 fechadas até preencher os dados', async () => {
    preparar()
    await abrir()
    expect(screen.getByRole('region', { name: '2. Entrega ou retirada' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('region', { name: '3. Pagamento' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(screen.getByRole('list', { name: 'Etapas do pedido' })).getByText('Seus dados').closest('li')).toHaveAttribute('aria-current', 'step')
  })

  test('E09 · Continuar com tudo vazio mostra os três erros e foca o nome', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Digite nome e sobrenome.')).toBeInTheDocument()
    expect(screen.getByText('Digite o WhatsApp com DDD.')).toBeInTheDocument()
    expect(screen.getByText('Use o formato dd/mm/aaaa.')).toBeInTheDocument()
    expect(campo('Nome completo')).toHaveFocus()
    expect(campo('Nome completo')).toHaveAttribute('aria-invalid', 'true')
    expect(rotaAtual()).toBe('/loja/pnz/checkout')
  })

  test('E09 · menor de 18 anos não passa', async () => {
    preparar()
    await abrir()
    const ano = new Date().getFullYear() - 17
    preencher('Mariana Albuquerque', '87988412207', `0101${ano}`)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('A compra é permitida apenas para maiores de 18 anos.')).toBeInTheDocument()
    expect(campo('Data de nascimento')).toHaveFocus()
  })

  test('E09 · máscaras: WhatsApp (87) 98841-2207 e data 27/11/1994', async () => {
    preparar()
    await abrir()
    preencher('Mariana Albuquerque', '87988412207', '27111994')
    expect(campo('WhatsApp')).toHaveValue('(87) 98841-2207')
    expect(campo('Data de nascimento')).toHaveValue('27/11/1994')
  })

  test('E09 · dados certos gravam o rascunho e abrem a entrega (E10)', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    preencher('  Mariana   Albuquerque ', '87988412207', '27111994')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout/entrega'))
    const r = lerRascunho('pnz')!
    expect(r.cliente).toEqual({ nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' })
    expect(r.etapas.dados).toBe(true)
    expect(r.uuidLocal).toMatch(/^[0-9a-f-]{36}$/)
    expect(localStorage.getItem(CHAVE_CLIENTE_SALVO)).toBeNull() // nada de dado pessoal guardado sem pedido feito
  })

  test('E09 · Enter no último campo também continua', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    preencher('Mariana Albuquerque', '87988412207', '27111994')
    fireEvent.submit(campo('Data de nascimento').closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout/entrega'))
  })

  test('E09 · voltar ao checkout retoma o que foi digitado e o mesmo uuid do pedido', async () => {
    preparar()
    const primeiro = await abrir()
    preencher('Mariana Albuquerque', '87988', '')
    const uuid = lerRascunho('pnz')!.uuidLocal
    primeiro.unmount()
    await abrir()
    expect(campo('Nome completo')).toHaveValue('Mariana Albuquerque')
    expect(campo('WhatsApp')).toHaveValue('(87) 988')
    expect(lerRascunho('pnz')!.uuidLocal).toBe(uuid)
    expect(lerRascunho('pnz')!.etapas.dados).toBe(false)
  })

  test('E09 · preenche com o cliente de uma compra anterior neste aparelho', async () => {
    localStorage.setItem(CHAVE_CLIENTE_SALVO, JSON.stringify({ nome: 'João Lima', whatsapp: '77999879210', nascimento: '10/05/1990' }))
    preparar()
    await abrir()
    expect(campo('Nome completo')).toHaveValue('João Lima')
    expect(campo('WhatsApp')).toHaveValue('(77) 99987-9210')
  })

  test('E09 · colaborador do link vai no resumo e no rascunho', async () => {
    preparar()
    localStorage.setItem(CHAVE_ATRIBUICAO, JSON.stringify({ id: 'c1', nome: 'Carla', sigla: 'pnz', em: new Date().toISOString() }))
    await abrir()
    expect(within(screen.getByRole('complementary')).getByText('Carla')).toBeInTheDocument()
    await waitFor(() => expect(lerRascunho('pnz')!.colaborador).toEqual({ id: 'c1', nome: 'Carla' }))
  })

  test('E09 · carrinho vazio pede para escolher produtos', async () => {
    preparar([])
    renderApp('/loja/pnz/checkout')
    expect(await screen.findByRole('heading', { level: 1, name: /Carrinho vazio/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver produtos' })).toHaveAttribute('href', '/loja/pnz')
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })

  test('E09 · Esc volta para a loja e o rascunho fica', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    preencher('Mariana Albuquerque', '', '')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
    expect(JSON.parse(sessionStorage.getItem(chaveRascunho('pnz'))!).cliente.nome).toBe('Mariana Albuquerque')
  })

  test('E09 · "Voltar para a loja" leva à vitrine', async () => {
    preparar()
    await abrir()
    expect(screen.getByRole('link', { name: 'Voltar para a loja' })).toHaveAttribute('href', '/loja/pnz')
  })
})
