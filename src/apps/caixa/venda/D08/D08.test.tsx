// D08 · Venda a prazo (F3 › PRAZO), aberta pela venda de verdade (D04 + moldura), com o banco em memória (servidor-falso.ts) que
// segue as regras de finalizar_venda: cliente, bloqueio, limite, parcela vencida com token, parcelas e vencimento, e títulos.
// A regra de dinheiro de verdade mora no banco; aqui se prova o que a tela mostra, recusa cedo e manda (p_prazo, p_token_prazo).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '../D04/Tela'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { FormasPagamento } from '../D07/FormasPagamento'

const estado = vi.hoisted(() => ({
  srv: null as unknown as ServidorFalso,
  finalizar: [] as Record<string, unknown>[],
  /** Recusa a chamada n (0, 1…) sem tocar no banco. */
  recusar: null as null | ((n: number) => unknown),
  /** Parcelas que a loja aceita (Configurações › Parcelas). */
  maxParcelas: 3,
  /** Falha da leitura do cliente (ficha_cliente) na chamada n. */
  falharFicha: null as null | ((n: number) => boolean),
  fichas: 0,
}))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('../D04/rpc-falso')
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const falso = rpcFalso(() => estado.srv)
  return {
    ...real,
    ...falso,
    finalizarVenda: async (a: Record<string, unknown>) => {
      const n = estado.finalizar.length
      estado.finalizar.push(a)
      const recusa = estado.recusar?.(n)
      if (recusa) throw recusa
      return falso.finalizarVenda(a)
    },
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => {
      if (estado.falharFicha?.(estado.fichas++)) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return estado.srv.comPrazo(fichaDe(p_cliente_id), p_cliente_id)
    },
  }
})
vi.mock('../D04/banco', async (original) => ({ ...(await original<typeof import('../D04/banco')>()), assinarLoja: () => () => {} }))
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  lerConfigPrazo: async () => ({ vencimentoDias: 30, maxParcelas: estado.maxParcelas }),
}))
const disp = vi.hoisted(() => ({ gaveta: vi.fn(), imprimir: vi.fn() }))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  abrirGavetaSeDinheiro: disp.gaveta,
  imprimir: disp.imprimir,
}))

const T1 = TERMINAL_01.id
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }
const RAFAEL = { id: 'c-rafael', nome: 'Rafael Coelho Nunes', documento: '987.654.321-00' }
/** Hoje no banco de mentira: 2026-12-01. */
const HOJE = '2026-12-01'

function Endereco() {
  const l = useLocation()
  const f = l.state as { aviso?: string; tom?: string; texto?: string } | null
  return <p data-testid="endereco">{`${l.pathname}|${f?.aviso ?? ''}|${f?.tom ?? ''}|${f?.texto ?? ''}`}</p>
}
function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/venda']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route index element={<p>CAIXA LIVRE</p>} />
          <Route path="venda" element={<VendaEmAndamento />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}
const esperar = async (vezes = 5) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const janela = () => screen.getByRole('dialog', { name: 'Formas de pagamento' })
const campoValor = () => within(janela()).getByRole('textbox', { name: 'Valor' })
const selecaoForma = () => within(janela()).getByRole('combobox', { name: 'Forma' }) as HTMLSelectElement
const painel = () => within(janela()).getByRole('region', { name: 'Venda a prazo' })
const botaoLancarPrazo = () => within(janela()).getByRole('button', { name: /Lançar PRAZO/ })
const botaoFinalizar = () => within(janela()).getByRole('button', { name: /Finalizar/ })
const campoVencimento = () => within(painel()).getByRole('textbox', { name: '1º vencimento' }) as HTMLInputElement
const linhasDaTabela = () =>
  within(within(painel()).getByRole('table', { name: 'Parcelas do PRAZO' }))
    .getAllByRole('row')
    .slice(1)
    .map((tr) => within(tr).getAllByRole('cell').map((td) => td.textContent))
const semEspaco = (t: string | null) => (t ?? '').replace(/ /g, ' ')
const linhaResumo = (rotulo: string) => {
  const dt = within(janela()).getByText(rotulo, { selector: 'dt, dt *' })
  return (dt.closest('dt') as HTMLElement).nextElementSibling as HTMLElement
}

async function abrirPagamento() {
  fireEvent.keyDown(document.body, { key: 'F3' })
  await esperar()
  await within(janela()).findByRole('option', { name: 'Dinheiro' })
}
async function escolherForma(nome: string) {
  const opcao = within(selecaoForma()).getByRole('option', { name: new RegExp(`^${nome}`) }) as HTMLOptionElement
  fireEvent.change(selecaoForma(), { target: { value: opcao.value } })
  await esperar()
}
async function lancar(forma: string, valor: string) {
  await escolherForma(forma)
  fireEvent.change(campoValor(), { target: { value: valor } })
  fireEvent.keyDown(campoValor(), { key: 'Enter' })
  await esperar()
}
async function pagarComPrazo(valor?: string) {
  await escolherForma('PRAZO')
  if (valor) fireEvent.change(campoValor(), { target: { value: valor } })
  fireEvent.click(botaoLancarPrazo())
  await esperar()
}
const finalizarPeloBotao = async () => {
  fireEvent.click(botaoFinalizar())
  await esperar(8)
}
const senha = () => screen.getByRole('dialog', { name: 'Senha do supervisor' })
/** A janela da senha abre depois de a lista de quem autoriza chegar. */
const esperarSenha = async () => {
  const d = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
  await within(d).findByText('Carla')
  return d
}
async function darSenhaDoSupervisor() {
  const d = await esperarSenha()
  fireEvent.change(within(d).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
  fireEvent.click(within(d).getByRole('button', { name: /Autorizar/ }))
  await esperar(10)
}

/** Venda de R$ 100,00 (7 itens) no terminal 01, com o cliente dado. */
function vendaDe100(cliente: typeof MARIANA | null = MARIANA) {
  const v = estado.srv.abrirVenda(T1)
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    estado.srv.lancar(v, p, q)
  if (cliente) estado.srv.definirCliente(v, cliente)
  return v
}
const daVenda = (id: string) => estado.srv.vendas.find((x) => x.id === id)!
const enderecoTexto = () => semEspaco(screen.getByTestId('endereco').textContent)

/** Mariana: limite R$ 800,00 e R$ 280,00 em aberto (disponível R$ 520,00), tudo a vencer. */
const marianaEmDia = () =>
  estado.srv.definirPrazo(MARIANA.id, { limite: 800, emAberto: [{ valor: 280, vencimento: '2026-12-20' }] })
/** Mariana com uma parcela vencida em 10/11/2026. */
const marianaComVencida = () =>
  estado.srv.definirPrazo(MARIANA.id, {
    limite: 800,
    emAberto: [
      { valor: 93.33, vencimento: '2026-11-10' },
      { valor: 186.67, vencimento: '2026-12-20' },
    ],
  })

describe('D08 · Venda a prazo', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.srv.configurar({ hoje: HOJE })
    estado.finalizar = []
    estado.recusar = null
    estado.maxParcelas = 3
    estado.falharFicha = null
    estado.fichas = 0
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender', 'venda.prazo'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-06 · PRAZO com cliente: mostra limite, em aberto, disponível e a venda; vencimento único em hoje + 30 dias e a parcela com data e valor', async () => {
    marianaEmDia()
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await escolherForma('PRAZO')
    expect(campoValor()).toHaveValue('100,00')
    const dados = within(painel()).getByLabelText('Limite a prazo')
    expect(dados).toHaveTextContent('Limite800,00')
    expect(dados).toHaveTextContent('Em aberto280,00')
    expect(dados).toHaveTextContent('Disponível520,00')
    expect(dados).toHaveTextContent('Nesta venda100,00')
    expect(painel()).toHaveTextContent('A prazo · Mariana Albuquerque')
    expect(within(painel()).getByRole('radio', { name: 'Único' })).toBeChecked()
    expect(campoVencimento()).toHaveValue('31/12/2026')
    expect(painel()).toHaveTextContent('Depois de hoje, até 31/03/2027 (120 dias)')
    expect(linhasDaTabela()).toEqual([['1 de 1', '31/12/2026', '100,00']])
    expect(botaoLancarPrazo()).toBeEnabled()
    // o rodapé é "Lançar PRAZO", não "Finalizar"
    expect(within(janela()).queryByRole('button', { name: /Finalizar/ })).not.toBeInTheDocument()
  })

  it('VE-06 · 3x: R$ 100,00 viram 33,33 + 33,33 + 33,34 em datas mensais; lançar leva parcelas e 1º vencimento ao banco e cada parcela vira um título', async () => {
    marianaEmDia()
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await escolherForma('PRAZO')
    fireEvent.click(within(painel()).getByRole('radio', { name: '3x' }))
    fireEvent.change(campoVencimento(), { target: { value: '24122026' } })
    expect(campoVencimento()).toHaveValue('24/12/2026')
    expect(linhasDaTabela()).toEqual([
      ['1 de 3', '24/12/2026', '33,33'],
      ['2 de 3', '24/01/2027', '33,33'],
      ['3 de 3', '24/02/2027', '33,34'],
    ])
    fireEvent.click(botaoLancarPrazo())
    await esperar()
    // o PRAZO lançado aparece na lista, com as parcelas, e a forma volta para Dinheiro
    expect(within(janela()).getByText('3x · 1º vencimento 24/12/2026')).toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: /^Remover PRAZO/ })).toBeInTheDocument()
    expect(linhaResumo('Restante')).toHaveTextContent('0,00')
    expect(selecaoForma().selectedOptions[0].textContent).toBe('Dinheiro')
    expect(estado.finalizar).toHaveLength(0) // lançar não grava nada
    await finalizarPeloBotao()
    expect(estado.finalizar).toHaveLength(1)
    expect(estado.finalizar[0]).toMatchObject({ p_prazo: { parcelas: 3, primeiro_vencimento: '2026-12-24' } })
    expect(estado.finalizar[0]).not.toHaveProperty('p_token_prazo')
    expect(daVenda(v).situacao).toBe('finalizada')
    // os títulos do banco são os da tabela que o operador viu
    expect(estado.srv.titulos.map((t) => [t.parcela, t.vencimento, t.valor])).toEqual([
      [1, '2026-12-24', 33.33],
      [2, '2027-01-24', 33.33],
      [3, '2027-02-24', 33.34],
    ])
    // D10: a prévia do cupom abre; Esc volta ao Caixa livre sem imprimir
    await screen.findByRole('document', { name: 'Cupom DAV' })
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado|positivo|'))
    expect(disp.imprimir).not.toHaveBeenCalled()
  })

  it('VE-06 · 1º vencimento em fim de mês: a tabela mostra as mesmas datas que o banco grava (31/01 → 28/02 → 31/03)', async () => {
    estado.srv.configurar({ hoje: '2027-01-15' })
    estado.srv.definirPrazo(MARIANA.id, { limite: 800 })
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await escolherForma('PRAZO')
    fireEvent.click(within(painel()).getByRole('radio', { name: '3x' }))
    fireEvent.change(campoVencimento(), { target: { value: '31012027' } })
    expect(linhasDaTabela().map((l) => l[1])).toEqual(['31/01/2027', '28/02/2027', '31/03/2027'])
    fireEvent.click(botaoLancarPrazo())
    await esperar()
    await finalizarPeloBotao()
    expect(daVenda(v).situacao).toBe('finalizada')
    expect(estado.srv.titulos.map((t) => t.vencimento)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })

  it('VE-06 · PRAZO de parte da venda: o resto se paga em outra forma e o valor do PRAZO é o digitado', async () => {
    marianaEmDia()
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await escolherForma('PRAZO')
    fireEvent.change(campoValor(), { target: { value: '60' } })
    expect(within(painel()).getByLabelText('Limite a prazo')).toHaveTextContent('Nesta venda60,00')
    expect(linhasDaTabela()).toEqual([['1 de 1', '31/12/2026', '60,00']])
    fireEvent.keyDown(campoValor(), { key: 'Enter' })
    await esperar()
    expect(linhaResumo('Restante')).toHaveTextContent('40,00')
    await lancar('Pix', '40')
    await finalizarPeloBotao()
    expect(daVenda(v).pagamentos.map((p) => [p.tipo, p.valor])).toEqual([
      ['prazo', 60],
      ['pix', 40],
    ])
    expect(estado.srv.titulos).toHaveLength(1)
    expect(estado.srv.titulos[0]).toMatchObject({ valor: 60, cliente_id: MARIANA.id, venda_id: v })
  })

  it('VE-06 · só teclado: ↑↓ chega ao PRAZO, Enter lança com as parcelas padrão (único, hoje + 30 dias) e Enter finaliza', async () => {
    marianaEmDia()
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    // Dinheiro → Pix → Débito → Crédito → PRAZO
    for (let i = 0; i < 4; i++) fireEvent.keyDown(campoValor(), { key: 'ArrowDown' })
    await esperar()
    expect(selecaoForma().selectedOptions[0].textContent).toBe('PRAZO')
    expect(painel()).toBeInTheDocument()
    fireEvent.keyDown(campoValor(), { key: 'Enter' })
    await esperar()
    expect(within(janela()).getByText('Único · 1º vencimento 31/12/2026')).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' }) // Enter fora do campo finaliza
    await esperar(8)
    expect(estado.finalizar).toHaveLength(1)
    expect(estado.finalizar[0]).toMatchObject({ p_prazo: { parcelas: 1, primeiro_vencimento: '2026-12-31' } })
    expect(daVenda(v).situacao).toBe('finalizada')
  })

  it('VE-06 · Enter no campo do 1º vencimento também lança', async () => {
    marianaEmDia()
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await escolherForma('PRAZO')
    fireEvent.change(campoVencimento(), { target: { value: '15012027' } })
    fireEvent.keyDown(campoVencimento(), { key: 'Enter' })
    await esperar()
    expect(within(janela()).getByText('Único · 1º vencimento 15/01/2027')).toBeInTheDocument()
  })

  it('VE-06 · só um PRAZO por venda: com um lançado, o painel avisa e não deixa lançar outro', async () => {
    marianaEmDia()
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await pagarComPrazo('30')
    await escolherForma('PRAZO')
    expect(painel()).toHaveTextContent('Só um pagamento PRAZO por venda')
    fireEvent.keyDown(campoValor(), { key: 'Enter' })
    await esperar()
    expect(within(janela()).getAllByRole('button', { name: /^Remover PRAZO/ })).toHaveLength(1)
    expect(within(janela()).getAllByText('Só um pagamento PRAZO por venda')).toHaveLength(1)
    // remover o PRAZO libera de novo
    fireEvent.click(within(janela()).getByRole('button', { name: /^Remover PRAZO/ }))
    await esperar()
    expect(painel()).toHaveTextContent('Limite')
  })

  describe('recusas do cliente (o banco confere de novo ao finalizar)', () => {
    it('VE-06 · sem cliente identificado: pede o F1 e não lança', async () => {
      vendaDe100(null)
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(painel()).toHaveTextContent('Venda a prazo exige o cliente identificado')
      expect(within(painel()).getByRole('button', { name: /Identificar/ })).toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.keyDown(campoValor(), { key: 'Enter' })
      await esperar()
      expect(within(janela()).queryByRole('button', { name: /^Remover PRAZO/ })).not.toBeInTheDocument()
    })

    it('VE-06 · cliente sem limite (limite zero não compra a prazo)', async () => {
      estado.srv.definirPrazo(MARIANA.id, { limite: 0 })
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getByRole('alert')).toHaveTextContent('Cliente sem limite para venda a prazo')
      expect(botaoLancarPrazo()).toBeDisabled()
      expect(within(painel()).queryByRole('radio', { name: 'Único' })).not.toBeInTheDocument()
    })

    it('VE-06 · cliente bloqueado para o prazo, mesmo com limite', async () => {
      estado.srv.definirPrazo(MARIANA.id, { limite: 800, bloqueadoPrazo: true })
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getByRole('alert')).toHaveTextContent('Cliente bloqueado para venda a prazo')
      expect(botaoLancarPrazo()).toBeDisabled()
    })

    it('VE-06 · cliente com as vendas bloqueadas no cadastro', async () => {
      estado.srv.definirPrazo(RAFAEL.id, { limite: 800, bloqueado: true })
      vendaDe100(RAFAEL)
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getByRole('alert')).toHaveTextContent('Vendas bloqueadas, fale com o gerente')
      expect(botaoLancarPrazo()).toBeDisabled()
    })

    it('VE-06 · acima do disponível: mostra quanto pode e libera quando o valor cabe (no limite exato entra)', async () => {
      marianaEmDia() // disponível R$ 520,00
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.change(campoValor(), { target: { value: '520,01' } })
      expect(semEspaco(within(painel()).getByRole('alert').textContent)).toContain('Acima do disponível: pode comprar a prazo até R$ 520,00')
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.change(campoValor(), { target: { value: '100' } })
      expect(within(painel()).queryByRole('alert')).not.toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeEnabled()
    })

    it('VE-06 · o banco recusa acima do limite se o disponível mudou depois da consulta: o aviso dele aparece e a venda segue aberta', async () => {
      marianaEmDia()
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await pagarComPrazo()
      // outro terminal vendeu a prazo para a Mariana: o disponível caiu para R$ 50,00
      estado.srv.definirPrazo(MARIANA.id, { limite: 800, emAberto: [{ valor: 750, vencimento: '2026-12-20' }] })
      await finalizarPeloBotao()
      expect(semEspaco(within(janela()).getByRole('alert').textContent)).toContain('Acima do disponível: pode comprar a prazo até R$ 50,00')
      expect(daVenda(v).situacao).toBe('aberta')
      expect(estado.srv.titulos).toHaveLength(0)
    })
  })

  describe('1º vencimento e parcelas', () => {
    beforeEach(() => marianaEmDia())

    it('VE-06 · vencimento hoje, no passado ou depois de 120 dias é recusado com a janela certa; dentro dela entra', async () => {
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.change(campoVencimento(), { target: { value: '01122026' } })
      expect(within(painel()).getByText('O primeiro vencimento precisa ser depois de hoje')).toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.change(campoVencimento(), { target: { value: '01042027' } })
      expect(within(painel()).getByText('O primeiro vencimento pode ser até 31/03/2027 (120 dias)')).toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.change(campoVencimento(), { target: { value: '31032027' } })
      expect(within(painel()).queryByText(/O primeiro vencimento/)).not.toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeEnabled()
      fireEvent.change(campoVencimento(), { target: { value: '02122026' } })
      expect(botaoLancarPrazo()).toBeEnabled()
    })

    it('VE-06 · data incompleta ou que não existe (31/02) não lança e não mostra parcelas', async () => {
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.change(campoVencimento(), { target: { value: '3101' } })
      expect(within(painel()).getByText('Informe o 1º vencimento (dd/mm/aaaa)')).toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeDisabled()
      expect(within(painel()).queryByRole('table')).not.toBeInTheDocument()
      fireEvent.change(campoVencimento(), { target: { value: '31022027' } })
      expect(botaoLancarPrazo()).toBeDisabled()
    })

    it('VE-06 · a loja que aceita só até 2x não oferece 3x; só vencimento único não oferece parcelamento', async () => {
      estado.maxParcelas = 2
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0].textContent)).toEqual(['Único', '2x'])
    })

    it('VE-06 · valor tão pequeno que uma parcela ficaria sem centavo: avisa em vez de gerar parcela zerada', async () => {
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.click(within(painel()).getByRole('radio', { name: '3x' }))
      fireEvent.change(campoValor(), { target: { value: '0,02' } })
      expect(painel()).toHaveTextContent('Valor pequeno demais para dividir em 3x')
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.click(within(painel()).getByRole('radio', { name: 'Único' }))
      expect(botaoLancarPrazo()).toBeEnabled()
    })

    it('VE-06 · o banco recusa vencimento fora da janela (o dia virou no servidor depois da consulta): o aviso dele aparece', async () => {
      estado.srv.definirPrazo(MARIANA.id, { limite: 800 })
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await pagarComPrazo()
      estado.srv.configurar({ hoje: '2027-01-05' }) // virou o dia no servidor: 31/12/2026 já passou
      await finalizarPeloBotao()
      expect(within(janela()).getByRole('alert')).toHaveTextContent('O primeiro vencimento precisa ser depois de hoje e até 120 dias')
      expect(daVenda(v).situacao).toBe('aberta')
    })
  })

  describe('cliente com parcela vencida', () => {
    beforeEach(() => marianaComVencida())

    it('VE-06 · "Lançar PRAZO" fica desativado até a senha do supervisor; a senha libera e o token vai em p_token_prazo', async () => {
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getByRole('alert')).toHaveTextContent('Parcela vencida')
      expect(painel()).toHaveTextContent('peça a senha do supervisor')
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.click(within(painel()).getByRole('button', { name: 'Senha do supervisor' }))
      await esperar()
      expect(senha()).toHaveTextContent('Cliente com parcela vencida')
      await darSenhaDoSupervisor()
      expect(painel()).toHaveTextContent('Liberado pelo supervisor')
      expect(botaoLancarPrazo()).toBeEnabled()
      fireEvent.click(botaoLancarPrazo())
      await esperar()
      expect(estado.finalizar).toHaveLength(0) // a senha foi pedida antes: nada gravado ainda
      await finalizarPeloBotao()
      expect(estado.finalizar).toHaveLength(1)
      expect(estado.finalizar[0]).toMatchObject({ p_token_prazo: expect.stringMatching(/^tok-.*venda\.prazo_cliente_vencido$/), p_prazo: { parcelas: 1 } })
      expect(daVenda(v).situacao).toBe('finalizada')
      expect(estado.srv.titulos).toHaveLength(1)
    })

    it('VE-06 · senha errada fica na janela da senha; Esc nela volta ao pagamento sem liberar', async () => {
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.click(within(painel()).getByRole('button', { name: 'Senha do supervisor' }))
      await esperarSenha()
      fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '9999' } })
      fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
      await esperar(6)
      expect(within(senha()).getByText('Senha incorreta')).toBeInTheDocument()
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
      await esperar(6)
      expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
      expect(janela()).toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeDisabled()
      expect(painel()).not.toHaveTextContent('Liberado pelo supervisor')
      expect(within(painel()).queryByText('Senha incorreta')).not.toBeInTheDocument()
    })

    it('VE-06 · só teclado: Enter no valor pede a senha; com a senha o Enter seguinte lança', async () => {
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.keyDown(campoValor(), { key: 'Enter' })
      await esperar()
      await darSenhaDoSupervisor()
      expect(painel()).toHaveTextContent('Liberado pelo supervisor')
      expect(within(janela()).queryByRole('button', { name: /^Remover PRAZO/ })).not.toBeInTheDocument()
      fireEvent.keyDown(campoValor(), { key: 'Enter' })
      await esperar()
      expect(within(janela()).getByRole('button', { name: /^Remover PRAZO/ })).toBeInTheDocument()
    })

    it('VE-06 · a autorização passou dos 2 minutos: o banco recusa o token, a tela esquece, pede a senha de novo uma vez e fecha a venda', async () => {
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.click(within(painel()).getByRole('button', { name: 'Senha do supervisor' }))
      await darSenhaDoSupervisor()
      fireEvent.click(botaoLancarPrazo())
      await esperar()
      estado.srv.expirarTokens() // passaram os 2 minutos entre a senha e o Finalizar
      await finalizarPeloBotao()
      // 2ª tentativa sem token → o banco pede a senha de novo (venda.prazo_cliente_vencido)
      expect(await esperarSenha()).toHaveTextContent('Cliente com parcela vencida')
      await darSenhaDoSupervisor()
      await waitFor(() => expect(daVenda(v).situacao).toBe('finalizada'))
      expect(estado.finalizar).toHaveLength(3)
      expect(estado.finalizar[0]).toMatchObject({ p_token_prazo: expect.any(String) })
      expect(estado.finalizar[1]).not.toHaveProperty('p_token_prazo')
      expect(estado.finalizar[2].p_token_prazo).toEqual(expect.stringMatching(/^tok-/))
      expect(estado.finalizar[2].p_token_prazo).not.toBe(estado.finalizar[0].p_token_prazo)
    })

    it('VE-06 · o token que o banco recusa de novo não vira laço: a segunda recusa aparece como erro', async () => {
      vendaDe100()
      estado.recusar = () => new ErroRpc('token_expirado', 'A autorização expirou. Peça a senha de novo')
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      fireEvent.click(within(painel()).getByRole('button', { name: 'Senha do supervisor' }))
      await darSenhaDoSupervisor()
      fireEvent.click(botaoLancarPrazo())
      await esperar()
      await finalizarPeloBotao()
      // 1ª: token da tela (recusado) → esquece → 2ª sem token: o banco (falso) continua dizendo token_expirado → erro na janela
      expect(estado.finalizar).toHaveLength(2)
      expect(within(janela()).getByRole('alert')).toHaveTextContent('A autorização expirou')
    })

    it('VE-06 · quem tem venda.prazo_cliente_vencido libera sozinho: sem senha e sem token', async () => {
      definirSessaoTeste({
        nome: 'Carla',
        perfil: 'supervisor_caixa',
        loja: LOJA_PNZ,
        terminal: TERMINAL_01,
        permissoes: ['caixa.vender', 'venda.prazo', 'venda.prazo_cliente_vencido'],
      })
      estado.srv.liberarVencidoSemSenha()
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(painel()).toHaveTextContent('Seu perfil libera a venda a prazo')
      expect(within(painel()).queryByRole('button', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
      expect(botaoLancarPrazo()).toBeEnabled()
      fireEvent.click(botaoLancarPrazo())
      await esperar()
      await finalizarPeloBotao()
      expect(estado.finalizar[0]).not.toHaveProperty('p_token_prazo')
      expect(daVenda(v).situacao).toBe('finalizada')
    })

    it('VE-06 · o banco ainda pede a senha na finalização (a tela achava que o perfil liberava): abre a senha e fecha com o token', async () => {
      definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender', 'venda.prazo', 'venda.prazo_cliente_vencido'] })
      const v = vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      await pagarComPrazo() // a tela deixa lançar: acha que o perfil libera
      await finalizarPeloBotao()
      await darSenhaDoSupervisor()
      await waitFor(() => expect(daVenda(v).situacao).toBe('finalizada'))
      expect(estado.finalizar).toHaveLength(2)
      expect(estado.finalizar[1]).toMatchObject({ p_token_prazo: expect.stringMatching(/^tok-/) })
    })

    it('VE-06 · outro cliente na venda (F1) pede a senha de novo e o PRAZO lançado do anterior sai', async () => {
      estado.srv.definirPrazo(RAFAEL.id, { limite: 500, emAberto: [{ valor: 100, vencimento: '2026-11-01' }] })
      function Casca() {
        const [cliente, setCliente] = useState<{ id: string; nome: string } | null>({ id: MARIANA.id, nome: MARIANA.nome })
        return (
          <>
            <button onClick={() => setCliente({ id: RAFAEL.id, nome: RAFAEL.nome })}>trocar cliente</button>
            <FormasPagamento aberta venda={{ id: 'v', total: 100, creditoTroca: 0, cliente }} aoFechar={() => {}} aoFinalizar={() => {}} aoIdentificarCliente={() => {}} />
          </>
        )
      }
      render(
        <MemoryRouter initialEntries={['/caixa/x']}>
          <Routes>
            <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
              <Route path="x" element={<Casca />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      )
      await esperar()
      await within(janela()).findByRole('option', { name: 'PRAZO' })
      await escolherForma('PRAZO')
      fireEvent.click(within(painel()).getByRole('button', { name: 'Senha do supervisor' }))
      await darSenhaDoSupervisor()
      fireEvent.click(botaoLancarPrazo())
      await esperar()
      expect(within(janela()).getByRole('button', { name: /^Remover PRAZO/ })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'trocar cliente' }))
      await esperar()
      expect(within(janela()).queryByRole('button', { name: /^Remover PRAZO/ })).not.toBeInTheDocument()
      await escolherForma('PRAZO')
      expect(painel()).toHaveTextContent('A prazo · Rafael Coelho Nunes')
      expect(painel()).not.toHaveTextContent('Liberado pelo supervisor')
      expect(botaoLancarPrazo()).toBeDisabled()
    })
  })

  describe('consulta do cliente e do dia', () => {
    it('VE-06 · a consulta do cliente falha: avisa, não lança e "Tentar de novo" consulta outra vez', async () => {
      marianaEmDia()
      vendaDe100()
      estado.falharFicha = (n) => n === 0
      montar()
      await esperar()
      await abrirPagamento()
      await escolherForma('PRAZO')
      expect(within(painel()).getByRole('alert')).toHaveTextContent('Não foi possível consultar o cliente')
      expect(botaoLancarPrazo()).toBeDisabled()
      fireEvent.click(within(painel()).getByRole('button', { name: 'Tentar de novo' }))
      await esperar()
      expect(painel()).toHaveTextContent('Limite')
      expect(botaoLancarPrazo()).toBeEnabled()
    })

    it('VE-06 · a venda a prazo desligada nas Configurações: a forma PRAZO nem aparece', async () => {
      estado.srv.configurar({ prazoLigada: false })
      vendaDe100()
      montar()
      await esperar()
      await abrirPagamento()
      expect(within(janela()).queryByRole('option', { name: 'PRAZO' })).not.toBeInTheDocument()
    })
  })

  it('VE-06 · PRAZO sem cliente no banco: se a tela deixasse passar, o banco recusa e a venda segue aberta', async () => {
    // a recusa existe nas duas pontas: aqui o banco diz cliente_obrigatorio para o PRAZO sem cliente
    const v = vendaDe100(null)
    expect(() =>
      estado.srv.finalizar(v, [{ forma_id: 'f-prz', valor: 100 }], 0, 0, null, null, { parcelas: 1, primeiro_vencimento: '2026-12-31' }),
    ).toThrow('Venda a prazo exige o cliente identificado (F1)')
    expect(daVenda(v).situacao).toBe('aberta')
  })
})
