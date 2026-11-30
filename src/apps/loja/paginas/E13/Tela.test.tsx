import { fireEvent, screen, within } from '@testing-library/react'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { renderTela } from '../../../../../tests/unit/utilitarios/render'
import { EVENTO_REVER_COOKIES, PAGINAS } from './conteudo'
import rota from './rota'

const abrir = (url: string) => renderTela(rota, { url })

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

describe('E13 · Páginas institucionais', () => {
  test('E13 · rota /loja/<sigla>/ajuda/<página> é pública', () => {
    expect(rota.app).toBe('loja')
    expect(rota.caminho).toBe(':sigla/ajuda/:pagina?')
    expect(rota.permissao).toBeUndefined()
  })

  test('E13 · trocas mostra os prazos de 7, 30 e 90 dias e as cinco regras', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    expect(await screen.findByRole('heading', { level: 1, name: /Trocas e devoluções/i })).toBeInTheDocument()
    const prazos = screen.getByRole('list', { name: 'Prazos' })
    expect(within(prazos).getByText('7 dias')).toBeInTheDocument()
    expect(within(prazos).getByText('30 dias')).toBeInTheDocument()
    expect(within(prazos).getByText('90 dias')).toBeInTheDocument()
    for (const t of [
      'Arrependimento em compras pelo site',
      'Produto com defeito',
      'Comprou o item errado?',
      'Itens estéreis e de higiene',
      'Como solicitar',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name: t })).toBeInTheDocument()
    }
  })

  test('E13 · "Falar com a loja" abre o WhatsApp da PNZ com a mensagem pronta', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    const chamada = await screen.findByRole('region', { name: 'Precisa trocar ou devolver?' })
    expect(within(chamada).getByText(/Fale com a loja PNZ pelo WhatsApp \(87\) 98825-7595/)).toBeInTheDocument()
    const link = within(chamada).getByRole('link', { name: 'Falar com a loja' })
    const url = new URL(link.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://wa.me/5587988257595')
    expect(url.searchParams.get('text')).toBe('Olá! Preciso trocar ou devolver um produto. Número do pedido: ')
    expect(link).toHaveAttribute('target', '_blank')
  })

  test('E13 · na loja LEM a chamada usa o WhatsApp (77) 99987-9210', async () => {
    abrir('/loja/lem/ajuda/entrega')
    const link = await screen.findByRole('link', { name: 'Falar com a loja' })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5577999879210\?text=/)
    expect(screen.getByText(/Fale com a loja LEM pelo WhatsApp \(77\) 99987-9210/)).toBeInTheDocument()
  })

  test('E13 · sigla desconhecida mostra as duas lojas na chamada', async () => {
    abrir('/loja/xyz/ajuda/termos')
    expect(await screen.findByRole('link', { name: 'Falar com a loja PNZ' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Falar com a loja LEM' })).toBeInTheDocument()
  })

  test('E13 · formas de pagamento sem boleto (P7) e com o aviso do 5% no Pix', async () => {
    abrir('/loja/pnz/ajuda/pagamento')
    await screen.findByRole('heading', { level: 1, name: /Formas de pagamento/i })
    for (const f of ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Carteira digital', 'Dinheiro']) {
      expect(screen.getByRole('heading', { level: 2, name: f })).toBeInTheDocument()
    }
    expect(screen.queryByText(/boleto/i)).not.toBeInTheDocument()
    const bandeiras = screen.getByRole('list', { name: 'Bandeiras aceitas' })
    expect(within(bandeiras).queryByText(/boleto/i)).not.toBeInTheDocument()
    expect(screen.getByText('O desconto de 5% vale só para o Pix e é aplicado automaticamente no checkout.')).toBeInTheDocument()
  })

  test('E13 · regras de promoção trazem o 3 por 2 e o 5% no Pix', async () => {
    abrir('/loja/pnz/ajuda/promocoes')
    expect(await screen.findByRole('heading', { level: 2, name: 'Leve 3, pague 2 em sedas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '5% no Pix' })).toBeInTheDocument()
    expect(screen.getByText(/a de menor valor sai de graça/)).toBeInTheDocument()
  })

  test('E13 · privacidade mantém o texto e marca "revisão jurídica pendente"', async () => {
    abrir('/loja/pnz/ajuda/privacidade')
    expect(await screen.findByRole('note')).toHaveTextContent('Revisão jurídica pendente.')
    expect(screen.getByText(/Lei Geral de Proteção de Dados \(Lei 13\.709\/2018\)/)).toBeInTheDocument()
    expect(screen.getByText(/Não vendemos seus dados/)).toBeInTheDocument()
  })

  test('E13 · só a privacidade leva o aviso de revisão jurídica', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  test('E13 · "Rever minha escolha de cookies" avisa a moldura', async () => {
    const ouvinte = vi.fn()
    window.addEventListener(EVENTO_REVER_COOKIES, ouvinte)
    abrir('/loja/pnz/ajuda/privacidade')
    fireEvent.click(await screen.findByRole('button', { name: 'Rever minha escolha de cookies' }))
    expect(ouvinte).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENTO_REVER_COOKIES, ouvinte)
  })

  test('E13 · quem somos lista as duas lojas com endereço e WhatsApp', async () => {
    abrir('/loja/pnz/ajuda/sobre')
    const lojas = await screen.findByRole('list', { name: 'Nossas lojas' })
    expect(within(lojas).getByText('Smoke House PNZ')).toBeInTheDocument()
    expect(within(lojas).getByText('Smoke House LEM')).toBeInTheDocument()
    expect(within(lojas).getByText(/R\. Joaquim Nabuco, 78/)).toBeInTheDocument()
    expect(within(lojas).getByText(/WhatsApp \(77\) 99987-9210/)).toBeInTheDocument()
  })

  test('E13 · menu lateral marca a página aberta e leva às outras e aos guias', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    const menu = await screen.findByRole('navigation', { name: 'Ajuda e institucional' })
    expect(within(menu).getByRole('link', { name: 'Trocas e devoluções' })).toHaveAttribute('aria-current', 'page')
    expect(within(menu).getByRole('link', { name: 'Formas de pagamento' })).toHaveAttribute('href', '/loja/pnz/ajuda/pagamento')
    expect(within(menu).getByRole('link', { name: 'Guias' })).toHaveAttribute('href', '/loja/pnz/guias')
    expect(within(menu).getAllByRole('link')).toHaveLength(PAGINAS.length + 1)
  })

  test('E13 · lista do celular traz as outras páginas, sem a aberta', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    const lista = await screen.findByRole('navigation', { name: 'Outras páginas de ajuda' })
    expect(within(lista).queryByRole('link', { name: 'Trocas e devoluções' })).not.toBeInTheDocument()
    expect(within(lista).getAllByRole('link')).toHaveLength(PAGINAS.length)
  })

  test('E13 · clicar no menu troca a página', async () => {
    abrir('/loja/pnz/ajuda/trocas')
    const menu = await screen.findByRole('navigation', { name: 'Ajuda e institucional' })
    fireEvent.click(within(menu).getByRole('link', { name: 'Termos de uso' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Termos de uso/i })).toBeInTheDocument()
    expect(document.title).toBe('Termos de uso · Smoke House')
  })

  test('E13 · "Início" volta para a vitrine da loja', async () => {
    abrir('/loja/pnz/ajuda/termos')
    const migalhas = await screen.findByRole('navigation', { name: 'Você está em' })
    expect(within(migalhas).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/loja/pnz')
  })

  test('E13 · página desconhecida mostra a lista das páginas de ajuda', async () => {
    abrir('/loja/pnz/ajuda/nao-existe')
    expect(await screen.findByRole('heading', { level: 1, name: /Página não encontrada/i })).toBeInTheDocument()
    const lista = screen.getByRole('navigation', { name: 'Páginas de ajuda' })
    expect(within(lista).getAllByRole('link')).toHaveLength(PAGINAS.length + 1)
  })

  test('E13 · sem página abre o índice da ajuda', async () => {
    abrir('/loja/pnz/ajuda')
    expect(await screen.findByRole('heading', { level: 1, name: /Ajuda e institucional/i })).toBeInTheDocument()
  })
})
