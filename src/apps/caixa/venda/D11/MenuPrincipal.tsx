// D11 · Menu principal (F11 ou o botão ☰ ao lado da busca). Os 12 itens da especificação, em grupos.
// O menu não executa nada: devolve a escolha em aoEscolher(acao) e quem abriu (D04, N01, moldura) abre a
// janela certa. Configurações pede a senha do supervisor aqui mesmo (caixa.configuracoes) e devolve o token.
//
// Teclado: ↑ ↓ Home End movem, Enter escolhe, Esc (ou F11 de novo) fecha. As teclas mostradas ao lado
// (F1, F9, F7, F8, F10, F6) também escolhem o item com o menu aberto.
// Celular: no fim, os aplicativos (Frente de caixa, Cupom fiscal, Retaguarda), que saem do topo.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { APLICATIVOS, useModoCaixa, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { autorizadores as listarAutorizadores, autorizar, ErroRpc } from '@/lib/rpc'
import { temPermissao } from '@/lib/sessao'
import { APPS_PDV, Icone, Janela, SenhaSupervisor, Tecla, cx, useTamanho, useTeclas, type AppPdv, type Autorizador, type NomeIcone } from '@/ui'

export type AcaoMenu =
  | 'suprimento'
  | 'sangria'
  | 'troca'
  | 'devolucao'
  | 'identificar_cliente'
  | 'credito_cliente'
  | 'observacao'
  | 'nova_venda'
  | 'trocar_venda'
  | 'alterar_valor'
  | 'cancelar_cupom'
  | 'configuracoes'

export interface ItemMenuPrincipal {
  acao: AcaoMenu
  rotulo: string
  icone: NomeIcone
  tecla?: string
}

/** Especificação, Menu principal: 12 itens, nesta ordem, em grupos separados por linha. */
export const GRUPOS_MENU: ItemMenuPrincipal[][] = [
  [
    { acao: 'suprimento', rotulo: 'Suprimento', icone: 'mais-circulo' },
    { acao: 'sangria', rotulo: 'Sangria', icone: 'caixa' },
  ],
  [
    { acao: 'troca', rotulo: 'Troca', icone: 'transferir' },
    { acao: 'devolucao', rotulo: 'Devolução', icone: 'voltar' },
  ],
  [
    { acao: 'identificar_cliente', rotulo: 'Identifica cliente', icone: 'pessoa', tecla: 'F1' },
    { acao: 'credito_cliente', rotulo: 'Crédito do cliente', icone: 'moeda' },
  ],
  [
    { acao: 'observacao', rotulo: 'Observação no cupom', icone: 'doc', tecla: 'F9' },
    { acao: 'nova_venda', rotulo: 'Nova venda', icone: 'mais', tecla: 'F7' },
    { acao: 'trocar_venda', rotulo: 'Trocar de venda', icone: 'nota', tecla: 'F8' },
    { acao: 'alterar_valor', rotulo: 'Alterar valor do item', icone: 'lapis', tecla: 'F10' },
    { acao: 'cancelar_cupom', rotulo: 'Cancelar cupom', icone: 'fechar', tecla: 'F6' },
  ],
  [{ acao: 'configuracoes', rotulo: 'Configurações', icone: 'engrenagem' }],
]

const ITENS = GRUPOS_MENU.flat()
const PERMISSAO_CONFIGURACOES = 'caixa.configuracoes'
const ORDEM_APPS: AppPdv[] = ['dav', 'nfce', 'host']

export interface MenuPrincipalProps {
  aberta: boolean
  aoFechar: () => void
  /** Item escolhido. Em Configurações, `token` vem quando o supervisor autorizou (null se o usuário já tem a permissão). */
  aoEscolher: (acao: AcaoMenu, extra?: { token: string | null }) => void
  /** Itens que aparecem apagados e não respondem (ex.: Cancelar cupom sem venda, Trocar de venda com uma só). */
  desativadas?: AcaoMenu[]
}

export function MenuPrincipal({ aberta, ...props }: MenuPrincipalProps) {
  if (!aberta) return null
  return <MenuAberto {...props} />
}

function MenuAberto({ aoFechar, aoEscolher, desativadas = [] }: Omit<MenuPrincipalProps, 'aberta'>) {
  const tamanho = useTamanho()
  const navegar = useNavigate()
  const modo = useModoCaixa()
  const { loja } = useSessaoCaixa()
  const lista = useRef<HTMLDivElement>(null)
  const ativos = ITENS.filter((i) => !desativadas.includes(i.acao))
  const [ativo, setAtivo] = useState<AcaoMenu | null>(ativos[0]?.acao ?? null)

  const [senha, setSenha] = useState<{ autorizadores: Autorizador[]; erro?: string; aguardando?: boolean } | null>(null)

  function escolher(acao: AcaoMenu) {
    if (desativadas.includes(acao)) return
    if (acao !== 'configuracoes') return aoEscolher(acao)
    if (temPermissao(PERMISSAO_CONFIGURACOES)) return aoEscolher(acao, { token: null })
    void pedirSenha()
  }

  async function pedirSenha() {
    setSenha({ autorizadores: [] })
    try {
      const r = await listarAutorizadores({ p_acao: PERMISSAO_CONFIGURACOES, p_loja_id: loja?.id })
      setSenha((s) => s && { ...s, autorizadores: (r ?? []).map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil })) })
    } catch (e) {
      setSenha((s) => s && { ...s, erro: e instanceof ErroRpc ? e.message : 'Não foi possível carregar quem autoriza' })
    }
  }

  async function confirmarSenha(usuario: string, senhaDigitada: string) {
    setSenha((s) => s && { ...s, aguardando: true, erro: undefined })
    try {
      const token = await autorizar({ p_acao: PERMISSAO_CONFIGURACOES, p_autorizador_id: usuario, p_senha: senhaDigitada, p_motivo: 'Configurações do caixa' })
      setSenha(null)
      aoEscolher('configuracoes', { token })
    } catch (e) {
      setSenha((s) => s && { ...s, aguardando: false, erro: e instanceof ErroRpc ? e.message : 'Não foi possível conferir a senha' })
    }
  }

  // teclas do menu: as mesmas do rodapé escolhem o item; F11 fecha (registradas dentro da Janela, na camada dela)
  const atalhos: Record<string, () => void> = { F11: aoFechar }
  for (const i of ITENS) if (i.tecla) atalhos[i.tecla] = () => escolher(i.acao)

  // o item ativo recebe o foco (setas)
  useEffect(() => {
    if (!ativo) return
    lista.current?.querySelector<HTMLElement>(`[data-acao="${ativo}"]`)?.focus({ preventScroll: false })
  }, [ativo])

  function mover(e: KeyboardEvent<HTMLDivElement>) {
    const i = ativos.findIndex((x) => x.acao === ativo)
    const passos: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: ativos.length - 1 }
    if (!(e.key in passos) || ativos.length === 0) return
    e.preventDefault()
    const j = (passos[e.key] + ativos.length) % ativos.length
    setAtivo(ativos[j].acao)
  }

  const titulo = (
    <span className="inline-flex items-center gap-3">
      Menu principal
      <Tecla aria-hidden>F11</Tecla>
    </span>
  )

  return (
    <>
      <Janela
        aberta
        // promover: Janela aceita título com a tecla desenhada (o tipo pede string; CabecalhoJanela já aceita ReactNode)
        titulo={titulo as unknown as string}
        aoFechar={aoFechar}
        largura={460}
      >
        <Atalhos mapa={atalhos} />
        <div ref={lista} role="menu" aria-label="Menu principal" aria-orientation="vertical" onKeyDown={mover} className="-mx-3 -my-2 flex flex-col">
          {GRUPOS_MENU.map((grupo, g) => (
            <div key={g} role="group" className={cx('flex flex-col gap-0.5 py-1.5', g > 0 && 'border-t border-linha')}>
              {grupo.map((item) => {
                const desativada = desativadas.includes(item.acao)
                const marcado = item.acao === ativo
                return (
                  <button
                    key={item.acao}
                    type="button"
                    role="menuitem"
                    data-acao={item.acao}
                    tabIndex={marcado ? 0 : -1}
                    aria-disabled={desativada || undefined}
                    aria-keyshortcuts={item.tecla}
                    onFocus={() => !desativada && setAtivo(item.acao)}
                    onClick={() => escolher(item.acao)}
                    className={cx(
                      'flex min-h-10 w-full items-center gap-3 rounded-controle px-3 text-left text-corpo outline-none transition-colors duration-150 ease-padrao',
                      marcado ? 'selecionado' : 'hover:bg-fundo',
                      desativada ? 'cursor-not-allowed text-apagado' : 'text-tinta',
                    )}
                  >
                    <Icone nome={item.icone} className={desativada ? 'text-apagado' : 'text-secundario'} />
                    <span className="min-w-0 flex-1 truncate">{item.rotulo}</span>
                    {item.tecla && <Tecla aria-hidden>{item.tecla}</Tecla>}
                    {item.acao === 'configuracoes' && !temPermissao(PERMISSAO_CONFIGURACOES) && (
                      <span className="inline-flex items-center gap-1.5 text-meta text-apagado">
                        <Icone nome="cadeado" tamanho={14} />
                        Senha do supervisor
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        {tamanho === 'celular' && (
          <nav aria-label="Aplicativos" className="-mx-3 mt-3 flex flex-col gap-0.5 border-t border-linha pt-3">
            <p className="px-3 pb-1 text-meta text-apagado">Aplicativos</p>
            {ORDEM_APPS.map((id) => (
              <a
                key={id}
                href={APLICATIVOS[id]}
                aria-current={id === modo ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  aoFechar()
                  if (id !== modo) navegar(APLICATIVOS[id])
                }}
                className={cx(
                  'flex min-h-10 items-center gap-3 rounded-controle px-3 text-corpo',
                  id === modo ? 'bg-campo font-medium text-tinta' : 'text-secundario active:bg-fundo',
                )}
              >
                <span aria-hidden className={cx('size-2 rounded-full', APPS_PDV[id].ponto)} />
                {APPS_PDV[id].nome}
              </a>
            ))}
          </nav>
        )}
      </Janela>
      <SenhaSupervisor
        aberta={!!senha}
        motivo="Configurações do caixa"
        detalhe="Peça a um supervisor para liberar"
        autorizadores={senha?.autorizadores}
        erro={senha?.erro}
        aguardando={senha?.aguardando}
        aoConfirmar={(u, s) => void confirmarSenha(u, s)}
        aoCancelar={() => setSenha(null)}
      />
    </>
  )
}

/** Fica dentro da Janela: os atalhos entram na camada de teclado dela (com a senha aberta por cima, calam). */
function Atalhos({ mapa }: { mapa: Record<string, () => void> }) {
  useTeclas(mapa)
  return null
}
