import { fireEvent, screen, within } from '@testing-library/react'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { renderTela } from '@testes/unit/utilitarios/render'
import { GUIAS } from './guias'
import rota from './rota'

const abrir = (url: string | string[]) => renderTela(rota, { url })

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

describe('E14 · Guias', () => {
  test('E14 · rota /loja/<sigla>/guias/<guia> é pública', () => {
    expect(rota.app).toBe('loja')
    expect(rota.caminho).toBe(':sigla/guias/:guia?')
    expect(rota.permissao).toBeUndefined()
  })

  test('E14 · lista os três guias com assunto, tempo de leitura e resumo', async () => {
    abrir('/loja/pnz/guias')
    expect(await screen.findByRole('heading', { level: 1, name: /Guias Smoke House/i })).toBeInTheDocument()
    const lista = screen.getByRole('list', { name: 'Guias' })
    const cartoes = within(lista).getAllByRole('link')
    expect(cartoes).toHaveLength(3)
    expect(cartoes[0]).toHaveTextContent('Guia de compra · 3 min')
    expect(cartoes[0]).toHaveTextContent('Como escolher a sua seda')
    expect(cartoes[0]).toHaveTextContent('Tamanho, tipo de papel e espessura explicados em 3 minutos.')
    expect(cartoes[1]).toHaveTextContent('Tattoo Supply · 4 min')
    expect(cartoes[2]).toHaveTextContent('Ideias de presente · 2 min')
    expect(cartoes[1]).toHaveAttribute('href', '/loja/pnz/guias/tattoo')
  })

  test('E14 · "Ainda em dúvida?" abre o WhatsApp da loja escolhida', async () => {
    abrir('/loja/lem/guias')
    const faixa = await screen.findByRole('region', { name: 'Ainda em dúvida?' })
    expect(within(faixa).getByText(/equipe da loja LEM/)).toBeInTheDocument()
    const link = within(faixa).getByRole('link', { name: 'Falar com a loja' })
    const url = new URL(link.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://wa.me/5577999879210')
    expect(url.searchParams.get('text')).toBe('Olá! Vim pelos guias do site e queria uma indicação.')
  })

  test('E14 · sem loja válida a faixa oferece as duas lojas', async () => {
    abrir('/loja/xyz/guias')
    expect(await screen.findByRole('link', { name: 'Falar com a loja PNZ' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Falar com a loja LEM' })).toBeInTheDocument()
  })

  test('E14 · clicar no cartão abre o guia com o texto e a tabela de tamanhos', async () => {
    abrir('/loja/pnz/guias')
    const lista = await screen.findByRole('list', { name: 'Guias' })
    fireEvent.click(within(lista).getAllByRole('link')[0])
    expect(await screen.findByRole('heading', { level: 1, name: /Como escolher a sua seda/i })).toBeInTheDocument()
    expect(screen.getByText('Leitura de 3 min · Equipe Smoke House')).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('King Size Slim')
    expect(screen.getByText(/levando 3 sedas, você paga 2/)).toBeInTheDocument()
    expect(document.title).toBe('Como escolher a sua seda · Smoke House')
  })

  test('E14 · guia de tatuagem traz o aviso da tinta e o checklist', async () => {
    abrir('/loja/pnz/guias/tattoo')
    expect(await screen.findByRole('heading', { level: 2, name: 'Checklist da primeira compra' })).toBeInTheDocument()
    expect(screen.getByText(/Antes de comprar tinta para outra pessoa,/)).toBeInTheDocument()
    expect(screen.getByText('Tinta preta de contorno')).toBeInTheDocument()
  })

  test('E14 · guia leva à prateleira dele na loja e mostra os outros guias', async () => {
    abrir('/loja/pnz/guias/presente')
    expect(await screen.findByRole('link', { name: 'Ver Presentes na loja PNZ' })).toHaveAttribute(
      'href',
      '/loja/pnz/categoria/presentes',
    )
    const outros = screen.getByRole('region', { name: 'Outros guias' })
    expect(within(outros).getAllByRole('link')).toHaveLength(GUIAS.length - 1)
    expect(within(outros).queryByText('Três tipos de pessoa, três ideias de presente')).not.toBeInTheDocument()
  })

  test('E14 · a dúvida do guia leva o nome do guia na mensagem', async () => {
    abrir('/loja/pnz/guias/seda')
    const faixa = await screen.findByRole('region', { name: 'Ainda em dúvida?' })
    const url = new URL(within(faixa).getByRole('link', { name: 'Falar com a loja' }).getAttribute('href')!)
    expect(url.searchParams.get('text')).toBe('Olá! Li o guia "Como escolher a sua seda" no site e queria uma indicação.')
  })

  test('E14 · Esc no guia volta para a lista', async () => {
    const { rotaAtual } = abrir('/loja/pnz/guias/seda')
    await screen.findByRole('heading', { level: 1, name: /Como escolher a sua seda/i })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(await screen.findByRole('heading', { level: 1, name: /Guias Smoke House/i })).toBeInTheDocument()
    expect(rotaAtual()).toBe('/loja/pnz/guias')
  })

  test('E14 · migalhas: Início vai à vitrine e Guias à lista', async () => {
    abrir('/loja/pnz/guias/tattoo')
    const migalhas = await screen.findByRole('navigation', { name: 'Você está em' })
    expect(within(migalhas).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/loja/pnz')
    expect(within(migalhas).getByRole('link', { name: 'Guias' })).toHaveAttribute('href', '/loja/pnz/guias')
  })

  test('E14 · guia desconhecido mostra a lista com aviso', async () => {
    abrir('/loja/pnz/guias/nao-existe')
    expect(await screen.findByRole('status')).toHaveTextContent('Esse guia não existe ou mudou de endereço.')
    expect(within(screen.getByRole('list', { name: 'Guias' })).getAllByRole('link')).toHaveLength(3)
  })
})
