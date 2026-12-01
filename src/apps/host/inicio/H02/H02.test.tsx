import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { Etiquetas, etiquetasDaFolha } from './Etiquetas'
import { usarFonteH02 } from './fonte'
import { dataPorExtenso, porcento, quando } from './formato'
import { criarFonteMemoriaH02, REPOR_EXEMPLO, type FonteMemoriaH02, type OpcoesMemoriaH02 } from './memoria'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH02
const TODAS = ['host.acessar', 'host.inicio', 'host.caixas', 'estoque.ver', 'chamados.usar']

async function abrir(o: OpcoesMemoriaH02 = {}, permissoes = TODAS) {
  definirSessaoTeste({ permissoes })
  fonte = criarFonteMemoriaH02(o)
  usarFonteH02(fonte)
  renderComRoteador(<Tela />, { url: '/host' })
}

afterEach(() => {
  usarFonteH02()
  vi.useRealTimers()
})

describe('RT-01 · H02 Início', () => {
  it('RT-01 · rota é o índice do HOST com host.inicio', () => {
    expect(rota).toMatchObject({ codigo: 'H02', app: 'host', caminho: '', permissao: 'host.inicio' })
  })

  it('RT-01 · cartão Hoje com os dados do servidor: vendido, vendas, caixas abertos e produtos para repor', async () => {
    await abrir()
    const hoje = await screen.findByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('R$ 3.482,50')).toBeInTheDocument()
    expect(within(hoje).getByText('PRAZO líquido incluído')).toBeInTheDocument()
    expect(within(hoje).getByText('47')).toBeInTheDocument()
    expect(within(hoje).getByText('DAV 41 · NFC-e 6')).toBeInTheDocument()
    expect(within(hoje).getByText('Terminal 01 · Terminal 02')).toBeInTheDocument()
    expect(within(hoje).getByText('14')).toBeInTheDocument()
    expect(within(hoje).getByText('atualizado às 17:42')).toBeInTheDocument()
    expect(screen.getByText('Terça, 24 de novembro de 2026 · Loja PNZ')).toBeInTheDocument()
    expect(fonte.chamadas).toContain('hoje:loja-pnz')
  })

  it('RT-01 · vendas por forma com valor e percentual; NFC-e "Aguarda integração fiscal"', async () => {
    await abrir()
    const c = await screen.findByRole('region', { name: 'Vendas por forma de pagamento' })
    expect(within(c).getByText('R$ 1.284,30')).toBeInTheDocument()
    expect(within(c).getByText('36,9%')).toBeInTheDocument()
    expect(within(c).getByText('Crédito do cliente')).toBeInTheDocument()
    expect(within(c).getByText('Aguarda integração fiscal')).toBeInTheDocument()
  })

  it('RT-01 · chamados pendentes do usuário com categoria, quem abriu e quando (hora do servidor)', async () => {
    await abrir()
    const c = await screen.findByRole('region', { name: /Chamados pendentes/ })
    expect(within(c).getByText('Etiqueta de preço errada na gôndola 2')).toBeInTheDocument()
    expect(within(c).getByText('Preço · Ana · hoje 09:12')).toBeInTheDocument()
    expect(within(c).getByText('Equipamento · Carla · ontem 18:40')).toBeInTheDocument()
    expect(within(c).getByText('Caixa · Carla · 22/11 21:05')).toBeInTheDocument()
  })

  it('RT-01 · para repor: mais urgentes primeiro, zerado em vermelho', async () => {
    await abrir()
    const c = await screen.findByRole('region', { name: /Para repor na frente/ })
    const itens = within(c).getAllByRole('listitem')
    expect(itens[0]).toHaveTextContent('Essência Zomo Strong Mint 50 g0/10')
    expect(within(itens[0]).getByText('0/10')).toHaveClass('text-erro')
    expect(itens).toHaveLength(5)
  })

  it('RT-01 · sem estoque.ver: sem Etiquetas e sem a lista de repor; sem host.caixas: sem os terminais', async () => {
    await abrir({}, ['host.acessar', 'host.inicio'])
    const hoje = await screen.findByRole('region', { name: 'Hoje' })
    expect(screen.queryByRole('button', { name: 'Etiquetas' })).toBeNull()
    expect(screen.queryByRole('region', { name: /Para repor na frente/ })).toBeNull()
    expect(within(hoje).queryByText('Terminal 01 · Terminal 02')).toBeNull()
    expect(within(hoje).getByText('2')).toBeInTheDocument()
  })

  it('RT-01 · falha no servidor mostra o aviso e Tentar de novo', async () => {
    await abrir({ falharHoje: true })
    expect(await screen.findByText('Não foi possível atualizar o Início')).toBeInTheDocument()
    expect(screen.getByText('Sem conexão com o servidor')).toBeInTheDocument()
  })

  it('RT-01 · muda venda ou caixa na loja (tempo real): relê o cartão Hoje', async () => {
    await abrir()
    await screen.findAllByText('R$ 3.482,50')
    fonte.dados.vendido = 3500
    act(() => fonte.mudar())
    expect(await within(screen.getByRole('region', { name: 'Hoje' })).findByText('R$ 3.500,00', {}, { timeout: 3000 })).toBeInTheDocument()
  })
})

describe('RT-01 · H02 Etiquetas de preço', () => {
  it('RT-01 · busca, põe na folha, ajusta a quantidade e imprime', async () => {
    definirSessaoTeste({ permissoes: TODAS })
    fonte = criarFonteMemoriaH02()
    usarFonteH02(fonte)
    const imprimir = vi.fn()
    renderComRoteador(<Etiquetas lojaId="loja-pnz" aoFechar={() => {}} imprimir={imprimir} />)
    const j = screen.getByRole('dialog', { name: 'Etiquetas de preço' })
    expect(within(j).getByRole('button', { name: 'Imprimir' })).toBeDisabled()
    fireEvent.change(within(j).getByLabelText('Produto'), { target: { value: 'seda' } })
    fireEvent.click(await within(j).findByRole('button', { name: /Seda Zomo King Size Rosa/ }))
    fireEvent.change(within(j).getByLabelText('Quantidade de Seda Zomo King Size Rosa'), { target: { value: '4' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Imprimir 4 etiquetas' }))
    expect(imprimir).toHaveBeenCalledTimes(1)
    const folha = document.getElementById('h02-etiquetas-impressao')!
    expect(folha.querySelectorAll('.etq')).toHaveLength(4)
    expect(folha).toHaveTextContent('R$ 6,50')
  })

  it('RT-01 · Enter põe o primeiro achado na folha', async () => {
    definirSessaoTeste({ permissoes: TODAS })
    usarFonteH02(criarFonteMemoriaH02())
    renderComRoteador(<Etiquetas lojaId="loja-pnz" aoFechar={() => {}} imprimir={() => {}} />)
    const campo = screen.getByLabelText('Produto')
    fireEvent.change(campo, { target: { value: 'zippo' } })
    await screen.findByRole('button', { name: /Isqueiro Zippo/ })
    fireEvent.keyDown(campo, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('list', { name: 'Produtos na folha' })).toHaveTextContent('Isqueiro Zippo'))
  })

  it('RT-01 · folha: quantidade limitada a 99 por produto', () => {
    expect(etiquetasDaFolha([{ produto: REPOR_EXEMPLO[0], quantidade: 150 }])).toHaveLength(99)
    expect(etiquetasDaFolha([{ produto: REPOR_EXEMPLO[0], quantidade: 0 }])).toHaveLength(0)
  })
})

describe('RT-01 · H02 datas pela hora do servidor', () => {
  it('RT-01 · data por extenso e "hoje/ontem" no fuso da loja (21:00-03 ainda é o mesmo dia)', () => {
    expect(dataPorExtenso('2026-11-30T23:59:00-03:00')).toBe('Segunda, 30 de novembro de 2026')
    expect(quando('2026-11-30T21:00:00-03:00', '2026-11-30T23:00:00-03:00')).toBe('hoje 21:00')
    expect(quando('2026-11-29T23:59:00-03:00', '2026-11-30T00:01:00-03:00')).toBe('ontem 23:59')
    expect(porcento(1, 3)).toBe('33,3%')
  })
})
