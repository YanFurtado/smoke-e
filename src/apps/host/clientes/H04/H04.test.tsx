import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  agora: vi.fn(),
  clientesQuadros: vi.fn(),
  clientesContagens: vi.fn(),
  clientesLista: vi.fn(),
  fichaCliente: vi.fn(),
  historicoCliente: vi.fn(),
  salvarRegrasEtiquetas: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

const leituras = vi.hoisted(() => ({ lerRegrasEtiquetas: vi.fn(), lerExclusoes: vi.fn() }))
vi.mock('./leituras', () => leituras)

import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import { historicoDe } from '../../../caixa/clientes/D15/dados-teste'
import {
  AGORA_EXEMPLO,
  CLIENTES_EXEMPLO,
  CONTAGENS_EXEMPLO,
  EXCLUSOES_EXEMPLO,
  ID_MARIANA,
  QUADROS_EXEMPLO,
  REGRAS_EXEMPLO,
  respostaFicha,
  respostaLista,
} from './exemplo'
import {
  enderecoWhatsApp,
  ehFiltro,
  lerContagens,
  lerLinha,
  lerQuadros,
  lerRegras,
  mesAno,
  primeiroDiaDoMes,
  rotuloAniversario,
  rotuloCompra,
  rotuloFiltro,
  situacaoDoCliente,
  textoCadastrados,
} from './regras'
import { validarRegras } from './RegrasEtiquetas'
import rota from './rota'

const edicao = { path: '/host/clientes/:clienteId', element: <h1>Edição aberta</h1> }
const abrir = (url = '/host/clientes') => renderTela(rota, { url, rotas: [edicao] })

beforeEach(() => {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.agora.mockResolvedValue(AGORA_EXEMPLO)
  rpc.clientesQuadros.mockResolvedValue(QUADROS_EXEMPLO)
  rpc.clientesContagens.mockResolvedValue(CONTAGENS_EXEMPLO) // o wrapper já devolve a linha única
  rpc.clientesLista.mockImplementation(async (a: unknown) => respostaLista(a))
  rpc.fichaCliente.mockImplementation(async (a: unknown) => respostaFicha(a))
  rpc.historicoCliente.mockImplementation(async (a: unknown) => historicoDe(a))
  rpc.salvarRegrasEtiquetas.mockResolvedValue(null)
  rpc.autorizadores.mockResolvedValue([{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }])
  rpc.autorizar.mockResolvedValue('token-1')
  leituras.lerRegrasEtiquetas.mockResolvedValue(lerRegras(REGRAS_EXEMPLO))
  leituras.lerExclusoes.mockResolvedValue(EXCLUSOES_EXEMPLO)
})

const tabela = () => screen.findByRole('grid', { name: 'Clientes' })
const linha = (nome: RegExp | string) => within(screen.getByRole('grid', { name: 'Clientes' })).getByRole('row', { name: nome })

describe('CL-04 · H04 Clientes', () => {
  test('rota: código H04, /host/clientes, permissão clientes.ver', () => {
    expect(rota).toMatchObject({ codigo: 'H04', app: 'host', caminho: 'clientes', permissao: 'clientes.ver' })
  })

  test('CL-04 · quadros ativos, novos no mês, recorrentes e vendas identificadas hoje vêm do banco, com a data do servidor', async () => {
    abrir()
    const resumo = await screen.findByRole('region', { name: 'Resumo' })
    await waitFor(() => expect(resumo).toHaveTextContent('412'))
    expect(resumo).toHaveTextContent('compraram nos últimos 30 dias')
    expect(resumo).toHaveTextContent('Novos no mês38desde 01/11/2026')
    expect(resumo).toHaveTextContent('Recorrentes571 compra por semana, 4 semanas')
    expect(resumo).toHaveTextContent('Vendas identificadas hoje29')
    expect(screen.getByText('1.284 cadastrados · Loja PNZ')).toBeInTheDocument()
    expect(rpc.clientesQuadros).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id })
  })

  test('CL-04 · com o total de vendas do dia o quadro vira "29 de 47" e "62% das vendas"', async () => {
    rpc.clientesQuadros.mockResolvedValue({ ...QUADROS_EXEMPLO, vendas_hoje: 47 })
    abrir()
    const resumo = await screen.findByRole('region', { name: 'Resumo' })
    await waitFor(() => expect(resumo).toHaveTextContent('29 de 47'))
    expect(resumo).toHaveTextContent('62% das vendas')
  })

  test('CL-04 · filtros Todos, VIP, Recorrentes, Sumidos 30+ dias, Inativos 60+ dias e Aniversariantes com a contagem do banco', async () => {
    abrir()
    const grupo = await screen.findByRole('radiogroup', { name: 'Filtrar clientes' })
    await waitFor(() => expect(within(grupo).getByRole('radio', { name: /Todos/ })).toHaveTextContent('1.284'))
    expect(within(grupo).getAllByRole('radio').map((r) => r.textContent?.replace(/\d[\d.]*$/, ''))).toEqual([
      'Todos',
      'VIP',
      'Recorrentes',
      'Sumidos 30+ dias',
      'Inativos 60+ dias',
      'Aniversariantes',
    ])
    expect(within(grupo).getByRole('radio', { name: /VIP/ })).toHaveTextContent('46')
    expect(within(grupo).getByRole('radio', { name: /Sumidos/ })).toHaveTextContent('318')
    expect(within(grupo).getByRole('radio', { name: /Inativos/ })).toHaveTextContent('402')
    expect(within(grupo).getByRole('radio', { name: /Aniversariantes/ })).toHaveTextContent('9')
    expect(rpc.clientesContagens).toHaveBeenCalled()
  })

  test('CL-03 · os rótulos "Sumidos N+ dias" e "Inativos N+ dias" seguem as regras editadas', async () => {
    leituras.lerRegrasEtiquetas.mockResolvedValue(lerRegras({ ...REGRAS_EXEMPLO, etiqueta_sumido_dias: 45, etiqueta_inativo_dias: 90, etiqueta_recorrente_semanas: 6 }))
    abrir()
    const grupo = await screen.findByRole('radiogroup', { name: 'Filtrar clientes' })
    await waitFor(() => expect(within(grupo).getByRole('radio', { name: /Sumidos 45\+ dias/ })).toBeInTheDocument())
    expect(within(grupo).getByRole('radio', { name: /Inativos 90\+ dias/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Resumo' })).toHaveTextContent('1 compra por semana, 6 semanas')
  })

  test('CL-04 · tabela com cliente (cidade embaixo), telefone, última compra, compras, total gasto e situação', async () => {
    abrir()
    const t = await tabela()
    expect(within(t).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Cliente', 'Telefone', 'Última compra', 'Compras', 'Total gasto', 'Situação'])
    await waitFor(() => expect(within(t).getAllByRole('row')).toHaveLength(9)) // cabeçalho + 8
    const mariana = linha(/Mariana Albuquerque/)
    expect(mariana).toHaveTextContent('Petrolina–PE')
    expect(mariana).toHaveTextContent('(87) 98841–2207'.replace('–', '-'))
    expect(mariana).toHaveTextContent('24/11/2026')
    expect(mariana).toHaveTextContent('38')
    expect(mariana).toHaveTextContent('2.418,60')
    expect(mariana).toHaveTextContent('VIP')
    expect(linha(/Tabacaria do Porto/)).toHaveTextContent('(87) 3861-4410')
    expect(linha(/Diego Araújo Lins/)).toHaveTextContent('Bloqueado')
    expect(linha(/João Victor/)).toHaveTextContent('Sumido')
    expect(linha(/Larissa/)).toHaveTextContent('Inativo')
    expect(linha(/Pedro Henrique/)).toHaveTextContent('Novo')
    expect(linha(/Rafael/)).toHaveTextContent('Recorrente')
  })

  test('CL-04 · filtro VIP vai ao banco com p_filtro e mostra só os VIP', async () => {
    abrir()
    await tabela()
    fireEvent.click(await screen.findByRole('radio', { name: /VIP/ }))
    await waitFor(() => expect(rpc.clientesLista).toHaveBeenCalledWith({ p_filtro: 'vip', p_limite: 100, p_offset: 0 }))
    await waitFor(() => expect(within(screen.getByRole('grid', { name: 'Clientes' })).getAllByRole('row')).toHaveLength(3)) // cabeçalho + 2
    expect(linha(/Tabacaria do Porto/)).toBeInTheDocument()
    expect(within(screen.getByRole('grid', { name: 'Clientes' })).queryByText('Rafael Coelho Nunes')).toBeNull()
  })

  test('CL-04 · busca por nome, CPF, CNPJ ou telefone vai ao banco (p_busca) em linha própria', async () => {
    const { rotaAtual } = abrir()
    await tabela()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: '123.456' } })
    await waitFor(() => expect(rpc.clientesLista).toHaveBeenCalledWith({ p_filtro: 'todos', p_busca: '123.456', p_limite: 100, p_offset: 0 }))
    await waitFor(() => expect(within(screen.getByRole('grid', { name: 'Clientes' })).getAllByRole('row')).toHaveLength(2))
    expect(linha(/Mariana Albuquerque/)).toBeInTheDocument()
    expect(rotaAtual()).toContain('q=123.456')
  })

  test('CL-04 · busca sem resultado diz "Nenhum cliente com essa busca"', async () => {
    abrir()
    await tabela()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'zzzz' } })
    expect(await screen.findByText('Nenhum cliente com essa busca')).toBeInTheDocument()
  })

  test('CL-04 · escolher uma linha abre a ficha com dados completos, últimas 5 compras e top 5', async () => {
    abrir(`/host/clientes?c=${ID_MARIANA}`)
    const ficha = await screen.findByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })
    expect(rpc.fichaCliente).toHaveBeenCalledWith({ p_cliente_id: ID_MARIANA })
    expect(ficha).toHaveTextContent('Petrolina–PE · cliente desde 03/2024')
    expect(ficha).toHaveTextContent('CPF123.456.789-09')
    expect(ficha).toHaveTextContent('E-mailmariana.alb@gmail.com')
    expect(ficha).toHaveTextContent('Nascimento27/11/1994 · 31 anos')
    expect(ficha).toHaveTextContent('Saldo de créditoR$ 42,00')
    expect(ficha).toHaveTextContent('A prazo: limiteR$ 500,00')
    expect(ficha).toHaveTextContent('A prazo: disponívelR$ 286,00')
    expect(ficha).toHaveTextContent('Compras38')
    expect(ficha).toHaveTextContent('R$ 2.418,60')
    expect(ficha).toHaveTextContent('Aniversário em 3 dias')
    expect(ficha).toHaveTextContent('Prefere seda brown. Avisar quando chegar Zomo Love 66')
    expect(within(ficha).getByRole('tabpanel')).toHaveTextContent('DAV 004871')
    expect(within(ficha).getByRole('tabpanel')).toHaveTextContent('NFC-e 000.331')
    fireEvent.click(within(ficha).getByRole('tab', { name: 'Top produtos' }))
    expect(within(ficha).getByRole('tabpanel')).toHaveTextContent('Seda Zomo King Size Brown')
  })

  test('CL-04 · clicar em outra linha troca a ficha; a primeira linha já vem escolhida', async () => {
    abrir()
    await tabela()
    expect(await screen.findByRole('complementary', { name: 'Ficha de Camila Torres Ribeiro' })).toBeInTheDocument()
    fireEvent.click(linha(/Pedro Henrique/))
    expect(await screen.findByRole('complementary', { name: 'Ficha de Pedro Henrique Brandão' })).toBeInTheDocument()
    expect(linha(/Pedro Henrique/)).toHaveAttribute('aria-selected', 'true')
  })

  test('CL-04 · cliente bloqueado mostra "Vendas bloqueadas" na ficha', async () => {
    abrir(`/host/clientes?c=${CLIENTES_EXEMPLO[7].id}`)
    const ficha = await screen.findByRole('complementary', { name: 'Ficha de Diego Araújo Lins' })
    expect(ficha).toHaveTextContent('Vendas bloqueadas')
  })

  test('CL-04 · Editar e dois cliques/Enter na linha abrem a edição (H05); Novo cliente abre o cadastro em branco', async () => {
    const { rotaAtual, unmount } = abrir(`/host/clientes?c=${ID_MARIANA}`)
    await screen.findByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    await screen.findByRole('heading', { name: 'Edição aberta' })
    expect(rotaAtual()).toBe(`/host/clientes/${ID_MARIANA}`)
    unmount()

    const dois = abrir(`/host/clientes?c=${ID_MARIANA}`)
    await tabela()
    fireEvent.doubleClick(linha(/Rafael/))
    await screen.findByRole('heading', { name: 'Edição aberta' })
    expect(dois.rotaAtual()).toBe(`/host/clientes/${CLIENTES_EXEMPLO[1].id}`)
    dois.unmount()

    const novo = abrir()
    await tabela()
    fireEvent.click(screen.getByRole('button', { name: 'Novo cliente' }))
    await screen.findByRole('heading', { name: 'Edição aberta' })
    expect(novo.rotaAtual()).toBe('/host/clientes/novo')
  })

  test('CL-04 · ↑ ↓ escolhem a linha e Enter abre a edição', async () => {
    const { rotaAtual } = abrir(`/host/clientes?c=${ID_MARIANA}`)
    const t = await tabela()
    await waitFor(() => expect(within(t).getAllByRole('row')).toHaveLength(9))
    const busca = screen.getByRole('searchbox', { name: 'Buscar cliente' })
    busca.focus()
    fireEvent.keyDown(busca, { key: 'ArrowDown' })
    await waitFor(() => expect(linha(/Pedro Henrique/)).toHaveAttribute('aria-selected', 'true'))
    fireEvent.keyDown(busca, { key: 'Enter' })
    await screen.findByRole('heading', { name: 'Edição aberta' })
    expect(rotaAtual()).toBe(`/host/clientes/${CLIENTES_EXEMPLO[5].id}`)
  })

  test('CL-04 · sem clientes.editar não aparecem Novo cliente nem Editar', async () => {
    definirSessaoTeste({ perfil: 'faturista', permissoes: ['host.acessar', 'clientes.ver'], loja: LOJA_PNZ })
    abrir(`/host/clientes?c=${ID_MARIANA}`)
    await screen.findByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })
    expect(screen.queryByRole('button', { name: 'Novo cliente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver registro de exclusões' })).toBeNull()
  })

  test('CL-04 · WhatsApp abre o telefone do cliente (55 + DDD + número)', async () => {
    abrir(`/host/clientes?c=${ID_MARIANA}`)
    const ficha = await screen.findByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })
    const link = within(ficha).getByRole('link', { name: 'WhatsApp' })
    expect(link).toHaveAttribute('href', 'https://wa.me/5587988412207')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  test('CL-04 · Ver histórico completo e F4 abrem a D15 do cliente escolhido', async () => {
    abrir(`/host/clientes?c=${ID_MARIANA}`)
    await screen.findByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })
    fireEvent.click(screen.getByRole('button', { name: /Ver histórico completo/ }))
    const janela = await screen.findByRole('dialog', { name: /Histórico de Mariana Albuquerque/ })
    expect(rpc.historicoCliente).toHaveBeenCalledWith(expect.objectContaining({ p_cliente_id: ID_MARIANA }))
    fireEvent.keyDown(janela, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.keyDown(document.body, { key: 'F4' })
    expect(await screen.findByRole('dialog', { name: /Histórico de Mariana Albuquerque/ })).toBeInTheDocument()
  })

  test('CL-04 · "Mostrar mais clientes" pede a página seguinte (p_offset) quando a primeira veio cheia', async () => {
    const cem = Array.from({ length: 100 }, (_, i) => ({ ...CLIENTES_EXEMPLO[0], id: `c-${i}`, nome: `Cliente ${String(i).padStart(3, '0')}` }))
    rpc.clientesLista.mockImplementation(async (a: { p_offset: number }) => (a.p_offset === 0 ? cem : [{ ...CLIENTES_EXEMPLO[0], id: 'c-ultimo', nome: 'Zélia Última' }]))
    abrir()
    await tabela()
    fireEvent.click(await screen.findByRole('button', { name: 'Mostrar mais clientes' }))
    await waitFor(() => expect(rpc.clientesLista).toHaveBeenCalledWith({ p_filtro: 'todos', p_limite: 100, p_offset: 100 }))
    expect(await screen.findByText('Zélia Última')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mostrar mais clientes' })).toBeNull()
  })

  test('CL-04 · erro do banco aparece com "Tentar de novo"', async () => {
    rpc.clientesLista.mockRejectedValueOnce(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    abrir()
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('grid', { name: 'Clientes' })).toBeInTheDocument()
  })

  test('CL-04 · Ver registro de exclusões (quem tem clientes.excluir) lista só quem, quando e o motivo', async () => {
    abrir()
    await tabela()
    fireEvent.click(screen.getByRole('button', { name: 'Ver registro de exclusões' }))
    const janela = await screen.findByRole('dialog', { name: 'Registro de exclusões' })
    expect(janela).toHaveTextContent('Cadastro duplicado')
    expect(janela).toHaveTextContent('Outro: Pediu para sair da base por telefone')
    expect(janela).toHaveTextContent('Lucas')
    expect(janela).toHaveTextContent('20/11/2026 15:42')
    expect(within(janela).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Quando', 'Quem excluiu', 'Motivo'])
  })
})

describe('CL-03 · Regras das etiquetas (H04)', () => {
  const abrirRegras = async () => {
    abrir()
    await tabela()
    fireEvent.click(screen.getByRole('button', { name: 'Regras das etiquetas' }))
    return await screen.findByRole('dialog', { name: 'Regras das etiquetas' })
  }

  test('CL-03 · a janela traz as regras de hoje; salvar manda todas ao banco e recarrega quadros, contagens e lista', async () => {
    const janela = await abrirRegras()
    expect(within(janela).getByLabelText('Gastou a partir de (R$)')).toHaveValue('1000')
    expect(within(janela).getByLabelText('Nos últimos (dias)')).toHaveValue('30')
    expect(within(janela).getByLabelText(/Compra pelo menos 1 vez por semana/)).toHaveValue('4')
    expect(within(janela).getByLabelText(/Sumido: sem comprar/)).toHaveValue('30')
    expect(within(janela).getByLabelText(/Inativo: sem comprar/)).toHaveValue('60')
    expect(within(janela).getByLabelText('Avisa nos próximos (dias)')).toHaveValue('7')
    const listasAntes = rpc.clientesLista.mock.calls.length
    const quadrosAntes = rpc.clientesQuadros.mock.calls.length
    fireEvent.change(within(janela).getByLabelText('Gastou a partir de (R$)'), { target: { value: '1.500,50' } })
    fireEvent.change(within(janela).getByLabelText(/Sumido: sem comprar/), { target: { value: '45' } })
    fireEvent.change(within(janela).getByLabelText(/Inativo: sem comprar/), { target: { value: '90' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar regras' }))
    await waitFor(() =>
      expect(rpc.salvarRegrasEtiquetas).toHaveBeenCalledWith({
        p_dados: {
          etiqueta_vip_valor: 1500.5,
          etiqueta_vip_dias: 30,
          etiqueta_recorrente_semanas: 4,
          etiqueta_sumido_dias: 45,
          etiqueta_inativo_dias: 90,
          etiqueta_aniversario_dias: 7,
        },
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Regras das etiquetas' })).toBeNull())
    await waitFor(() => expect(rpc.clientesLista.mock.calls.length).toBeGreaterThan(listasAntes))
    expect(rpc.clientesQuadros.mock.calls.length).toBeGreaterThan(quadrosAntes)
  })

  test('CL-03 · Inativo precisa ter mais dias que Sumido: o aviso aparece e nada vai ao banco', async () => {
    const janela = await abrirRegras()
    fireEvent.change(within(janela).getByLabelText(/Inativo: sem comprar/), { target: { value: '30' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar regras' }))
    expect(await within(janela).findByText('Inativo precisa ter mais dias que Sumido')).toBeInTheDocument()
    expect(rpc.salvarRegrasEtiquetas).not.toHaveBeenCalled()
  })

  test('CL-03 · sem a permissão o banco pede a senha do administrador e a gravação repete com o token', async () => {
    rpc.salvarRegrasEtiquetas.mockImplementation(async (a: { p_token?: string }) => {
      if (!a.p_token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'clientes.regras_etiquetas')
      return null
    })
    const janela = await abrirRegras()
    fireEvent.change(within(janela).getByLabelText(/Sumido: sem comprar/), { target: { value: '40' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar regras' }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(senha).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(rpc.salvarRegrasEtiquetas).toHaveBeenCalledTimes(2))
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'clientes.regras_etiquetas', p_autorizador_id: 'u-lucas', p_senha: '1234' }))
    expect(rpc.salvarRegrasEtiquetas.mock.calls[1][0]).toMatchObject({ p_token: 'token-1' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Regras das etiquetas' })).toBeNull())
  })

  test('CL-03 · Esc na janela da senha cancela sem gravar e sem erro', async () => {
    rpc.salvarRegrasEtiquetas.mockRejectedValue(new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'clientes.regras_etiquetas'))
    const janela = await abrirRegras()
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar regras' }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.keyDown(senha, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Senha do administrador' })).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Regras das etiquetas' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog', { name: 'Regras das etiquetas' })).queryByRole('alert')).toBeNull()
  })

  test('CL-03 · recusa do banco ("regra_invalida") aparece na janela, que continua aberta', async () => {
    rpc.salvarRegrasEtiquetas.mockRejectedValue(new ErroRpc('regra_invalida', 'Inativo precisa ter mais dias que Sumido e os valores precisam ser positivos'))
    const janela = await abrirRegras()
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar regras' }))
    expect(await within(janela).findByText(/Inativo precisa ter mais dias que Sumido e os valores/)).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Regras das etiquetas' })).toBeInTheDocument()
  })

  test('CL-03 · validarRegras confere cada campo', () => {
    const bom = { etiqueta_vip_valor: '1000', etiqueta_vip_dias: '30', etiqueta_recorrente_semanas: '4', etiqueta_sumido_dias: '30', etiqueta_inativo_dias: '60', etiqueta_aniversario_dias: '7' }
    expect(validarRegras(bom).regras).toEqual({ etiqueta_vip_valor: 1000, etiqueta_vip_dias: 30, etiqueta_recorrente_semanas: 4, etiqueta_sumido_dias: 30, etiqueta_inativo_dias: 60, etiqueta_aniversario_dias: 7 })
    expect(validarRegras({ ...bom, etiqueta_vip_valor: '0' }).erros.etiqueta_vip_valor).toBeTruthy()
    expect(validarRegras({ ...bom, etiqueta_vip_valor: 'abc' }).erros.etiqueta_vip_valor).toBeTruthy()
    expect(validarRegras({ ...bom, etiqueta_recorrente_semanas: '13' }).erros.etiqueta_recorrente_semanas).toBe('De 1 a 12 semanas')
    expect(validarRegras({ ...bom, etiqueta_recorrente_semanas: '0' }).erros.etiqueta_recorrente_semanas).toBe('De 1 a 12 semanas')
    expect(validarRegras({ ...bom, etiqueta_aniversario_dias: '32' }).erros.etiqueta_aniversario_dias).toBe('De 0 a 31 dias')
    expect(validarRegras({ ...bom, etiqueta_aniversario_dias: '0' }).regras?.etiqueta_aniversario_dias).toBe(0)
    expect(validarRegras({ ...bom, etiqueta_inativo_dias: '30' }).erros.etiqueta_inativo_dias).toBe('Inativo precisa ter mais dias que Sumido')
    expect(validarRegras({ ...bom, etiqueta_inativo_dias: '31' }).regras).toBeTruthy()
    expect(validarRegras({ ...bom, etiqueta_vip_valor: '1.234,56' }).regras?.etiqueta_vip_valor).toBe(1234.56)
  })
})

describe('CL-03 · H04 · regras de apresentação', () => {
  test('CL-03 · a situação da linha segue a ordem: Bloqueado, Inativo, Sumido, VIP, Recorrente, Novo, Aniversário', () => {
    const s = (etiquetas: string[], bloqueado = false) => situacaoDoCliente({ etiquetas, bloqueado })?.rotulo
    expect(s(['vip', 'recorrente'], true)).toBe('Bloqueado')
    expect(s(['vip', 'inativo'])).toBe('Inativo')
    expect(s(['vip', 'sumido'])).toBe('Sumido')
    expect(s(['aniversario', 'recorrente', 'vip'])).toBe('VIP')
    expect(s(['aniversario', 'recorrente'])).toBe('Recorrente')
    expect(s(['aniversario', 'novo'])).toBe('Novo')
    expect(s(['aniversario'])).toBe('Aniversário')
    expect(situacaoDoCliente({ etiquetas: [], bloqueado: false })).toBeNull()
  })

  test('CL-03 · rótulos dos filtros com os dias das regras; filtro inválido no endereço volta a Todos', () => {
    const r = lerRegras({ etiqueta_sumido_dias: 21, etiqueta_inativo_dias: 50 })
    expect(rotuloFiltro('sumidos', r)).toBe('Sumidos 21+ dias')
    expect(rotuloFiltro('inativos', r)).toBe('Inativos 50+ dias')
    expect(ehFiltro('vip')).toBe(true)
    expect(ehFiltro('xyz')).toBe(false)
    expect(ehFiltro(null)).toBe(false)
  })

  test('CL-04 · números que chegam como texto viram número (bigint e numeric)', () => {
    expect(lerContagens({ todos: '1284', vip: '46' } as never)).toMatchObject({ todos: 1284, vip: 46, sumidos: 0 })
    expect(lerQuadros({ ativos: '412', novos_no_mes: 38, recorrentes: 57, vendas_identificadas_hoje: '29' })).toEqual({ ativos: 412, novos_no_mes: 38, recorrentes: 57, vendas_identificadas_hoje: 29, vendas_hoje: null })
    const l = lerLinha({ ...CLIENTES_EXEMPLO[0], compras: '38' as never, total_gasto: '2418.60' as never, etiquetas: null as never })
    expect(l).toMatchObject({ compras: 38, total_gasto: 2418.6, etiquetas: [] })
  })

  test('CL-04 · textos: cadastrados, mês corrente pela hora do servidor, aniversário, compra e WhatsApp', () => {
    expect(textoCadastrados(1284)).toBe('1.284 cadastrados')
    expect(textoCadastrados(1)).toBe('1 cadastrado')
    expect(primeiroDiaDoMes('2026-11-24T14:40:00-03:00')).toBe('01/11/2026')
    expect(primeiroDiaDoMes('2026-12-01T00:30:00-03:00')).toBe('01/12/2026')
    expect(primeiroDiaDoMes('2026-12-01T02:30:00Z')).toBe('01/11/2026') // 23:30 de 30/11 em Recife
    expect(primeiroDiaDoMes(null)).toBeNull()
    expect(rotuloAniversario({ dias: 0 })).toBe('Aniversário hoje')
    expect(rotuloAniversario({ dias: 1 })).toBe('Aniversário em 1 dia')
    expect(rotuloAniversario({ dias: 3 })).toBe('Aniversário em 3 dias')
    expect(mesAno('2024-03-12')).toBe('03/2024')
    expect(rotuloCompra('dav', 4871)).toBe('DAV 004871')
    expect(rotuloCompra('nfce', 331)).toBe('NFC-e 000.331')
    expect(enderecoWhatsApp('87988412207')).toBe('https://wa.me/5587988412207')
    expect(enderecoWhatsApp('8738614410')).toBe('https://wa.me/558738614410')
    expect(enderecoWhatsApp(null)).toBeNull()
    expect(enderecoWhatsApp('123')).toBeNull()
  })
})
