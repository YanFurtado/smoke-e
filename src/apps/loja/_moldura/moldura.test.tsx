import { configure, act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp, renderComRoteador } from '@testes/unit/utilitarios/render'
import { CHAVES } from './armazenamento'
import { CHAVE_ATRIBUICAO } from '../vitrine/E15'
import { caminhoLoja, destinoDoHashAntigo, lerHashAntigo, normalizarSlug, siglaDoCaminho, slugDe } from './caminhos'
import { ProvedorLoja, useLoja, type ContextoLoja } from './contexto'
import { paraLojaPublica, vitrineCategorias, vitrineLojas } from './dados'
import { situacaoHorario } from './horario'
import { modoCheckoutDaTela, tipoDaTela } from './moldura'
import { voltarDoCheckout } from './TopoCheckout'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja (lojaLojas, lojaCategorias, lojaCatalogo) com os dados de exemplo
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('./exemplos-rpc')).rpcLojaExemplo }))

const IDADE_OK = JSON.stringify({ confirmadaEm: '2026-12-01T13:00:00.000Z' })

function preparar({ idade = true, sigla }: { idade?: boolean; sigla?: string } = {}) {
  if (idade) localStorage.setItem(CHAVES.idade, IDADE_OK)
  if (sigla) localStorage.setItem(CHAVES.sigla, JSON.stringify(sigla))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('moldura da loja: portaria', () => {
  test('moldura-loja · tipo de tela pelo código: E01, E02, vitrine e áreas C/O', () => {
    expect(tipoDaTela('E01')).toBe('idade')
    expect(tipoDaTela('E02')).toBe('escolha')
    expect(tipoDaTela('E03')).toBe('vitrine')
    expect(tipoDaTela('E14')).toBe('vitrine')
    expect(tipoDaTela('E15')).toBe('area')
    expect(tipoDaTela('E15-previa')).toBe('area')
    expect(tipoDaTela('LOJA-404')).toBe('vitrine')
    expect(tipoDaTela('C01')).toBe('area')
    expect(tipoDaTela('O04')).toBe('area')
  })

  test('moldura-loja · sigla inválida volta para a escolha da loja', async () => {
    preparar()
    const { rotaAtual } = renderApp('/loja/xyz/categoria/sedas')
    await waitFor(() => expect(rotaAtual()).toBe('/loja'))
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
  })

  test('moldura-loja · com loja na URL mostra topo, categorias, rodapé e WhatsApp da loja', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/nao-existe')
    const topo = await screen.findByRole('banner')
    expect(within(topo).getByRole('link', { name: /Comprando em Petrolina/ })).toHaveAttribute('href', '/loja?trocar=1')
    expect(within(topo).getByRole('combobox', { name: 'Buscar produtos' })).toBeInTheDocument()
    expect(within(topo).getByRole('link', { name: 'Sedas' })).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
    expect(within(topo).getByRole('link', { name: 'Ofertas' })).toHaveAttribute('href', '/loja/pnz/categoria/ofertas')
    expect(within(topo).getByRole('link', { name: /Sou colaborador/ })).toHaveAttribute('href', '/loja/colaborador')
    expect(await screen.findByRole('heading', { name: /sumiu na fumaça/i })).toBeInTheDocument()
    const whats = screen.getByRole('link', { name: 'Falar no WhatsApp da loja PNZ' })
    expect(whats.getAttribute('href')).toContain('phone=5587988257595')
    const rodape = screen.getByRole('contentinfo')
    expect(within(rodape).getByRole('link', { name: 'Trocas e devoluções' })).toHaveAttribute('href', '/loja/pnz/ajuda/trocas')
    expect(within(rodape).getByText(/Smoke House LEM/)).toBeInTheDocument()
  })

  test('moldura-loja · rodapé sem boleto (P7)', async () => {
    preparar({ sigla: 'lem' })
    renderApp('/loja/lem/x')
    const rodape = await screen.findByRole('contentinfo')
    expect(within(rodape).queryByText(/boleto/i)).toBeNull()
    expect(within(rodape).getByText('PIX')).toBeInTheDocument()
  })

  test('moldura-loja · busca do topo leva para /loja/<sigla>/busca?q=', async () => {
    preparar({ sigla: 'pnz' })
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const campo = await screen.findByRole('combobox', { name: 'Buscar produtos' })
    fireEvent.change(campo, { target: { value: 'seda zomo' } })
    fireEvent.submit(campo.closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda%20zomo'))
  })

  test('moldura-loja · busca vazia não sai da página', async () => {
    preparar({ sigla: 'pnz' })
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const campo = await screen.findByRole('combobox', { name: 'Buscar produtos' })
    fireEvent.submit(campo.closest('form')!)
    expect(rotaAtual()).toBe('/loja/pnz/x')
  })

  test('moldura-loja · "Todas categorias" abre e fecha o painel de categorias', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/x')
    const botao = await screen.findByRole('button', { name: 'Todas categorias' })
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'false')
  })

  test('moldura-loja · "Minha conta" avisa que chega numa próxima etapa', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/x')
    fireEvent.click(await screen.findByRole('button', { name: /Minha conta/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Minha conta chega numa próxima etapa')
  })
})

describe('moldura da loja: link do colaborador (E15)', () => {
  const atribuir = (sigla: string) =>
    localStorage.setItem(CHAVE_ATRIBUICAO, JSON.stringify({ id: 'c001', nome: 'Carla', sigla, em: new Date().toISOString() }))

  test('moldura-loja · faixa do colaborador abaixo do topo, só na loja do link', async () => {
    preparar({ sigla: 'pnz' })
    atribuir('pnz')
    renderApp('/loja/pnz/x')
    expect(await screen.findByRole('region', { name: 'Atendimento: Carla' })).toBeInTheDocument()
  })

  test('moldura-loja · na outra loja a faixa do colaborador não aparece', async () => {
    preparar({ sigla: 'lem' })
    atribuir('pnz')
    renderApp('/loja/lem/x')
    await screen.findByRole('banner')
    expect(screen.queryByRole('region', { name: /Atendimento/ })).toBeNull()
  })

  test('moldura-loja · link antigo #pnz-vendedor-carla passa pela E15 e grava a atribuição', async () => {
    preparar()
    const { rotaAtual } = renderApp('/loja#pnz-vendedor-carla')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
    expect(JSON.parse(localStorage.getItem(CHAVE_ATRIBUICAO)!)).toMatchObject({ nome: 'Carla', sigla: 'pnz' })
    expect(await screen.findByRole('region', { name: 'Atendimento: Carla' })).toBeInTheDocument()
  })

  test('moldura-loja · links do protótipo: #lem, #colaborador, #donos e lixo', () => {
    const destino = (h: string) => {
      const a = lerHashAntigo(h)
      return a ? destinoDoHashAntigo(a) : null
    }
    expect(destino('#lem')).toBe('/loja/lem')
    expect(destino('#pnz-vendedor-joao')).toBe('/loja/pnz/v/joao')
    expect(destino('#colaborador')).toBe('/loja/colaborador')
    expect(destino('#donos')).toBe('/loja/donos')
    expect(destino('#sobre')).toBeNull()
    expect(normalizarSlug('João')).toBe('joao')
    expect(normalizarSlug('<script>')).toBeNull()
  })
})

describe('moldura da loja: contexto', () => {
  let ctx: ContextoLoja
  function Espia() {
    ctx = useLoja()
    return <output data-testid="qtd">{ctx.carrinho.quantidade}</output>
  }

  test('moldura-loja · carrinho soma, altera, remove e guarda por loja', async () => {
    renderComRoteador(
      <ProvedorLoja>
        <Espia />
      </ProvedorLoja>,
      { url: '/loja/pnz', caminho: '/loja/:sigla' },
    )
    act(() => ctx.carrinho.adicionar({ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5 }))
    act(() => ctx.carrinho.adicionar({ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5 }, 2))
    act(() => ctx.carrinho.adicionar({ produtoId: '30', nome: 'Piteira de vidro 6 mm', preco: 25 }))
    expect(ctx.carrinho.quantidade).toBe(4)
    expect(ctx.carrinho.subtotal).toBe(40)
    act(() => ctx.carrinho.alterar('1', 1))
    expect(ctx.carrinho.subtotal).toBe(30)
    act(() => ctx.carrinho.remover('30'))
    expect(ctx.carrinho.itens).toEqual([{ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 1 }])
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toHaveLength(1)
    expect(localStorage.getItem(CHAVES.carrinho('lem'))).toBeNull()
  })

  test('moldura-loja · confirmar idade grava no localStorage', () => {
    renderComRoteador(
      <ProvedorLoja>
        <Espia />
      </ProvedorLoja>,
      { url: '/loja', caminho: '/loja' },
    )
    expect(ctx.idadeConfirmada).toBe(false)
    act(() => ctx.confirmarIdade())
    expect(ctx.idadeConfirmada).toBe(true)
    expect(JSON.parse(localStorage.getItem(CHAVES.idade)!).confirmadaEm).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })
})

describe('moldura da loja: utilitários', () => {
  test('moldura-loja · sigla do caminho só aceita pnz e lem', () => {
    expect(siglaDoCaminho('/loja/pnz/categoria/sedas')).toBe('pnz')
    expect(siglaDoCaminho('/loja/LEM')).toBe('lem')
    expect(siglaDoCaminho('/loja/idade')).toBeNull()
    expect(siglaDoCaminho('/loja')).toBeNull()
    expect(slugDe('Tattoo Supply')).toBe('tattoo-supply')
    expect(slugDe('Acessórios')).toBe('acessorios')
  })

  test('moldura-loja · horário: PNZ aberta às 10h, fechada às 23h30 e antes das 8h', () => {
    const pnz = { semana: [8, 23] as [number, number], domingo: [10, 22] as [number, number] }
    expect(situacaoHorario(pnz, new Date('2026-12-01T10:00:00-03:00'))).toEqual({ aberta: true, texto: 'Aberto até 23h' })
    expect(situacaoHorario(pnz, new Date('2026-12-01T23:30:00-03:00'))).toEqual({ aberta: false, texto: 'Fechado · abre amanhã às 08h' })
    expect(situacaoHorario(pnz, new Date('2026-12-01T07:00:00-03:00'))).toEqual({ aberta: false, texto: 'Fechado · abre às 08h' })
    // sábado 23h30: abre no domingo às 10h
    expect(situacaoHorario(pnz, new Date('2026-12-05T23:30:00-03:00')).texto).toBe('Fechado · abre amanhã às 10h')
  })

  test('moldura-loja · horário: LEM fecha à meia-noite ("Aberto até 00h")', () => {
    const lem = { semana: [8, 24] as [number, number], domingo: [10, 22] as [number, number] }
    expect(situacaoHorario(lem, new Date('2026-12-01T23:30:00-03:00')).texto).toBe('Aberto até 00h')
  })
})

describe('moldura da loja: dados de loja_lojas()', () => {
  test('moldura-loja · loja_lojas() vira LojaPublica (nome, endereço, WhatsApp, horário, Pix)', async () => {
    const [lem, pnz] = await vitrineLojas()
    expect(lem.sigla).toBe('lem')
    expect(pnz).toMatchObject({
      codigo: 'PNZ',
      nome: 'Petrolina · PE',
      endereco: 'R. Joaquim Nabuco, 78 · Centro · Petrolina-PE · 56302-140',
      enderecoCurto: 'R. Joaquim Nabuco, 78 · Centro',
      whatsapp: '5587988257595',
      whatsappRotulo: '(87) 98825-7595',
      horario: { semana: [8, 23], domingo: [10, 22] },
      prazoEntrega: '20 a 60 min',
      nota: '4,6',
      descontoPixPct: 5,
    })
    expect(lem.enderecoCurto).toBe('Av. Juscelino Kubitschek, 2063')
    expect(lem.horario.semana).toEqual([8, 24])
  })

  test('moldura-loja · horário estragado no banco cai no padrão e loja fora de pnz/lem fica de fora', () => {
    const base = {
      codigo: 'PNZ',
      nome: 'x',
      cidade: 'Petrolina',
      uf: 'PE',
      endereco: 'R. A',
      numero: '1',
      bairro: 'Centro',
      cep: '56302140',
      telefone: '',
      whatsapp: '87988257595',
      horarios: { semana: 'x' },
      eta: '',
      aberta_agora: true,
      desconto_pix_pct: 5,
      promo_3por2: true,
      bairros: [],
      provisorio: false,
      nome_fantasia: null as unknown as string, razao_social: null as unknown as string, cnpj: null as unknown as string, descricao_curta: null as unknown as string, mapa_url: null as unknown as string, google_nota: null as unknown as number, google_avaliacoes: null as unknown as number, 
    }
    expect(paraLojaPublica(base)?.horario).toEqual({ semana: [8, 23], domingo: [10, 22] })
    expect(paraLojaPublica(base)?.whatsappRotulo).toBe('(87) 98825-7595')
    expect(paraLojaPublica({ ...base, codigo: 'XYZ' })).toBeNull()
    // campos públicos do banco: valem quando preenchidos; vazios, vale o complemento
    const cheio = paraLojaPublica({ ...base, cnpj: '12345678000190', google_nota: 4.8, google_avaliacoes: 120, descricao_curta: 'Loja nova' })
    expect(cheio).toMatchObject({ cnpj: '12.345.678/0001-90', nota: '4,8', avaliacoes: 120, descricao: 'Loja nova' })
    expect(paraLojaPublica(base)).toMatchObject({ cnpj: null, nota: '4,6', avaliacoes: 88 })
  })

  test('moldura-loja · categorias com slug e quantidade', async () => {
    const cats = await vitrineCategorias('pnz')
    expect(cats.map((c) => c.slug)).toEqual(['sedas', 'piteiras', 'isqueiros', 'acessorios', 'tattoo-supply', 'vinhos', 'presentes', 'atacado', 'narguile'])
    expect(cats[0]).toMatchObject({ nome: 'Sedas', quantidade: 13 })
  })
})

describe('moldura da loja: aviso de cookies', () => {
  test('moldura-loja · aviso de cookies aparece na vitrine e a escolha fica guardada', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/x')
    const aviso = await screen.findByRole('region', { name: 'Aviso de cookies' })
    expect(within(aviso).getByRole('link', { name: 'Política de privacidade' })).toHaveAttribute('href', '/loja/pnz/ajuda/privacidade')
    fireEvent.click(within(aviso).getByRole('button', { name: 'Só os essenciais' }))
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAVES.cookies)!)).toBe('essenciais')
  })

  test('moldura-loja · evento loja:rever-cookies (E13) abre o aviso de novo', async () => {
    preparar({ sigla: 'pnz' })
    localStorage.setItem(CHAVES.cookies, JSON.stringify('todos'))
    renderApp('/loja/pnz/x')
    await screen.findByRole('banner')
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull()
    act(() => {
      window.dispatchEvent(new CustomEvent('loja:rever-cookies'))
    })
    expect(await screen.findByRole('region', { name: 'Aviso de cookies' })).toBeInTheDocument()
    expect(localStorage.getItem(CHAVES.cookies)).toBeNull()
  })
})

describe('moldura da loja: modo checkout (E09 a E12)', () => {
  /** matchMedia que nunca casa min-width: tamanho de celular. */
  function simularCelular() {
    vi.stubGlobal('matchMedia', (consulta: string) => ({
      matches: false,
      media: consulta,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  }
  afterEach(() => vi.unstubAllGlobals())

  test('moldura-loja · modo checkout por código: E09 a E11 etapas, E12 pedido, o resto não', () => {
    expect(modoCheckoutDaTela('E09')).toBe('etapas')
    expect(modoCheckoutDaTela('E10')).toBe('etapas')
    expect(modoCheckoutDaTela('E11')).toBe('etapas')
    expect(modoCheckoutDaTela('E12')).toBe('pedido')
    expect(modoCheckoutDaTela('E08')).toBeNull()
    expect(modoCheckoutDaTela('E13')).toBeNull()
    expect(modoCheckoutDaTela(undefined)).toBeNull()
  })

  test('moldura-loja · o voltar do topo do checkout: etapa anterior; da E09, o carrinho; sem barra final', () => {
    expect(voltarDoCheckout('/loja/pnz/checkout', 'pnz')).toBe('/loja/pnz/carrinho')
    expect(voltarDoCheckout('/loja/pnz/checkout/entrega', 'pnz')).toBe('/loja/pnz/checkout')
    expect(voltarDoCheckout('/loja/pnz/checkout/pagamento', 'pnz')).toBe('/loja/pnz/checkout/entrega')
    expect(voltarDoCheckout('/loja/pnz/pedido/PNZ-1043', 'pnz')).toBe('/loja/pnz')
    // a barra final da URL não muda o destino
    expect(voltarDoCheckout('/loja/pnz/checkout/', 'pnz')).toBe('/loja/pnz/carrinho')
    expect(voltarDoCheckout('/loja/pnz/checkout/entrega/', 'pnz')).toBe('/loja/pnz/checkout')
    expect(voltarDoCheckout('/loja/pnz/checkout/pagamento//', 'pnz')).toBe('/loja/pnz/checkout/entrega')
  })

  test('moldura-loja · caminhos do checkout e do pedido', () => {
    expect(caminhoLoja.checkout('pnz')).toBe('/loja/pnz/checkout')
    expect(caminhoLoja.checkoutEntrega('lem')).toBe('/loja/lem/checkout/entrega')
    expect(caminhoLoja.checkoutPagamento('pnz')).toBe('/loja/pnz/checkout/pagamento')
    expect(caminhoLoja.pedido('pnz', 'PNZ-1043')).toBe('/loja/pnz/pedido/PNZ-1043')
  })

  test('moldura-loja · no celular, a E09 usa o topo "Finalizar pedido", sem barra de baixo, rodapé nem WhatsApp', async () => {
    simularCelular()
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/checkout')
    const topo = await screen.findByRole('banner')
    expect(within(topo).getByText('Finalizar pedido')).toBeInTheDocument()
    expect(within(topo).getByText('PNZ')).toBeInTheDocument()
    expect(within(topo).queryByRole('combobox')).toBeNull()
    expect(within(topo).getByRole('button', { name: 'Voltar ao carrinho' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Navegação da loja' })).toBeNull()
    expect(screen.queryByRole('contentinfo')).toBeNull()
    expect(screen.queryByRole('link', { name: /Falar no WhatsApp/ })).toBeNull()
  })

  test('moldura-loja · no computador, a E09 mantém o topo, o rodapé e o WhatsApp da loja', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/checkout')
    const topo = await screen.findByRole('banner')
    expect(within(topo).getByRole('combobox', { name: 'Buscar produtos' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Falar no WhatsApp/ })).toBeInTheDocument()
  })
})
