// Menu lateral do HOST. A ordem e os grupos vêm do desenho (FigCraft, ui.sidebar).
// Um item só aparece se a tela já tem rota (listarTelas) e o usuário tem a permissão dela.
// Tela nova que precisa entrar no menu: peça ao pdv-retaguarda para pôr o código aqui.
import type { RotaTela } from '@/app/tipos'
import type { NomeIcone } from '@/ui'

export const BASE_HOST = '/host'
/** Permissão para entrar no HOST (catálogo do pdv-banco). */
export const PERMISSAO_HOST = 'host.acessar'
/** Tela de entrar do HOST (H01, semMoldura). */
export const URL_ENTRAR = '/host/entrar'

export interface ItemMenuConfig {
  rotulo: string
  icone: NomeIcone
  /** Códigos de tela que este item abre (o primeiro que existir). */
  codigos: string[]
  /** Se a tela ainda não tem código no inventário, acha pelo título da rota. */
  titulos?: string[]
}

export interface GrupoMenuConfig {
  titulo: string | null
  itens: ItemMenuConfig[]
}

export const MENU: GrupoMenuConfig[] = [
  {
    titulo: null,
    itens: [
      { rotulo: 'Início', icone: 'grafico', codigos: ['H02'] },
      { rotulo: 'Caixas', icone: 'caixa', codigos: ['H03'] },
      { rotulo: 'Clientes', icone: 'pessoas', codigos: ['H04'] },
      { rotulo: 'Estoque', icone: 'pacote', codigos: ['H06'] },
      { rotulo: 'Contas a receber', icone: 'moeda', codigos: ['H13'] },
      { rotulo: 'Contas a pagar', icone: 'carteira', codigos: [], titulos: ['Contas a pagar'] },
      { rotulo: 'Relatórios', icone: 'doc', codigos: ['H23'] },
      { rotulo: 'Chamados', icone: 'chat', codigos: ['H20'] },
    ],
  },
  {
    titulo: 'Cadastros',
    itens: [
      { rotulo: 'Fornecedores', icone: 'caminhao', codigos: ['H21'] },
      { rotulo: 'Formas de pagamento', icone: 'cartao', codigos: ['H17'] },
      { rotulo: 'Usuários', icone: 'pessoa', codigos: ['H19'] },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { rotulo: 'Configurações', icone: 'engrenagem', codigos: ['H18'] },
      { rotulo: 'Fiscal', icone: 'nota', codigos: ['H25'] },
      { rotulo: 'Integrações', icone: 'link', codigos: ['H22'] },
    ],
  },
]

export interface ItemMenu {
  codigo: string
  rotulo: string
  icone: NomeIcone
  caminho: string
  /** URL completa: /host ou /host/<caminho> */
  para: string
}

export interface GrupoMenu {
  titulo: string | null
  itens: ItemMenu[]
}

export function urlDaTela(caminho: string): string {
  return caminho ? `${BASE_HOST}/${caminho}` : BASE_HOST
}

function acharTela(telas: RotaTela[], item: ItemMenuConfig): RotaTela | undefined {
  // Só telas dentro da moldura e sem parâmetro no caminho (subtelas como clientes/:id não entram no menu).
  const doHost = telas.filter((t) => t.app === 'host' && !t.semMoldura && !t.caminho.includes(':'))
  for (const c of item.codigos) {
    const t = doHost.find((x) => x.codigo === c)
    if (t) return t
  }
  return item.titulos?.length ? doHost.find((x) => item.titulos!.includes(x.titulo)) : undefined
}

/** Grupos e itens que este usuário vê. Grupo sem item some. */
export function montarMenu(telas: RotaTela[], tem: (chave?: string | null) => boolean, config: GrupoMenuConfig[] = MENU): GrupoMenu[] {
  const grupos: GrupoMenu[] = []
  for (const g of config) {
    const itens: ItemMenu[] = []
    for (const item of g.itens) {
      const t = acharTela(telas, item)
      if (!t || !tem(t.permissao)) continue
      itens.push({ codigo: t.codigo, rotulo: item.rotulo, icone: item.icone, caminho: t.caminho, para: urlDaTela(t.caminho) })
    }
    if (itens.length) grupos.push({ titulo: g.titulo, itens })
  }
  return grupos
}

/** Item aceso para a URL atual: o de caminho mais longo que é prefixo (clientes/123 acende Clientes). */
export function itemAtivo(grupos: GrupoMenu[], pathname: string): ItemMenu | undefined {
  const rel = pathname.replace(/^\/host\/?/, '').replace(/\/+$/, '')
  let melhor: ItemMenu | undefined
  for (const it of grupos.flatMap((g) => g.itens)) {
    const bate = it.caminho === '' ? rel === '' : rel === it.caminho || rel.startsWith(`${it.caminho}/`)
    if (bate && (!melhor || it.caminho.length > melhor.caminho.length)) melhor = it
  }
  return melhor
}

/**
 * Para onde mandar quem chega em /host (ou numa tela sem permissão):
 * o Início, se existir e for liberado; senão o primeiro item do menu; senão nenhum.
 */
export function destinoInicial(telas: RotaTela[], tem: (chave?: string | null) => boolean): string | null {
  const indice = telas.find((t) => t.app === 'host' && t.caminho === '' && !t.semMoldura)
  if (indice && tem(indice.permissao)) return BASE_HOST
  const primeiro = montarMenu(telas, tem)[0]?.itens[0]
  return primeiro ? primeiro.para : null
}
