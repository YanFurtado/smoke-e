// D10 · Pré-visualização do cupom DAV (VE-05). A janela de verdade (PreviaCupom) dentro da moldura do caixa, com o banco em memória
// (servidor-falso.ts) devolvendo o mesmo VendaDetalhe de pre_visualizar_cupom. A impressora é um espião: o que se prova é que a prévia
// e a impressora recebem o MESMO documento, o que cada tecla faz e o que acontece quando a impressora falha.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { ErroDispositivo, type Documento } from '@/lib/dispositivos'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { PreviaCupom, type ResultadoDaPrevia } from './PreviaCupom'

const estado = vi.hoisted(() => ({
  srv: null as unknown as ServidorFalso,
  /** Falha da leitura do cupom na chamada n. */
  falharLeitura: null as null | ((n: number) => boolean),
  leituras: 0,
}))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('../D04/rpc-falso')
  const falso = rpcFalso(() => estado.srv)
  return {
    ...real,
    ...falso,
    preVisualizarCupom: async (a: Record<string, unknown>) => {
      if (estado.falharLeitura?.(estado.leituras++)) throw new real.ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return falso.preVisualizarCupom(a)
    },
  }
})
const disp = vi.hoisted(() => ({ imprimir: vi.fn(), linhas: vi.fn() }))
vi.mock('@/lib/dispositivos', async (original) => {
  const real = await original<typeof import('@/lib/dispositivos')>()
  return {
    ...real,
    imprimir: disp.imprimir,
    // espia o documento que a prévia desenha
    paraLinhasBobina: (d: Documento) => {
      disp.linhas(d)
      return real.paraLinhasBobina(d)
    },
  }
})

const T1 = TERMINAL_01.id
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }
const esperar = async (vezes = 5) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const apertar = async (tecla: string) => {
  fireEvent.keyDown(document.body, { key: tecla })
  await esperar(6)
}
const nbsp = (t: string | null) => (t ?? '').replace(/ /g, ' ')

/** Venda de R$ 100,00 com desconto de R$ 5,00, Pix 45 + Dinheiro 60 (troco R$ 10,00), um item cancelado e observação, já finalizada. */
function dav95() {
  const v = estado.srv.abrirVenda(T1)
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    estado.srv.lancar(v, p, q)
  estado.srv.definirCliente(v, MARIANA)
  estado.srv.definirObservacao(v, 'embalar para presente')
  estado.srv.finalizar(v, [
    { forma_id: 'f-pix', valor: 45 },
    { forma_id: 'f-din', valor: 60 },
  ], 5)
  return v
}

let fechou: ResultadoDaPrevia[] = []
function montar(vendaId: string, avisos: string[] = []) {
  return render(
    <MemoryRouter initialEntries={['/caixa/x']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route path="x" element={<PreviaCupom vendaId={vendaId} avisos={avisos} aoFechar={(r) => fechou.push(r)} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}
const bobina = () => screen.getByRole('document', { name: 'Cupom DAV' })
const lateral = () => screen.getByRole('complementary', { name: 'Venda finalizada' })
const botaoImprimir = () => within(lateral()).getByRole('button', { name: /^(Imprimir|Imprimindo)/ })

describe('D10 · Pré-visualização do cupom DAV', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.falharLeitura = null
    estado.leituras = 0
    fechou = []
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    disp.linhas.mockReset()
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-05 · mostra o cupom DAV na bobina (cabeçalho, itens, totais, formas e "PARABÉNS") e, ao lado, a venda finalizada com o troco', async () => {
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    const texto = nbsp(bobina().textContent)
    expect(texto).toContain('SMOKE HOUSE')
    expect(texto).toContain('DAV 000001')
    expect(texto).toContain('Cliente Mariana Albuquerque')
    expect(texto).toContain('001 Seda Zomo King Size Brown')
    expect(texto).not.toContain('7898950236264') // o código de barras não sai no cupom
    expect(texto).toContain('Qtde de itens')
    expect(texto).toContain('TOTAL')
    expect(texto).toContain('R$ 95,00')
    expect(texto).toContain('Obs.: embalar para presente')
    expect(texto).toContain('PARABÉNS POR SUA COMPRA!')
    // a venda finalizada: número e data do servidor (10:30 em Recife), total, formas, itens e o troco grande
    const l = lateral()
    expect(within(l).getByText('Venda finalizada')).toBeInTheDocument()
    expect(nbsp(l.textContent)).toContain('DAV 000001 · 01/12/2026 10:30')
    const resumo = within(l).getByLabelText('Resumo da venda')
    expect(nbsp(resumo.textContent)).toContain('Total da venda')
    expect(nbsp(resumo.textContent)).toContain('R$ 95,00')
    expect(resumo).toHaveTextContent('Pix45,00')
    expect(resumo).toHaveTextContent('Dinheiro60,00')
    expect(resumo).toHaveTextContent('Qtde itens7')
    expect(nbsp(within(l).getByLabelText('Troco').textContent)).toBe('R$ 10,00')
    expect(disp.imprimir).not.toHaveBeenCalled() // o operador decide se imprime
  })

  it('VE-05 · a prévia e a impressora recebem o MESMO documento (o que se vê é o que sai)', async () => {
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Enter')
    expect(disp.imprimir).toHaveBeenCalledTimes(1)
    const impresso = disp.imprimir.mock.calls[0][0] as Documento
    const desenhado = disp.linhas.mock.calls.at(-1)![0] as Documento
    expect(impresso).toBe(desenhado) // o mesmo objeto, montado uma vez
    expect(impresso.titulo).toBe('DAV 000001')
    // e é o modelo do cupom DAV, com as colunas da impressora
    expect(JSON.stringify(impresso)).toContain('PARABÉNS POR SUA COMPRA!')
    // reimprimir depois de falhar manda o mesmo documento de novo, não outro montado agora
    expect(disp.linhas.mock.calls.every((c) => c[0] === impresso)).toBe(true)
  })

  it('VE-05 · Enter imprime uma vez e, impresso, volta (aoFechar com impresso)', async () => {
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    expect(botaoImprimir()).toHaveFocus() // Enter já é Imprimir
    await apertar('Enter')
    expect(disp.imprimir).toHaveBeenCalledTimes(1)
    expect(fechou).toEqual([{ impresso: true }])
  })

  it('VE-05 · dois Enter seguidos (ou o Enter do leitor) mandam o cupom uma vez só', async () => {
    let soltar: (v: { saida: string }) => void = () => {}
    disp.imprimir.mockImplementation(() => new Promise((ok) => (soltar = ok)))
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    fireEvent.click(botaoImprimir())
    await esperar()
    expect(disp.imprimir).toHaveBeenCalledTimes(1)
    expect(botaoImprimir()).toBeDisabled()
    expect(botaoImprimir()).toHaveTextContent('Imprimindo')
    await act(async () => soltar({ saida: 'navegador' }))
    await esperar()
    expect(fechou).toEqual([{ impresso: true }])
  })

  it('VE-05 · Esc com a impressão no ar é ignorado (o operador não sai sem saber se o cupom saiu)', async () => {
    let soltar: (v: { saida: string }) => void = () => {}
    disp.imprimir.mockImplementation(() => new Promise((ok) => (soltar = ok)))
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Enter')
    await apertar('Escape')
    expect(fechou).toEqual([])
    await act(async () => soltar({ saida: 'navegador' }))
    await esperar()
    expect(fechou).toEqual([{ impresso: true }])
  })

  it('VE-05 · Esc volta ao Caixa livre sem imprimir', async () => {
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Escape')
    expect(fechou).toEqual([{ impresso: false }])
    expect(disp.imprimir).not.toHaveBeenCalled()
  })

  it('VE-05 · a impressora falha: continua na prévia com o motivo, o botão vira "Imprimir de novo" e o mesmo cupom sai na segunda vez', async () => {
    disp.imprimir.mockRejectedValueOnce(new ErroDispositivo('impressora_nao_responde', 'Impressora desligada ou sem papel'))
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Enter')
    expect(fechou).toEqual([]) // não fecha: o cupom não saiu
    expect(within(lateral()).getByRole('alert')).toHaveTextContent('O cupom não foi impresso')
    expect(within(lateral()).getByRole('alert')).toHaveTextContent('Impressora desligada ou sem papel')
    expect(botaoImprimir()).toHaveTextContent('Imprimir de novo')
    expect(botaoImprimir()).toBeEnabled()
    await apertar('Enter')
    expect(disp.imprimir).toHaveBeenCalledTimes(2)
    expect(disp.imprimir.mock.calls[1][0]).toBe(disp.imprimir.mock.calls[0][0])
    expect(fechou).toEqual([{ impresso: true }])
  })

  it('VE-05 · falhou e o operador sai com Esc: o resultado leva a falha para o aviso do Caixa livre', async () => {
    disp.imprimir.mockRejectedValue(new Error('Impressora desligada'))
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Enter')
    await apertar('Escape')
    expect(fechou).toEqual([{ impresso: false, falha: 'Impressora desligada' }])
  })

  it('VE-05 · a impressão que saiu por outro caminho que o configurado leva o aviso junto', async () => {
    disp.imprimir.mockResolvedValue({ saida: 'navegador', aviso: 'A impressora do cupom não respondeu: saiu pelo navegador' })
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    await apertar('Enter')
    expect(fechou).toEqual([{ impresso: true, aviso: 'A impressora do cupom não respondeu: saiu pelo navegador' }])
  })

  it('VE-05 · o aviso da gaveta que não abriu fica à vista na prévia', async () => {
    montar(dav95(), ['A gaveta não abriu: a impressora do cupom não respondeu'])
    await screen.findByRole('document', { name: 'Cupom DAV' })
    expect(within(lateral()).getByText('A gaveta não abriu: a impressora do cupom não respondeu')).toBeInTheDocument()
  })

  it('VE-05 · o rodapé mostra só Enter Imprimir e Esc Caixa livre', async () => {
    montar(dav95())
    await screen.findByRole('document', { name: 'Cupom DAV' })
    const rodape = screen.getByRole('list', { name: 'Teclas' })
    const itens = within(rodape).getAllByRole('listitem').map((li) => nbsp(li.textContent).replace(/\s+/g, ' ').trim())
    expect(itens).toEqual(['EnterImprimir', 'EscCaixa livre'])
  })

  it('VE-05 · troco zero também aparece (R$ 0,00) e uma venda a prazo lista o PRAZO nas formas', async () => {
    estado.srv.definirPrazo(MARIANA.id, { limite: 500 })
    const v = estado.srv.abrirVenda(T1)
    estado.srv.lancar(v, 'p-6264', 2) // R$ 10,00
    estado.srv.definirCliente(v, MARIANA)
    estado.srv.finalizar(v, [{ forma_id: 'f-prz', valor: 10 }], 0, 0, null, null, { parcelas: 1, primeiro_vencimento: '2026-12-31' })
    montar(v)
    await screen.findByRole('document', { name: 'Cupom DAV' })
    expect(within(lateral()).getByLabelText('Resumo da venda')).toHaveTextContent('PRAZO10,00')
    expect(nbsp(within(lateral()).getByLabelText('Troco').textContent)).toBe('R$ 0,00')
  })

  it('VE-05 · não conseguiu ler o cupom: avisa, Tentar de novo lê outra vez e Esc continua voltando (a venda já está finalizada)', async () => {
    estado.falharLeitura = (n) => n === 0
    montar(dav95())
    expect(await screen.findByText('Não foi possível ler o cupom')).toBeInTheDocument()
    expect(botaoImprimir()).toBeDisabled()
    await apertar('Enter') // sem cupom, Enter não imprime
    expect(disp.imprimir).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esperar()
    expect(await screen.findByRole('document', { name: 'Cupom DAV' })).toBeInTheDocument()
    expect(botaoImprimir()).toBeEnabled()
    await waitFor(() => expect(screen.queryByText('Não foi possível ler o cupom')).not.toBeInTheDocument())
  })

  it('VE-05 · enquanto o cupom carrega, Esc já volta', async () => {
    montar(dav95())
    await apertar('Escape')
    expect(fechou).toEqual([{ impresso: false }])
  })
})
