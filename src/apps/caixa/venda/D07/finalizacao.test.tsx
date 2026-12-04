// D07 · o que acontece em volta do finalizar_venda: resposta que se perde, venda trocada por baixo da janela
// (tempo real), sobra da troca somada ao troco, gaveta que não abre, Esc durante o finalizar e as senhas que o banco
// pede uma depois da outra. O banco é o servidor em memória (servidor-falso.ts), com tempo real ligado.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '../D04/Tela'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'

const estado = vi.hoisted(() => ({
  srv: null as unknown as ServidorFalso,
  finalizar: [] as Record<string, unknown>[],
  /** Recusa a chamada n (0, 1…) com este erro, sem tocar no banco. */
  recusar: null as null | ((n: number, args: Record<string, unknown>) => unknown),
  /** Segura o finalizar a caminho do banco até soltar() (a venda ainda está aberta). */
  segurar: false,
  soltar: null as null | (() => void),
  /** Atraso antes de o erro de rede chegar (dá tempo ao tempo real de trocar a venda). */
  atrasoDoErro: 0,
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
      const recusa = estado.recusar?.(n, a)
      if (recusa) throw recusa
      if (estado.segurar) await new Promise<void>((ok) => (estado.soltar = ok))
      try {
        return await falso.finalizarVenda(a)
      } catch (e) {
        if (estado.atrasoDoErro) await new Promise((ok) => setTimeout(ok, estado.atrasoDoErro))
        throw e
      }
    },
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
  }
})
// tempo real de verdade (o servidor em memória avisa cada mudança), como no canal da loja
vi.mock('../D04/banco', async (original) => ({
  ...(await original<typeof import('../D04/banco')>()),
  assinarLoja: (_loja: string, _t: unknown, _u: string, aoMudar: (m: { tabela: string; terminalId?: string }) => void) =>
    estado.srv.assinar((m) => aoMudar({ tabela: m.tabela, terminalId: m.venda.terminal_id })),
}))
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  lerSobraViraCredito: async () => estado.srv.lerConfig().sobraViraCredito,
}))
const disp = vi.hoisted(() => ({ gaveta: vi.fn(), imprimir: vi.fn() }))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  abrirGavetaSeDinheiro: disp.gaveta,
  imprimir: disp.imprimir,
}))

const T1 = TERMINAL_01.id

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
const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const janela = () => screen.getByRole('dialog', { name: 'Formas de pagamento' })
const campoValor = () => within(janela()).getByRole('textbox', { name: 'Valor' })
const linhaResumo = (rotulo: string) => {
  const dt = within(janela()).getByText(rotulo, { selector: 'dt, dt *' })
  return (dt.closest('dt') as HTMLElement).nextElementSibling as HTMLElement
}
async function abrirPagamento() {
  fireEvent.keyDown(document.body, { key: 'F3' })
  await esperar()
  await within(janela()).findByRole('option', { name: 'Dinheiro' })
}
async function lancar(forma: string, valor: string) {
  const sel = within(janela()).getByRole('combobox', { name: 'Forma' }) as HTMLSelectElement
  const opcao = within(sel).getByRole('option', { name: new RegExp(`^${forma}`) }) as HTMLOptionElement
  fireEvent.change(sel, { target: { value: opcao.value } })
  fireEvent.change(campoValor(), { target: { value: valor } })
  fireEvent.keyDown(campoValor(), { key: 'Enter' })
  await esperar()
}
const finalizarPeloBotao = async () => {
  fireEvent.click(within(janela()).getByRole('button', { name: /Finalizar/ }))
  await esperar(8)
}
function venda(itens: [string, number][]) {
  const v = estado.srv.abrirVenda(T1)
  for (const [p, q] of itens) estado.srv.lancar(v, p, q)
  return v
}
/** Venda de R$ 100,00 (7 itens). */
const vendaDe100 = () =>
  venda([
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
/** Venda de R$ 23,00. */
const vendaDe23 = () =>
  venda([
    ['p-6264', 1],
    ['p-5514', 1],
  ])
const daVenda = (id: string) => estado.srv.vendas.find((x) => x.id === id)!
const enderecoTexto = () => (screen.getByTestId('endereco').textContent ?? '').replace(/\u00a0/g, ' ')
const senha = () => screen.getByRole('dialog', { name: 'Senha do supervisor' })
/** D10: o DAV fechou e a pré-visualização do cupom ocupa a tela (a bobina "Cupom DAV"); Enter imprime e Esc volta ao Caixa livre. */
const previa = () => screen.findByRole('document', { name: 'Cupom DAV' })
const apertar = async (tecla: string) => {
  fireEvent.keyDown(document.body, { key: tecla })
  await esperar(6)
}
/** Esc na pré-visualização: volta sem imprimir (para a venda seguinte ou o Caixa livre). */
const voltarDaPrevia = async () => {
  await previa()
  await apertar('Escape')
}

describe('D07 · finalizar com a resposta perdida, venda trocada e gaveta', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.finalizar = []
    estado.recusar = null
    estado.segurar = false
    estado.soltar = null
    estado.atrasoDoErro = 0
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => {
    estado.soltar?.()
    reiniciarSessaoTeste()
  })

  it('VE-05 · finalizou, mas a resposta voltou como erro de rede: relê a venda, não cobra de novo e segue o caminho de sucesso (gaveta pelos pagamentos gravados, cupom e aviso)', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '40')
    await lancar('Dinheiro', '70') // troco de 10
    estado.srv.perderRespostaDoFinalizar()
    await finalizarPeloBotao()
    // a resposta se perdeu, a venda foi relida e o caminho de sucesso abre a pré-visualização do cupom (D10)
    await previa()
    // uma tentativa só: a tela conferiu o banco em vez de repetir
    expect(estado.finalizar).toHaveLength(1)
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', numero: 1, troco: 10 })
    // gaveta pelo que o banco gravou
    expect(disp.gaveta).toHaveBeenCalledTimes(1)
    expect(disp.gaveta).toHaveBeenCalledWith([
      { tipo: 'pix', valor: 40 },
      { tipo: 'dinheiro', valor: 70 },
    ])
    // o cupom só sai quando o operador manda (Enter na prévia), uma vez, e a tela volta ao Caixa livre com o aviso
    expect(disp.imprimir).not.toHaveBeenCalled()
    await apertar('Enter')
    await waitFor(() => expect(disp.imprimir).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado · troco R$ 10,00|positivo|'))
  })

  it('VE-05 · resposta perdida com duas vendas abertas: o tempo real troca para a Venda 2 antes do erro chegar; a Venda 1 fecha uma vez, a Venda 2 não é paga e a janela não volta com os pagamentos da 1', async () => {
    const v1 = vendaDe100()
    const v2 = vendaDe23()
    montar()
    await esperar()
    // a barra escolhe a venda com itens mais recente: vai para a Venda 1 (primeira)
    fireEvent.click(screen.getByRole('tab', { name: /Venda 1/ }))
    await esperar()
    await abrirPagamento()
    expect(within(janela()).getByLabelText('Total da venda')).toHaveTextContent('R$ 100,00')
    await lancar('Dinheiro', '100')
    estado.atrasoDoErro = 60 // o erro de rede chega depois de o tempo real já ter mostrado a Venda 2
    estado.srv.perderRespostaDoFinalizar()
    fireEvent.click(within(janela()).getByRole('button', { name: /Finalizar/ }))
    // a janela some quando a venda muda; nada de pagar a Venda 2 com o dinheiro da 1
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Formas de pagamento' })).not.toBeInTheDocument())
    expect(daVenda(v2).situacao).toBe('aberta')
    expect(estado.finalizar).toHaveLength(1)
    // a resposta perdida é conferida e vira sucesso: gaveta, cupom e aviso, na tela da Venda 2
    await waitFor(() => expect(disp.gaveta).toHaveBeenCalledWith([{ tipo: 'dinheiro', valor: 100 }]))
    // a prévia do cupom da Venda 1 ocupa a tela; Enter imprime e a tela volta para a Venda 2 (que continua aberta)
    await previa()
    expect(disp.imprimir).not.toHaveBeenCalled()
    await apertar('Enter')
    await waitFor(() => expect(disp.imprimir).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText('DAV 1 finalizado')).toBeInTheDocument())
    expect(daVenda(v1)).toMatchObject({ situacao: 'finalizada', numero: 1 })
    expect(daVenda(v2).situacao).toBe('aberta')
    // o F3 seguinte é da Venda 2, vazio
    await abrirPagamento()
    expect(within(janela()).getByLabelText('Total da venda')).toHaveTextContent('R$ 23,00')
    expect(within(janela()).getByText('Nenhum pagamento lançado')).toBeInTheDocument()
    expect(estado.finalizar).toHaveLength(1)
  })

  it('VE-05 · venda trocada por baixo (tempo real): a janela fecha em vez de pagar a outra venda', async () => {
    const v1 = vendaDe100()
    const v2 = vendaDe23()
    montar()
    await esperar()
    fireEvent.click(screen.getByRole('tab', { name: /Venda 1/ }))
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    // outra janela do mesmo terminal cancela a Venda 1: a tela passa para a Venda 2
    await act(async () => estado.srv.cancelarCupom(v1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Formas de pagamento' })).not.toBeInTheDocument())
    await esperar(6)
    expect(estado.finalizar).toHaveLength(0)
    expect(daVenda(v2).situacao).toBe('aberta')
    // o F3 abre para a Venda 2, sem os pagamentos da 1
    await abrirPagamento()
    expect(within(janela()).getByLabelText('Total da venda')).toHaveTextContent('R$ 23,00')
    expect(within(janela()).getByText('Nenhum pagamento lançado')).toBeInTheDocument()
  })

  it('VE-05 · venda única finalizada noutra janela com a janela de pagamento aberta: ela fecha e não reaparece no próximo cliente', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Pix', '100')
    await act(async () => void estado.srv.finalizar(v, [{ forma_id: 'f-pix', valor: 100 }]))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Formas de pagamento' })).not.toBeInTheDocument())
    await waitFor(() => expect(enderecoTexto()).toMatch(/^\/caixa\|/)) // sem venda aberta: Caixa livre
    expect(estado.finalizar).toHaveLength(0)
  })

  it('VE-05 · venda_nao_aberta (finalizada noutra janela, sem tempo real): relê, vê que fechou e conclui em vez de mostrar erro', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    // finalizada por outro caminho depois de a janela abrir (o servidor não avisa a tela neste instante)
    estado.srv.finalizar(v, [{ forma_id: 'f-din', valor: 100 }])
    await finalizarPeloBotao()
    expect(estado.finalizar).toHaveLength(1)
    await voltarDaPrevia()
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado|positivo|'))
    expect(disp.gaveta).toHaveBeenCalledWith([{ tipo: 'dinheiro', valor: 100 }])
  })

  it('VE-05 · erro de rede sem o banco ter gravado: mostra o erro, a venda segue aberta e dá para repetir', async () => {
    const v = vendaDe100()
    estado.recusar = (n) => (n === 0 ? new ErroRpc('sem_conexao', 'Sem conexão com o servidor') : null)
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(daVenda(v).situacao).toBe('aberta')
    expect(disp.gaveta).not.toHaveBeenCalled()
    await finalizarPeloBotao()
    await waitFor(() => expect(daVenda(v).situacao).toBe('finalizada'))
    expect(estado.finalizar).toHaveLength(2)
  })

  it('VE-05 · Esc é ignorado enquanto o finalizar está no ar (nem "Sair do pagamento?")', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    estado.segurar = true
    fireEvent.click(within(janela()).getByRole('button', { name: /Finalizar/ }))
    await esperar(6)
    expect(daVenda(v).situacao).toBe('aberta') // o pedido ainda não chegou ao banco
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar(4)
    expect(screen.queryByRole('dialog', { name: 'Sair do pagamento' })).not.toBeInTheDocument()
    expect(janela()).toBeInTheDocument()
    expect(within(janela()).getByRole('button', { name: /Finalizando/ })).toBeDisabled()
    estado.soltar?.()
    await voltarDaPrevia()
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado'))
  })

  it('VE-05 · sobra da troca com a configuração desligada: vira troco (R$ 20,00), não pede o cliente e a gaveta abre pelo troco', async () => {
    estado.srv.configurar({ sobraViraCredito: false })
    const v = vendaDe100()
    estado.srv.definirCreditoTroca(v, 120)
    montar()
    await esperar()
    await abrirPagamento()
    await waitFor(() => expect(linhaResumo('Troco')).toHaveTextContent('20,00'))
    expect(within(janela()).queryByText('Sobra da troca → crédito')).not.toBeInTheDocument()
    expect(within(janela()).queryByText('A sobra da troca vira crédito do cliente')).not.toBeInTheDocument()
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', troco: 20 })
    expect(disp.gaveta).toHaveBeenCalledWith([{ tipo: 'dinheiro', valor: 20 }])
    await voltarDaPrevia()
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado · troco R$ 20,00|positivo|'))
  })

  it('VE-05 · sobra da troca com a configuração ligada continua virando crédito: não é troco e a gaveta não abre', async () => {
    const v = vendaDe100()
    estado.srv.definirCreditoTroca(v, 120)
    estado.srv.definirCliente(v, { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' })
    montar()
    await esperar()
    await abrirPagamento()
    expect(linhaResumo('Troco')).toHaveTextContent('0,00')
    expect(linhaResumo('Sobra da troca → crédito')).toHaveTextContent('20,00')
    await finalizarPeloBotao()
    expect(daVenda(v)).toMatchObject({ situacao: 'finalizada', troco: 0 })
    expect(estado.srv.saldoDoCliente('c-mariana')).toBe(20)
    expect(disp.gaveta).toHaveBeenCalledWith([])
  })

  it('VE-05 · gaveta que não abre: o aviso "A gaveta não abriu" vai com a venda finalizada, em tom de aviso', async () => {
    vendaDe100()
    disp.gaveta.mockRejectedValue(new Error('A gaveta não abriu: a impressora do cupom não respondeu'))
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    // o aviso da gaveta fica à vista na prévia e a venda e o cupom seguem: Enter imprime e o aviso vai para o Caixa livre
    await previa()
    expect(screen.getByText('A gaveta não abriu: a impressora do cupom não respondeu')).toBeInTheDocument()
    await apertar('Enter')
    await waitFor(() =>
      expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado|aviso|A gaveta não abriu: a impressora do cupom não respondeu'),
    )
    expect(disp.imprimir).toHaveBeenCalledTimes(1)
  })

  it('VE-05 · saída sem pulso de gaveta ("sem_suporte") também avisa; gaveta não configurada ("sem_gaveta") não', async () => {
    vendaDe100()
    disp.gaveta.mockResolvedValue('sem_suporte')
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    await voltarDaPrevia()
    await waitFor(() => expect(enderecoTexto()).toContain('|aviso|A gaveta não abriu: esta saída de impressão não abre a gaveta'))
  })

  it('VE-05 · gaveta não configurada não gera aviso', async () => {
    vendaDe100()
    disp.gaveta.mockResolvedValue('sem_gaveta')
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    await voltarDaPrevia()
    await waitFor(() => expect(enderecoTexto()).toContain('/caixa|DAV 1 finalizado|positivo|'))
  })

  it('VE-05 · o banco pede duas senhas em sequência (desconto e prazo vencido): cada token vai no parâmetro certo e a 3ª tentativa fecha', async () => {
    const v = vendaDe100()
    estado.recusar = (n) =>
      n === 0
        ? new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.desconto_acima_limite')
        : n === 1
          ? new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.prazo_cliente_vencido')
          : null
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    // 1ª senha: o desconto
    await within(senha()).findByText('Carla')
    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
    await esperar(10)
    // 2ª senha: o prazo vencido, com o motivo dele
    await waitFor(() => expect(senha()).toHaveTextContent('Cliente com parcela vencida'))
    await within(senha()).findByText('Carla')
    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
    await esperar(10)
    await waitFor(() => expect(daVenda(v).situacao).toBe('finalizada'))
    expect(estado.finalizar).toHaveLength(3)
    expect(estado.finalizar[0]).not.toHaveProperty('p_token_desconto')
    expect(estado.finalizar[1]).toMatchObject({ p_token_desconto: expect.stringMatching(/^tok-/) })
    expect(estado.finalizar[1]).not.toHaveProperty('p_token_prazo')
    expect(estado.finalizar[2]).toMatchObject({ p_token_desconto: estado.finalizar[1].p_token_desconto, p_token_prazo: expect.stringMatching(/^tok-/) })
    expect(estado.finalizar[2].p_token_prazo).not.toBe(estado.finalizar[2].p_token_desconto)
  })

  it('VE-05 · o banco continua pedindo a mesma senha com o token já usado: mostra o erro em vez de repetir sem fim', async () => {
    vendaDe100()
    estado.recusar = () => new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.desconto_acima_limite')
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    await within(senha()).findByText('Carla')
    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
    await esperar(10)
    expect(estado.finalizar).toHaveLength(2)
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Esta função pede a senha do supervisor')
  })

  it('VE-05 · recusa que pede uma permissão que a tela não sabe repor aparece como erro, sem abrir a senha', async () => {
    vendaDe100()
    estado.recusar = () => new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'venda.outra_coisa')
    montar()
    await esperar()
    await abrirPagamento()
    await lancar('Dinheiro', '100')
    await finalizarPeloBotao()
    expect(screen.queryByRole('dialog', { name: /Senha/ })).not.toBeInTheDocument()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Esta função pede a senha do administrador')
    expect(estado.finalizar).toHaveLength(1)
  })
})
