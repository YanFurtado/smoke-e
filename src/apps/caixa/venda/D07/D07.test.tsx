// D07 · Formas de pagamento, aberta pelo F3 da venda de verdade (D04 + moldura), com o banco em memória
// (servidor-falso.ts) que segue as regras de finalizar_venda: troco só em forma que aceita, saldo do
// cliente, desconto acima do limite com token de uso único, crédito de troca, número da loja e baixa da frente.
// A regra de dinheiro de verdade mora no banco; aqui se prova o que a tela manda (valores, token) e mostra.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '../D04/Tela'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { lerDesconto, lerDinheiro, recusaDoPagamento, resumir, textoValor } from './calculo'
import { dadosDoCupom } from './impressao'
import * as bancoD07 from './banco'
import { FormasPagamento } from './FormasPagamento'
import { useState } from 'react'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso, finalizar: [] as Record<string, unknown>[] }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('../D04/rpc-falso')
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const falso = rpcFalso(() => estado.srv)
  return {
    ...real,
    ...falso,
    // guarda o que a tela mandou ao banco (valores, desconto, token)
    finalizarVenda: async (a: Record<string, unknown>) => {
      estado.finalizar.push(a)
      return falso.finalizarVenda(a)
    },
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
  }
})
vi.mock('../D04/banco', async (original) => ({ ...(await original<typeof import('../D04/banco')>()), assinarLoja: () => () => {} }))
// A emissão da NFC-e (N02) tem testes próprios (fiscal/N02); aqui só se prova que a D04 abre a janela, com a nota certa, no lugar da D10.
vi.mock('@/apps/caixa/fiscal/N02', async () => {
  const { createElement } = await import('react')
  return {
    JanelaEmitindoNfce: ({ nfceId, vendaId, aoFechar }: { nfceId: string; vendaId: string; aoFechar: (como: string) => void }) =>
      createElement(
        'div',
        { role: 'dialog', 'aria-label': 'Emitindo NFC-e', 'data-nfce': nfceId, 'data-venda': vendaId },
        createElement('button', { type: 'button', onClick: () => aoFechar('aguardando') }, 'Voltar à venda'),
      ),
  }
})
const disp = vi.hoisted(() => ({ gaveta: vi.fn(), imprimir: vi.fn() }))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  abrirGavetaSeDinheiro: disp.gaveta,
  imprimir: disp.imprimir,
}))

const T1 = TERMINAL_01.id
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }

function Endereco() {
  const l = useLocation()
  const f = l.state as { aviso?: string; tom?: string; texto?: string } | null
  return <p data-testid="endereco">{`${l.pathname}|${f?.aviso ?? ''}|${f?.tom ?? ''}|${f?.texto ?? ''}`}</p>
}

function montar(inicial = '/caixa/venda') {
  return render(
    <MemoryRouter initialEntries={[inicial]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route index element={<p>CAIXA LIVRE</p>} />
          <Route path="venda" element={<VendaEmAndamento />} />
          <Route path="nfce/venda" element={<VendaEmAndamento />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const janela = () => screen.getByRole('dialog', { name: 'Formas de pagamento' })
const campoValor = () => within(janela()).getByRole('textbox', { name: 'Valor' })
const selecaoForma = () => within(janela()).getByRole('combobox', { name: 'Forma' }) as HTMLSelectElement
const nomeForma = () => selecaoForma().selectedOptions[0].textContent

async function abrirPagamento() {
  fireEvent.keyDown(document.body, { key: 'F3' })
  await esperar()
  await within(janela()).findByRole('option', { name: 'Dinheiro' })
}
async function lancar(forma: string, valor: string) {
  const opcao = within(selecaoForma()).getByRole('option', { name: new RegExp(`^${forma}`) }) as HTMLOptionElement
  fireEvent.change(selecaoForma(), { target: { value: opcao.value } })
  fireEvent.change(campoValor(), { target: { value: valor } })
  fireEvent.keyDown(campoValor(), { key: 'Enter' })
  await esperar()
}
async function aplicarDesconto(texto: string) {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F8' })
  await esperar()
  const ajuste = screen.getByRole('dialog', { name: 'Desconto e acréscimo' })
  fireEvent.change(within(ajuste).getByRole('textbox', { name: 'Desconto' }), { target: { value: texto } })
  fireEvent.click(within(ajuste).getByRole('button', { name: /Aplicar/ }))
  await esperar()
}
/** D10: o DAV fechou e a pré-visualização do cupom ocupa a tela (a bobina "Cupom DAV"). */
const previa = () => screen.findByRole('document', { name: 'Cupom DAV' })
const apertar = async (tecla: string) => {
  fireEvent.keyDown(document.body, { key: tecla })
  await esperar(6)
}
const linhaResumo = (rotulo: string) => {
  const dt = within(janela()).getByText(rotulo, { selector: 'dt, dt *' })
  return (dt.closest('dt') as HTMLElement).nextElementSibling as HTMLElement
}
const finalizarPeloBotao = async () => {
  fireEvent.click(within(janela()).getByRole('button', { name: /Finalizar/ }))
  await esperar(8)
}

/** Venda de R$ 100,00 (7 itens) no terminal 01. */
function vendaDe100(tipo: 'dav' | 'nfce' = 'dav') {
  const v = estado.srv.abrirVenda(T1, tipo)
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    estado.srv.lancar(v, p, q)
  return v
}
const daVenda = (id: string) => estado.srv.vendas.find((x) => x.id === id)!

describe('VE-05 · Enter antes de as formas carregarem', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.finalizar = []
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => vi.restoreAllMocks())

  const abrirComFormasLentas = async () => {
    let liberar = () => {}
    const espera = new Promise<void>((ok) => (liberar = ok))
    const real = bancoD07.lerFormas
    const espia = vi.spyOn(bancoD07, 'lerFormas').mockImplementation(async (...a) => {
      await espera
      return real(...a)
    })
    vendaDe100()
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F3' })
    await esperar()
    return {
      soltar: async () => {
        liberar()
        await esperar(6)
        espia.mockRestore()
      },
    }
  }

  test('o Enter fica guardado e lança o valor digitado quando as formas chegam', async () => {
    const { soltar } = await abrirComFormasLentas()
    fireEvent.change(campoValor(), { target: { value: '120' } })
    fireEvent.keyDown(campoValor(), { key: 'Enter' })
    fireEvent.keyDown(campoValor(), { key: 'Enter' }) // o segundo não finaliza nada: ainda não havia pagamento
    await esperar()
    expect(linhaResumo('Pago').textContent).toBe('0,00')
    await soltar()
    expect(linhaResumo('Pago').textContent).toBe('120,00')
    expect(linhaResumo('Troco').textContent).toBe('20,00')
    expect(estado.finalizar).toHaveLength(0)
  })

  test('mudou o valor depois do Enter: nada é lançado sozinho', async () => {
    const { soltar } = await abrirComFormasLentas()
    fireEvent.keyDown(campoValor(), { key: 'Enter' })
    fireEvent.change(campoValor(), { target: { value: '40' } })
    await soltar()
    expect(linhaResumo('Pago').textContent).toBe('0,00')
  })
})

describe('D07 · Formas de pagamento', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.finalizar = []
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-05 · Pix 45 + Dinheiro 60 numa venda de R$ 100,00 com desconto de R$ 5,00: troco R$ 10,00; grava, abre a gaveta, imprime o DAV e volta ao Caixa livre', async () => {
    const v = vendaDe100()
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await abrirPagamento()
    expect(within(janela()).getByLabelText('Total da venda')).toHaveTextContent('R$ 100,00')
    expect(within(janela()).getByText('Mariana Albuquerque')).toBeInTheDocument()
    await aplicarDesconto('5') // 5% é o limite: não pede senha
    expect(linhaResumo('Restante')).toHaveTextContent('95,00')
    expect(campoValor()).toHaveValue('95,00') // o restante já vem no valor
    await lancar('Pix', '45')
    expect(campoValor()).toHaveValue('50,00')
    await lancar('Dinheiro', '60,00')
    expect(linhaResumo('Pago')).toHaveTextContent('105,00')
    expect(linhaResumo('Restante')).toHaveTextContent('0,00')
    expect(linhaResumo('Troco')).toHaveTextContent('10,00')

    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', numero: 1, troco: 10, desconto: 5 })
    expect(daVenda(v).pagamentos.map((p) => [p.forma, p.valor])).toEqual([
      ['Pix', 45],
      ['Dinheiro', 60],
    ])
    // o que a tela mandou ao banco: os valores digitados (o troco é do banco), o desconto, sem token
    expect(estado.finalizar).toEqual([
      {
        p_venda_id: v,
        p_pagamentos: [
          { forma_id: 'f-pix', valor: 45 },
          { forma_id: 'f-din', valor: 60 },
        ],
        p_desconto: 5,
        p_acrescimo: 0,
      },
    ])
    expect(disp.gaveta).toHaveBeenCalledWith([
      { tipo: 'pix', valor: 45 },
      { tipo: 'dinheiro', valor: 60 },
    ])
    // D10: a pré-visualização abre sem imprimir; Enter manda o cupom à impressora e a tela volta ao Caixa livre com o aviso
    await previa()
    expect(disp.imprimir).not.toHaveBeenCalled()
    expect(estado.srv.produtos.find((p) => p.id === 'p-7702')!.frente).toBe(5) // baixa da frente
    await apertar('Enter')
    await waitFor(() => expect(disp.imprimir).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa|DAV 1 finalizado · troco R$ 10,00|positivo|'))
  })

  it('VE-05 · pagamento misto exato (Pix 40 + Débito 60) não dá troco e a gaveta não abre sem dinheiro', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '40')
    await lancar('Débito', '60')
    expect(linhaResumo('Troco')).toHaveTextContent('0,00')
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', troco: 0 })
    expect(disp.gaveta).toHaveBeenCalledWith([
      { tipo: 'pix', valor: 40 },
      { tipo: 'debito', valor: 60 },
    ]) // quem decide que não abre é a regra da gaveta (só com dinheiro), nos dispositivos
  })

  it('VE-05 · forma sem troco não aceita valor acima do restante; remover pagamento devolve o restante', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '120,00')
    expect(within(janela()).getByText('Pix não aceita troco: o valor não pode passar do restante')).toBeInTheDocument()
    expect(within(janela()).queryByRole('button', { name: /^Remover/ })).not.toBeInTheDocument()
    expect(estado.finalizar).toHaveLength(0)
    await lancar('Débito', '30')
    expect(linhaResumo('Restante')).toHaveTextContent('70,00')
    fireEvent.click(within(janela()).getByRole('button', { name: /^Remover Débito R\$\s30,00$/ }))
    await esperar()
    expect(linhaResumo('Restante')).toHaveTextContent('100,00')
    expect(within(janela()).getByRole('button', { name: /Finalizar/ })).toBeDisabled()
    // dinheiro aceita troco: 150 para 100 dá troco de 50
    await lancar('Dinheiro', '150')
    expect(linhaResumo('Troco')).toHaveTextContent('50,00')
  })

  it('VE-05 · Esc com pagamentos pergunta "Sair do pagamento?"; Não continua; Sim descarta; F3 abre de novo sem pagamentos', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '45')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Sair do pagamento' })).toHaveTextContent('Sair do pagamento?')
    fireEvent.keyDown(document.body, { key: 'n' })
    await esperar()
    expect(janela()).toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: /^Remover Pix/ })).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    fireEvent.keyDown(document.body, { key: 's' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Formas de pagamento' })).not.toBeInTheDocument()
    expect(daVenda(v).situacao).toBe('aberta')
    await abrirPagamento()
    expect(within(janela()).getByText('Nenhum pagamento lançado')).toBeInTheDocument()
  })

  it('VE-05 · Esc sem nada lançado fecha direto, sem perguntar', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('VE-05 · só teclado: ↑↓ trocam a forma, Enter lança, Enter de novo finaliza', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    expect(nomeForma()).toBe('Dinheiro')
    expect(campoValor()).toHaveFocus()
    fireEvent.keyDown(campoValor(), { key: 'ArrowDown' })
    expect(nomeForma()).toBe('Pix')
    fireEvent.keyDown(campoValor(), { key: 'ArrowUp' })
    fireEvent.keyDown(campoValor(), { key: 'ArrowUp' }) // dá a volta na lista
    expect(nomeForma()).toBe('PRAZO')
    fireEvent.keyDown(campoValor(), { key: 'ArrowDown' })
    expect(nomeForma()).toBe('Dinheiro')
    fireEvent.change(campoValor(), { target: { value: '100' } })
    fireEvent.keyDown(campoValor(), { key: 'Enter' }) // lança
    await esperar()
    expect(daVenda(v).situacao).toBe('aberta')
    expect(campoValor()).toHaveValue('')
    fireEvent.keyDown(campoValor(), { key: 'Enter' }) // quitado: finaliza
    await esperar(8)
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', numero: 1, troco: 0 })
  })

  it('VE-05 · desconto acima do limite (F8, 10%) pede a senha do supervisor ao finalizar; Esc volta ao pagamento; senha errada recusada; certa finaliza com o token', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await aplicarDesconto('10%')
    expect(linhaResumo('Restante')).toHaveTextContent('90,00')
    await lancar('Dinheiro', '90')
    await finalizarPeloBotao()
    // 1ª tentativa sem token: o banco recusa e a tela abre a D09
    expect(estado.finalizar).toHaveLength(1)
    expect(estado.finalizar[0]).not.toHaveProperty('p_token_desconto')
    let senha = screen.getByRole('dialog', { name: 'Senha do supervisor' })
    expect(senha).toHaveTextContent('Desconto de 10% acima do limite sem senha')
    expect(senha).toHaveTextContent('Venda de R$ 100,00 · desconto de R$ 10,00')
    expect(daVenda(v).situacao).toBe('aberta')
    await within(senha).findByText('Carla')

    // Esc na senha volta ao pagamento, nada foi gravado
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(janela()).toBeInTheDocument()
    expect(daVenda(v).situacao).toBe('aberta')
    await finalizarPeloBotao()
    senha = screen.getByRole('dialog', { name: 'Senha do supervisor' })
    await within(senha).findByText('Carla')

    // senha errada: recusada, a venda continua aberta
    const autorizar = () => fireEvent.click(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByRole('button', { name: /Autorizar/ }))
    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '9999' } })
    autorizar()
    await esperar(8)
    expect(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByText('Senha incorreta')).toBeInTheDocument()
    expect(daVenda(v).situacao).toBe('aberta')
    expect(estado.finalizar.at(-1)).not.toHaveProperty('p_token_desconto')

    // senha certa: o token vai junto e a venda fecha com o desconto
    fireEvent.change(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    autorizar()
    await esperar(10)
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', desconto: 10, troco: 0 })
    expect(estado.finalizar.at(-1)).toMatchObject({ p_desconto: 10, p_token_desconto: expect.stringMatching(/^tok-/) })
    expect(disp.gaveta).toHaveBeenCalledTimes(1)
  })

  it('VE-05 · o token do desconto é de uso único: valendo uma vez, a mesma senha não fecha outra venda sem pedir de novo', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await aplicarDesconto('10%')
    await lancar('Dinheiro', '90')
    await finalizarPeloBotao()
    await within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).findByText('Carla')
    fireEvent.change(screen.getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: /Autorizar/ }))
    await esperar(10)
    expect(daVenda(v).situacao).toBe('finalizada')
    const token = String(estado.finalizar.at(-1)!.p_token_desconto)
    // outra venda com desconto acima do limite tentando reaproveitar o mesmo token: o banco recusa
    const v2 = estado.srv.abrirVenda(T1)
    estado.srv.lancar(v2, 'p-6264', 2)
    expect(() => estado.srv.finalizar(v2, [{ forma_id: 'f-din', valor: 9 }], 1, 0, token)).toThrow('Esta função pede a senha do supervisor')
  })

  it('VE-05 · desconto maior que o total é recusado na tela e acréscimo soma ao restante', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F8' })
    await esperar()
    const ajuste = screen.getByRole('dialog', { name: 'Desconto e acréscimo' })
    fireEvent.change(within(ajuste).getByRole('textbox', { name: 'Desconto' }), { target: { value: '150' } })
    fireEvent.click(within(ajuste).getByRole('button', { name: /Aplicar/ }))
    await esperar()
    expect(within(ajuste).getByText('O desconto não pode passar do total')).toBeInTheDocument()
    fireEvent.change(within(ajuste).getByRole('textbox', { name: 'Desconto' }), { target: { value: '' } })
    fireEvent.change(within(ajuste).getByRole('textbox', { name: 'Acréscimo' }), { target: { value: '2,50' } })
    fireEvent.click(within(ajuste).getByRole('button', { name: /Aplicar/ }))
    await esperar()
    expect(linhaResumo('Acréscimo')).toHaveTextContent('2,50')
    expect(linhaResumo('Restante')).toHaveTextContent('102,50')
  })

  it('VE-05 · Crédito do cliente só aparece com cliente com saldo e não passa do saldo', async () => {
    const v = vendaDe100()
    // sem cliente: não há a forma
    const semCliente = montar()
    await esperar()
    await abrirPagamento()
    expect(within(janela()).queryByRole('option', { name: /Crédito do cliente/ })).not.toBeInTheDocument()
    semCliente.unmount()

    // cliente sem saldo: também não
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await abrirPagamento()
    expect(within(janela()).queryByRole('option', { name: /Crédito do cliente/ })).not.toBeInTheDocument()
  })

  it('VE-05 · Crédito do cliente com saldo de R$ 30,00: mostra o saldo, recusa R$ 30,01, aceita R$ 30,00 e baixa o saldo ao finalizar', async () => {
    const v = vendaDe100()
    estado.srv.definirCliente(v, MARIANA)
    estado.srv.definirSaldo(MARIANA.id, 30)
    montar()
    await esperar()
    await abrirPagamento()
    expect(within(janela()).getByRole('option', { name: /^Crédito do cliente · saldo R\$\s30,00$/ })).toBeInTheDocument()
    await lancar('Crédito do cliente', '30,01')
    expect(within(janela()).getByText(/O valor passa do saldo do cliente \(R\$ 30,00\)/)).toBeInTheDocument()
    expect(within(janela()).queryByRole('button', { name: /^Remover/ })).not.toBeInTheDocument()
    await lancar('Crédito do cliente', '30,00')
    expect(linhaResumo('Restante')).toHaveTextContent('70,00')
    // saldo já usado: mais um lançamento do crédito passa do saldo
    await lancar('Crédito do cliente', '1')
    expect(within(janela()).getByText(/O valor passa do saldo do cliente/)).toBeInTheDocument()
    await lancar('Pix', '70')
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada' })
    expect(estado.srv.saldoDoCliente(MARIANA.id)).toBe(0)
    expect(estado.finalizar[0].p_pagamentos).toEqual([
      { forma_id: 'f-ccl', valor: 30 },
      { forma_id: 'f-pix', valor: 70 },
    ])
  })

  it('VE-05 · Crédito de troca (D07b): aparece como primeira linha, abate o total e o resto vai em outra forma', async () => {
    const v = vendaDe100()
    estado.srv.definirCreditoTroca(v, 47.5)
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await abrirPagamento()
    const lista = within(janela()).getByRole('region', { name: 'Pagamentos lançados' })
    expect(within(lista).getAllByRole('listitem')[0]).toHaveTextContent('Crédito de troca')
    expect(within(lista).getAllByRole('listitem')[0]).toHaveTextContent('47,50')
    expect(within(lista).getAllByRole('listitem')[0].querySelector('button')).toBeNull() // o banco aplica sozinho: sem remover
    expect(linhaResumo('Pago')).toHaveTextContent('47,50')
    expect(linhaResumo('Restante')).toHaveTextContent('52,50')
    expect(campoValor()).toHaveValue('52,50')
    await lancar('Pix', '52,50')
    expect(linhaResumo('Pago')).toHaveTextContent('100,00')
    expect(linhaResumo('Restante')).toHaveTextContent('0,00')
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', troco: 0 })
    expect(estado.finalizar[0].p_pagamentos).toEqual([{ forma_id: 'f-pix', valor: 52.5 }])
  })

  it('VE-05 · sobra da troca: crédito de R$ 120,00 numa venda de R$ 100,00 exige o cliente e vira crédito dele ao finalizar', async () => {
    const v = vendaDe100()
    estado.srv.definirCreditoTroca(v, 120)
    montar()
    await esperar()
    await abrirPagamento()
    expect(linhaResumo('Sobra da troca → crédito')).toHaveTextContent('20,00')
    expect(linhaResumo('Restante')).toHaveTextContent('0,00')
    expect(within(janela()).getByText('A sobra da troca vira crédito do cliente')).toBeInTheDocument()
    // sem cliente o banco recusa e a tela mostra a mensagem
    await finalizarPeloBotao()
    expect(within(janela()).getByText('A sobra da troca vira crédito: identifique o cliente (F1)')).toBeInTheDocument()
    expect(daVenda(v).situacao).toBe('aberta')
  })

  it('VE-05 · sobra da troca com cliente: finaliza sem outro pagamento e o saldo do cliente sobe R$ 20,00', async () => {
    const v = vendaDe100()
    estado.srv.definirCreditoTroca(v, 120)
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await abrirPagamento()
    expect(within(janela()).queryByText('A sobra da troca vira crédito do cliente')).not.toBeInTheDocument()
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', troco: 0 })
    expect(estado.srv.saldoDoCliente(MARIANA.id)).toBe(20)
    expect(estado.finalizar[0].p_pagamentos).toEqual([])
  })

  it('VE-05 · PRAZO aparece na lista e, sem cliente, a D08 pede o F1 em vez de lançar (o resto do fluxo é da D08, em D08/D08.test.tsx)', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('PRAZO', '100')
    expect(within(janela()).getByText('Venda a prazo exige o cliente identificado')).toBeInTheDocument()
    expect(within(janela()).queryByRole('button', { name: /^Remover PRAZO/ })).not.toBeInTheDocument()
    expect(estado.finalizar).toHaveLength(0)
  })

  it('VE-05 · erro do banco (sem estoque na frente) aparece na janela e a venda segue aberta', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    estado.srv.produtos.find((p) => p.id === 'p-7702')!.frente = 0 // saiu pela outra janela
    await finalizarPeloBotao()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Sem estoque na frente de loja')
    expect(daVenda(v).situacao).toBe('aberta')
    expect(disp.gaveta).not.toHaveBeenCalled()
  })

  it('VE-05 · impressora falha: a venda fica finalizada e o aviso vai para o Caixa livre', async () => {
    const v = vendaDe100()
    disp.imprimir.mockRejectedValue(new Error('Impressora desligada'))
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    expect(daVenda(v).situacao).toBe('finalizada')
    // D10: Enter imprime e a impressora falha; a tela segue na prévia com o motivo e "Imprimir de novo"; Esc volta com o aviso
    await previa()
    await apertar('Enter')
    expect(screen.getByRole('alert')).toHaveTextContent('Impressora desligada')
    expect(screen.getByRole('button', { name: /Imprimir de novo/ })).toBeEnabled()
    await apertar('Escape')
    await waitFor(() =>
      expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa|DAV 1 finalizado · cupom não impresso|aviso|Impressora desligada'),
    )
  })

  it('VE-05 · F3 sem item no cupom não abre o pagamento', async () => {
    estado.srv.abrirVenda(T1)
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F3' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Formas de pagamento' })).not.toBeInTheDocument()
  })

  it('VE-05 · NFC-e: finaliza com o número da série, fica aguardando autorização e não imprime o cupom DAV', async () => {
    const v = vendaDe100('nfce')
    montar('/caixa/nfce/venda')
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '100')
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'aguardando_autorizacao', numero: 1 })
    expect(disp.imprimir).not.toHaveBeenCalled()
    // a N02 abre com a nota que o finalizar_venda devolveu (e não a pré-visualização do cupom DAV)
    const emissao = await screen.findByRole('dialog', { name: 'Emitindo NFC-e' })
    expect(emissao).toHaveAttribute('data-nfce', 'nfce-1')
    expect(emissao).toHaveAttribute('data-venda', v)
    fireEvent.click(within(emissao).getByRole('button', { name: 'Voltar à venda' }))
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/nfce|NFC-e 1/1 finalizada · aguardando autorização|aviso|Retome pelo aviso'))
  })
})

describe('D07 · cliente trocado dentro do pagamento', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.srv.definirSaldo(MARIANA.id, 30)
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
  })
  afterEach(() => reiniciarSessaoTeste())

  function Casca() {
    const [cliente, setCliente] = useState<{ id: string; nome: string } | null>({ id: MARIANA.id, nome: MARIANA.nome })
    return (
      <>
        <button onClick={() => setCliente(null)}>tirar cliente</button>
        <FormasPagamento aberta venda={{ id: 'v', total: 100, creditoTroca: 0, cliente }} aoFechar={() => {}} aoFinalizar={() => {}} aoIdentificarCliente={() => {}} />
      </>
    )
  }

  it('VE-05 · tirar o cliente (F1) some com o Crédito do cliente e descarta o que estava lançado nele', async () => {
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
    await within(janela()).findByRole('option', { name: /Crédito do cliente/ })
    await lancar('Crédito do cliente', '30')
    await lancar('Pix', '20')
    expect(linhaResumo('Restante')).toHaveTextContent('50,00')
    fireEvent.click(screen.getByRole('button', { name: 'tirar cliente' }))
    await esperar()
    expect(within(janela()).queryByRole('option', { name: /Crédito do cliente/ })).not.toBeInTheDocument()
    expect(within(janela()).queryByRole('button', { name: /^Remover Crédito do cliente/ })).not.toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: /^Remover Pix/ })).toBeInTheDocument()
    expect(linhaResumo('Restante')).toHaveTextContent('80,00')
  })
})

describe('D07 · contas do pagamento', () => {
  it('lê dinheiro como o operador digita', () => {
    expect(lerDinheiro('60')).toBe(60)
    expect(lerDinheiro('60,5')).toBe(60.5)
    expect(lerDinheiro('1.234,50')).toBe(1234.5)
    expect(lerDinheiro('R$ 10,00')).toBe(10)
    expect(lerDinheiro('60.50')).toBe(60.5)
    expect(lerDinheiro('6o')).toBeNull()
    expect(lerDinheiro('')).toBeNull()
    expect(textoValor(0.1 + 0.2)).toBe('0,30')
  })

  it('desconto em reais ou em %', () => {
    expect(lerDesconto('5', 100)).toBe(5)
    expect(lerDesconto('8%', 100)).toBe(8)
    expect(lerDesconto('7,5%', 33.33)).toBe(2.5)
    expect(lerDesconto('', 100)).toBe(0)
    expect(lerDesconto('abc', 100)).toBeNull()
  })

  const p = (valor: number, aceitaTroco = false) => ({ chave: String(valor), formaId: 'f', nome: 'X', tipo: 'pix', aceitaTroco, valor })

  it('restante e troco em centavos: R$ 100,00 − R$ 5,00 de desconto, Pix 45 + Dinheiro 60 = troco R$ 10,00', () => {
    expect(resumir({ total: 100, creditoTroca: 0, desconto: 5, acrescimo: 0, pagamentos: [p(45), p(60, true)] })).toEqual({
      aPagar: 95,
      troca: 0,
      sobra: 0,
      pago: 105,
      restante: 0,
      troco: 10,
    })
    expect(resumir({ total: 0.3, creditoTroca: 0, desconto: 0, acrescimo: 0, pagamentos: [p(0.1), p(0.2)] }).restante).toBe(0) // sem erro de ponto flutuante
    expect(resumir({ total: 100, creditoTroca: 0, desconto: 0, acrescimo: 2.5, pagamentos: [p(100)] })).toMatchObject({ aPagar: 102.5, restante: 2.5 })
  })

  it('crédito de troca abate primeiro; o que passa do total é a sobra', () => {
    expect(resumir({ total: 100, creditoTroca: 30, desconto: 0, acrescimo: 0, pagamentos: [] })).toMatchObject({ troca: 30, sobra: 0, pago: 30, restante: 70 })
    expect(resumir({ total: 100, creditoTroca: 47.5, desconto: 0, acrescimo: 0, pagamentos: [p(52.5)] })).toMatchObject({ pago: 100, restante: 0, troco: 0 })
    expect(resumir({ total: 100, creditoTroca: 120, desconto: 0, acrescimo: 0, pagamentos: [] })).toMatchObject({ troca: 100, sobra: 20, restante: 0, troco: 0 })
    // configuração desligada: a sobra soma ao troco e não é crédito
    expect(resumir({ total: 100, creditoTroca: 120, desconto: 0, acrescimo: 0, pagamentos: [], sobraViraCredito: false })).toMatchObject({ troca: 100, sobra: 0, restante: 0, troco: 20 })
    expect(resumir({ total: 100, creditoTroca: 120, desconto: 0, acrescimo: 0, pagamentos: [p(0.5, true)], sobraViraCredito: false }).troco).toBe(20.5)
  })

  it('recusas iguais às do banco', () => {
    const r = resumir({ total: 100, creditoTroca: 0, desconto: 0, acrescimo: 0, pagamentos: [] })
    const pix = { id: 'p', nome: 'Pix', tipo: 'pix', aceita_troco: false, saldo_cliente: 0 }
    const din = { id: 'd', nome: 'Dinheiro', tipo: 'dinheiro', aceita_troco: true, saldo_cliente: 0 }
    const ccl = { id: 'c', nome: 'Crédito do cliente', tipo: 'credito_cliente', aceita_troco: false, saldo_cliente: 30 }
    expect(recusaDoPagamento(pix, 100.01, r, [])).toBe('Pix não aceita troco: o valor não pode passar do restante')
    expect(recusaDoPagamento(pix, 100, r, [])).toBeNull()
    expect(recusaDoPagamento(din, 150, r, [])).toBeNull()
    expect(recusaDoPagamento(din, 0, r, [])).toBe('Informe um valor maior que zero')
    expect(recusaDoPagamento(din, null, r, [])).toBe('Informe um valor maior que zero')
    expect(recusaDoPagamento(ccl, 30.01, r, [])).toBe('O valor passa do saldo do cliente (R$ 30,00)')
    expect(recusaDoPagamento(ccl, 30, r, [])).toBeNull()
    const quitada = resumir({ total: 100, creditoTroca: 0, desconto: 0, acrescimo: 0, pagamentos: [p(100)] })
    expect(recusaDoPagamento(din, 10, quitada, [])).toBe('Não falta nada a pagar')
    // crédito do cliente: o saldo vale para a soma dos lançamentos
    const usado = [{ ...p(20), tipo: 'credito_cliente' }]
    expect(recusaDoPagamento(ccl, 10.01, r, usado)).toBe('O valor passa do saldo do cliente (R$ 30,00)')
    expect(recusaDoPagamento(ccl, 10, r, usado)).toBeNull()
  })

  it('cupom DAV com os dados do servidor: itens renumerados, cancelados à parte, desconto somado', () => {
    const srv = criarServidorFalso()
    const v = srv.abrirVenda('t1')
    srv.lancar(v, 'p-6264', 2)
    const item = srv.lancar(v, 'p-4120', 1)
    srv.lancar(v, 'p-7702', 1)
    srv.cancelarItem(item.item_id)
    srv.finalizar(v, [{ forma_id: 'f-din', valor: 40 }], 1)
    const d = dadosDoCupom(srv.detalhe(v) as never)
    expect(d.numero).toBe(1)
    expect(d.itens.map((i) => [i.numero, i.codigo, i.quantidade])).toEqual([
      [1, '006264', 2],
      [2, '007702', 1],
    ])
    expect(d.cancelados?.map((i) => i.codigo)).toEqual(['004120'])
    expect(d.desconto).toBe(1)
    expect(d.pagamentos).toEqual([{ nome: 'Dinheiro', valor: 40 }])
    expect(d.troco).toBe(6)
    expect(d.loja.linhas).toContain('CNPJ a informar')
  })
})

