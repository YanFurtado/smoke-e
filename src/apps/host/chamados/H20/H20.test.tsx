import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { criarSessaoTeste, definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH20 } from './fonte'
import { htmlRelatorio } from './htmlRelatorio'
import { AGORA_EXEMPLO, chamadosExemplo, concluidosExemplo, criarFonteMemoriaH20, PERFIS_EXEMPLO, PESSOAS_EXEMPLO, type FonteMemoriaH20, type OpcoesMemoriaH20 } from './memoria'
import {
  contagemPorCategoria,
  destinosPermitidos,
  dataNaLoja,
  duracao,
  filtrar,
  indicadores,
  paginar,
  periodoPadrao,
  quando,
  validarPeriodo,
} from './regras'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH20
const EU = { administrador: { id: 'u-lucas', nome: 'Lucas' }, supervisor_caixa: { id: 'u-carla', nome: 'Carla' }, operador_caixa: { id: 'u-ana', nome: 'Ana' } }

async function abrir(perfil: keyof typeof EU = 'administrador', o: OpcoesMemoriaH20 = {}) {
  const base = criarSessaoTeste({ nome: EU[perfil].nome, perfil, permissoes: ['host.acessar', 'chamados.usar'], agoraServidor: AGORA_EXEMPLO })
  definirSessaoTeste({ ...base, usuario: { ...base.usuario, id: EU[perfil].id } })
  fonte = criarFonteMemoriaH20({ eu: EU[perfil].nome, ...o })
  usarFonteH20(fonte)
  renderComRoteador(<Tela />, { url: '/host/chamados' })
  await screen.findByRole('tab', { name: /Abertos/ })
}

const chamadas = (nome: string) => fonte.chamadas.filter((c) => c.nome === nome)
const coluna = (nome: string) => screen.getByRole('region', { name: nome })

afterEach(() => usarFonteH20())

describe('RT-05 · H20 Chamados', () => {
  it('RT-05 · rota /host/chamados com chamados.usar', () => {
    expect(rota).toMatchObject({ codigo: 'H20', app: 'host', caminho: 'chamados', permissao: 'chamados.usar' })
  })

  it('RT-05 · só os chamados do usuário; quadro com Aberto (3) e Em andamento (2), quem abriu, para quem, categoria e data', async () => {
    await abrir()
    expect(screen.getByText('Só os chamados de Lucas')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Abertos\s*5/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Concluídos\s*12/ })).toBeInTheDocument()
    const aberto = coluna('Aberto')
    expect(within(aberto).getAllByRole('button')).toHaveLength(3)
    const card = within(aberto).getByRole('button', { name: 'Essência Zomo Strong Mint zerada na frente de loja' })
    expect(card).toHaveTextContent('Estoque')
    expect(card).toHaveTextContent('hoje 09:12')
    expect(card).toHaveTextContent('Arthur para Lucas')
    expect(within(aberto).getByRole('button', { name: /Divergência de R\$ 12,00/ })).toHaveTextContent('ontem 22:47')
    expect(within(aberto).getByRole('button', { name: /Rafael Coelho/ })).toHaveTextContent('22/11 16:05')
    expect(within(coluna('Em andamento')).getAllByRole('button')).toHaveLength(2)
    expect(within(coluna('Em andamento')).getByRole('button', { name: /Conferir a entrada/ })).toHaveTextContent('Lucas para Marcos')
  })

  it('RT-05 · filtro por categoria com contagem e busca sem acento', async () => {
    await abrir()
    const filtros = screen.getByRole('radiogroup', { name: 'Filtrar por categoria' })
    expect(within(filtros).getByRole('radio', { name: /Todas\s*5/ })).toBeChecked()
    expect(within(filtros).getByRole('radio', { name: /Estoque\s*2/ })).toBeInTheDocument()
    fireEvent.click(within(filtros).getByRole('radio', { name: /Estoque/ }))
    expect(within(coluna('Aberto')).getAllByRole('button')).toHaveLength(1)
    expect(within(coluna('Em andamento')).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(filtros).getByRole('radio', { name: /Todas/ }))
    fireEvent.change(screen.getByLabelText('Buscar chamado'), { target: { value: 'impressora' } })
    expect(within(coluna('Aberto')).queryAllByRole('button')).toHaveLength(0)
    expect(within(coluna('Em andamento')).getByRole('button', { name: /Impressora do Terminal 02/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Buscar chamado'), { target: { value: 'divergencia' } })
    expect(within(coluna('Aberto')).getByRole('button', { name: /Divergência/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Buscar chamado'), { target: { value: 'zzz' } })
    expect(screen.getByText('Nenhum chamado com esse filtro')).toBeInTheDocument()
  })

  it('RT-05 · Abertos em lista: tabela com situação e o mesmo detalhe', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('radio', { name: 'Lista' }))
    const t = screen.getByRole('grid', { name: 'Chamados abertos' })
    expect(within(t).getAllByRole('row').length).toBeGreaterThanOrEqual(6)
    expect(within(t).getAllByText('Em andamento')).toHaveLength(2)
    expect(within(t).getByText('Impressora do Terminal 02 cortando o cupom')).toBeInTheDocument()
  })

  it('RT-05 · detalhe do primeiro chamado ao lado; Concluir grava a resposta e o chamado vai para Concluídos', async () => {
    await abrir()
    const painel = screen.getByRole('complementary', { name: 'Detalhe do chamado' })
    expect(within(painel).getByText('Essência Zomo Strong Mint zerada na frente de loja', { selector: 'h3' })).toBeInTheDocument()
    expect(within(painel).getByText('Aberto por')).toBeInTheDocument()
    expect(within(painel).getByText(/Cliente pediu a Strong Mint/)).toBeInTheDocument()
    fireEvent.change(within(painel).getByLabelText('Responder'), { target: { value: 'Transferido do fundo' } })
    fireEvent.click(within(painel).getByRole('button', { name: 'Concluir' }))
    expect(await screen.findByText('Chamado concluído')).toBeInTheDocument()
    expect(chamadas('atualizar')[0].args).toEqual(['c1', 'concluido', 'Transferido do fundo'])
    expect(screen.getByRole('tab', { name: /Abertos\s*4/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Concluídos\s*13/ })).toBeInTheDocument()
  })

  it('RT-05 · Em andamento move o chamado de coluna', async () => {
    await abrir()
    const painel = screen.getByRole('complementary', { name: 'Detalhe do chamado' })
    fireEvent.click(within(painel).getByRole('button', { name: 'Em andamento' }))
    await waitFor(() => expect(within(coluna('Em andamento')).getAllByRole('button')).toHaveLength(3))
    expect(chamadas('atualizar')[0].args).toEqual(['c1', 'em_andamento', null])
  })

  it('RT-05 · erro do banco ao atualizar aparece no painel, sem trocar a tela', async () => {
    await abrir()
    fonte.atualizar = async () => {
      const { ErroRpc } = await import('@/lib/rpc')
      throw new ErroRpc('chamado_inexistente', 'Chamado não encontrado')
    }
    const painel = screen.getByRole('complementary', { name: 'Detalhe do chamado' })
    fireEvent.click(within(painel).getByRole('button', { name: 'Concluir' }))
    expect(await within(painel).findByText('Chamado não encontrado')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Abertos\s*5/ })).toBeInTheDocument()
  })

  it('RT-05 · servidor fora: erro com Tentar de novo', async () => {
    await abrir('administrador', { falhaCarregar: true }).catch(() => undefined)
    expect(await screen.findByText('Não foi possível carregar os chamados')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('RT-05 · sem chamados: mensagem vazia', async () => {
    await abrir('administrador', { abertos: [], concluidos: [] })
    expect(screen.getByText('Nenhum chamado aberto')).toBeInTheDocument()
  })
})

describe('RT-05 · H20 Novo chamado', () => {
  async function abrirNovo(perfil: keyof typeof EU = 'administrador') {
    await abrir(perfil)
    fireEvent.click(screen.getByRole('button', { name: 'Novo chamado' }))
    return await screen.findByRole('dialog', { name: 'Novo chamado' })
  }
  const opcoes = (j: HTMLElement) => within(within(j).getByLabelText('Para')).getAllByRole('option').map((o) => o.textContent)

  it('RT-05 · vendedor abre só para supervisor', async () => {
    const j = await abrirNovo('operador_caixa')
    const o = opcoes(j)
    expect(o).toContain('Carla · Supervisor de caixa')
    expect(o).toContain('Qualquer supervisor de caixa')
    expect(o.some((t) => /Operador|Gerente|Lucas|Marcos|Ana/.test(t ?? ''))).toBe(false)
  })

  it('RT-05 · supervisor abre para vendedor ou gerente (sem a si mesmo, sem inativo)', async () => {
    const j = await abrirNovo('supervisor_caixa')
    const o = opcoes(j)
    expect(o).toEqual(expect.arrayContaining(['Ana · Operador de caixa', 'Arthur · Operador de caixa', 'Marcos · Gerente', 'Qualquer operador de caixa', 'Qualquer gerente']))
    expect(o.some((t) => /Carla|Bia|Lucas|Administrador|Faturista/.test(t ?? ''))).toBe(false)
  })

  it('RT-05 · campos obrigatórios apontam o que falta e nada vai ao banco', async () => {
    const j = await abrirNovo()
    fireEvent.click(within(j).getByRole('button', { name: 'Abrir chamado' }))
    expect(within(j).getByText('Escolha para quem é o chamado')).toBeInTheDocument()
    expect(within(j).getAllByText('Escolha a categoria')).toHaveLength(2) // o texto da opção e o erro
    expect(within(j).getByText('Informe o assunto')).toBeInTheDocument()
    expect(chamadas('abrir')).toHaveLength(0)
  })

  it('RT-05 · abre para um usuário: categoria, assunto e descrição vão no abrir_chamado; o novo aparece na lista', async () => {
    const j = await abrirNovo()
    await waitFor(() => expect(within(j).getByLabelText('Para')).toHaveTextContent('Marcos'))
    fireEvent.change(within(j).getByLabelText('Para'), { target: { value: 'usuario:u-marcos' } })
    fireEvent.change(within(j).getByLabelText('Categoria'), { target: { value: 'Caixa' } })
    fireEvent.change(within(j).getByLabelText('Assunto'), { target: { value: '  Troco acabou  ' } })
    fireEvent.change(within(j).getByLabelText('Descrição'), { target: { value: 'Faltam moedas' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Abrir chamado' }))
    expect(await screen.findByText('Chamado aberto')).toBeInTheDocument()
    expect(chamadas('abrir')[0].args[0]).toEqual({ categoria: 'Caixa', titulo: 'Troco acabou', descricao: 'Faltam moedas', paraUsuario: 'u-marcos', paraPerfil: null })
    expect(within(coluna('Aberto')).getByRole('button', { name: 'Troco acabou' })).toHaveTextContent('Lucas para Marcos')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('RT-05 · abre para um perfil inteiro (qualquer supervisor)', async () => {
    const j = await abrirNovo('operador_caixa')
    await waitFor(() => expect(opcoes(j)).toContain('Qualquer supervisor de caixa'))
    fireEvent.change(within(j).getByLabelText('Para'), { target: { value: 'perfil:perfil-sup' } })
    fireEvent.change(within(j).getByLabelText('Categoria'), { target: { value: 'Estoque' } })
    fireEvent.change(within(j).getByLabelText('Assunto'), { target: { value: 'Sem sacola' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Abrir chamado' }))
    await screen.findByText('Chamado aberto')
    expect(chamadas('abrir')[0].args[0]).toMatchObject({ paraUsuario: null, paraPerfil: 'perfil-sup' })
  })

  it('RT-05 · Esc fecha sem criar', async () => {
    const j = await abrirNovo()
    fireEvent.keyDown(j, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(chamadas('abrir')).toHaveLength(0)
  })
})

describe('RT-05 · H20 Concluídos', () => {
  async function abrirConcluidos() {
    await abrir()
    fireEvent.click(screen.getByRole('tab', { name: /Concluídos/ }))
    await screen.findByRole('grid', { name: 'Chamados concluídos' })
  }

  it('RT-05 · lista paginada de 10 em 10, indicadores e gráfico por categoria', async () => {
    await abrirConcluidos()
    const t = screen.getByRole('grid', { name: 'Chamados concluídos' })
    expect(within(t).getAllByRole('row')).toHaveLength(11) // cabeçalho + 10
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getByText('2 de 2')).toBeInTheDocument()
    expect(within(screen.getByRole('grid', { name: 'Chamados concluídos' })).getAllByRole('row')).toHaveLength(3)
    expect(screen.getByText('Concluídos no período')).toBeInTheDocument()
    expect(screen.getByText('Categoria mais frequente')).toBeInTheDocument()
    const grafico = screen.getByRole('region', { name: 'Concluídos por categoria' })
    expect(within(grafico).getAllByRole('listitem')[0]).toHaveTextContent('Estoque')
    expect(within(grafico).getAllByRole('listitem')[0]).toHaveTextContent('4')
  })

  it('RT-05 · período De/Até recarrega os concluídos; fim antes do início é recusado', async () => {
    await abrirConcluidos()
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-11-25' } })
    await waitFor(() => expect(chamadas('concluidos').at(-1)?.args).toEqual(['2026-11-25', '2026-11-30']))
    expect(screen.getByRole('tab', { name: /Concluídos\s*4/ })).toBeInTheDocument()
    const antes = chamadas('concluidos').length
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-11-20' } })
    expect(await screen.findByText('A data final não pode ser antes da inicial')).toBeInTheDocument()
    expect(chamadas('concluidos')).toHaveLength(antes)
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-12-05' } })
    expect(await screen.findByText('Não há chamados concluídos em data futura')).toBeInTheDocument()
  })

  it('RT-05 · resposta atrasada de um período anterior não sobrescreve a do período atual', async () => {
    await abrirConcluidos()
    const c = (id: string) => ({ ...concluidosExemplo()[0], id, titulo: `Chamado ${id}` })
    const adiados: Record<string, (l: ReturnType<typeof c>[]) => void> = {}
    fonte.concluidos = (de) =>
      new Promise((resolver) => {
        adiados[de] = resolver
      })
    // 1) muda para o dia 25 (demora) e 2) logo depois para o dia 27 (responde primeiro)
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-11-25' } })
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-11-27' } })
    await waitFor(() => expect(adiados['2026-11-27']).toBeDefined())
    adiados['2026-11-27']([c('novo1'), c('novo2')])
    await waitFor(() => expect(screen.getByRole('tab', { name: /Concluídos\s*2/ })).toBeInTheDocument())
    // a resposta do dia 25 chega depois, com 4 chamados: tem que ser ignorada
    adiados['2026-11-25']([c('velho1'), c('velho2'), c('velho3'), c('velho4')])
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByRole('tab', { name: /Concluídos\s*2/ })).toBeInTheDocument()
    const t = screen.getByRole('grid', { name: 'Chamados concluídos' })
    expect(within(t).getByText('Chamado novo1')).toBeInTheDocument()
    expect(within(t).queryByText('Chamado velho1')).toBeNull()
    expect(screen.getByLabelText('De')).toHaveValue('2026-11-27')
  })

  it('RT-05 · Relatório abre a pré-visualização com Imprimir', async () => {
    await abrirConcluidos()
    fireEvent.click(screen.getByRole('button', { name: 'Relatório' }))
    const j = await screen.findByRole('dialog', { name: 'Relatório de chamados concluídos' })
    expect(within(j).getByTitle('Pré-visualização do relatório')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: 'Imprimir' })).toBeInTheDocument()
  })

  it('RT-05 · relatório em HTML: período, indicadores, categorias, linhas e texto escapado', () => {
    const lista = concluidosExemplo().slice(0, 2)
    lista[0].titulo = '<b>Troca</b> & "teste"'
    const html = htmlRelatorio({ loja: 'PNZ', usuario: 'Lucas', periodo: { de: '2026-11-01', ate: '2026-11-30' }, emitidoEm: AGORA_EXEMPLO, chamados: lista })
    expect(html).toContain('Período de 01/11/2026 a 30/11/2026')
    expect(html).toContain('Emitido em 30/11/2026 10:00')
    expect(html).toContain('&lt;b&gt;Troca&lt;/b&gt; &amp; &quot;teste&quot;')
    expect(html).not.toContain('<b>Troca</b>')
    expect(html).toContain('Concluídos no período')
    expect(htmlRelatorio({ loja: 'PNZ', usuario: 'L', periodo: { de: '2026-11-01', ate: '2026-11-02' }, emitidoEm: AGORA_EXEMPLO, chamados: [] })).toContain('Nenhum chamado concluído no período')
  })
})

describe('RT-05 · H20 regras', () => {
  it('RT-05 · data relativa na hora do servidor (fuso de Recife)', () => {
    expect(quando('2026-11-30T09:12:00-03:00', AGORA_EXEMPLO)).toBe('hoje 09:12')
    expect(quando('2026-11-30T23:30:00-03:00', '2026-12-01T00:10:00-03:00')).toBe('ontem 23:30')
    expect(quando('2026-11-21T11:30:00-03:00', AGORA_EXEMPLO)).toBe('21/11 11:30')
    expect(quando('2025-03-02T11:30:00-03:00', AGORA_EXEMPLO)).toBe('02/03/2025')
    // 00:30 UTC de 01/12 ainda é 30/11 em Recife
    expect(dataNaLoja('2026-12-01T00:30:00Z')).toBe('2026-11-30')
  })

  it('RT-05 · duração, período padrão e paginação', () => {
    expect(duracao(25)).toBe('25 min')
    expect(duracao(130)).toBe('2 h 10 min')
    expect(duracao(60)).toBe('1 h')
    expect(duracao(1500)).toBe('1 d 1 h')
    expect(duracao(null)).toBe('-')
    expect(periodoPadrao('2026-11-30')).toEqual({ de: '2026-11-01', ate: '2026-11-30' })
    expect(validarPeriodo({ de: '2026-11-01', ate: '2026-11-30' }, '2026-11-30')).toBeNull()
    const p = paginar(Array.from({ length: 23 }, (_, i) => i), 9)
    expect(p).toMatchObject({ pagina: 3, paginas: 3 })
    expect(p.itens).toHaveLength(3)
    expect(paginar([], 1)).toMatchObject({ pagina: 1, paginas: 1, itens: [] })
  })

  it('RT-05 · indicadores: total, tempo médio e categoria mais frequente', () => {
    const i = indicadores(concluidosExemplo())
    expect(i.total).toBe(12)
    expect(i.categoriaTop).toEqual({ categoria: 'Estoque', contagem: 4 })
    expect(i.tempoMedioMin).toBe(30 + Math.round((11 * 25) / 2))
  })

  it('RT-05 · destinos: administrador alcança todos (menos ele e os inativos)', () => {
    const d = destinosPermitidos('u-lucas', 'administrador', PESSOAS_EXEMPLO, PERFIS_EXEMPLO)
    expect(d.filter((x) => x.tipo === 'usuario').map((x) => x.id).sort()).toEqual(['u-ana', 'u-arthur', 'u-carla', 'u-marcos'])
    expect(d.filter((x) => x.tipo === 'perfil')).toHaveLength(5)
  })

  it('RT-05 · filtrar e contar por categoria', () => {
    const l = chamadosExemplo()
    expect(filtrar(l, '', 'Estoque')).toHaveLength(2)
    expect(filtrar(l, 'ARTHUR', 'todas')).toHaveLength(1)
    expect(contagemPorCategoria(l).map((c) => `${c.rotulo}:${c.contagem}`)).toEqual(['Todas:5', 'Estoque:2', 'Caixa:1', 'Cliente:1', 'Sistema:1'])
  })
})
