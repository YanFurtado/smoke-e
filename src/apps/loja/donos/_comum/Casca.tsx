/*
  Casca do painel dos donos (O02 a O08): topo preto com o nome de quem entrou, "Comissões a pagar", Ver loja e Sair;
  abas no tablet e no computador; barra de baixo no celular (a quinta, "Mais", abre Agenda, Ajustes, Ver loja e Sair).
  Também exige o login (sem ele, vai para /loja/donos?volta=…) e a permissão da aba (a RPC barra de verdade).
  Prévias: smokehouse-ecommerce/design/figcraft/previas/O02_*.
*/
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ExigeLogin, useSessao } from '@/lib/sessao'
import { cx, Icone, reais, type NomeIcone } from '@/ui'
import { BotaoLoja, FolhaDeBaixoLoja, logoBranco } from '@/ui/loja'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLoja } from '../../_moldura/contexto'
import { PERMISSAO } from './acesso'
import { caminhosDonos } from './caminhos'
import { comissoesAPagar, listarPedidos } from './dados'
import { useFiltros } from './filtros'
import { useAoMudar } from './mudancas'
import { assinarPedidos } from './tempoReal'

export type AbaDonos = 'visao-geral' | 'financeiro' | 'pedidos' | 'equipe' | 'agenda' | 'ajustes'

interface DadosAba {
  id: AbaDonos
  rotulo: string
  caminho: string
  icone: NomeIcone
  /** Permissão que abre a aba. Pedidos abrem também com o painel inteiro. */
  exige: 'painel' | 'pedidos'
  /** Na barra de baixo do celular fica dentro de "Mais". */
  noMais?: boolean
}

export const ABAS: DadosAba[] = [
  { id: 'visao-geral', rotulo: 'Visão geral', caminho: caminhosDonos.visaoGeral, icone: 'grafico', exige: 'painel' },
  { id: 'financeiro', rotulo: 'Financeiro', caminho: caminhosDonos.financeiro, icone: 'moeda', exige: 'painel' },
  { id: 'pedidos', rotulo: 'Pedidos', caminho: caminhosDonos.pedidos, icone: 'caixa', exige: 'pedidos' },
  { id: 'equipe', rotulo: 'Equipe', caminho: caminhosDonos.equipe, icone: 'pessoas', exige: 'painel' },
  { id: 'agenda', rotulo: 'Agenda', caminho: caminhosDonos.agenda, icone: 'calendario', exige: 'painel', noMais: true },
  { id: 'ajustes', rotulo: 'Ajustes', caminho: caminhosDonos.ajustes, icone: 'engrenagem', exige: 'painel', noMais: true },
]

export function CascaDonos({ aba, children }: { aba: AbaDonos; children: ReactNode }) {
  return (
    <ExigeLogin entrarEm={caminhosDonos.entrar} carregando={<div className="min-h-dvh bg-loja-preto" aria-busy="true" />}>
      <Dentro aba={aba}>{children}</Dentro>
    </ExigeLogin>
  )
}

function Dentro({ aba, children }: { aba: AbaDonos; children: ReactNode }) {
  const { sessao, temPermissao, sair } = useSessao()
  const { siglaSalva } = useLoja()
  const navegar = useNavigate()
  const local = useLocation()
  const filtros = useFiltros()
  const [maisAberto, setMaisAberto] = useState(false)

  const podePainel = temPermissao(PERMISSAO.painel)
  const podePedidos = podePainel || temPermissao(PERMISSAO.pedidos)
  const pode = (a: DadosAba) => (a.exige === 'painel' ? podePainel : podePedidos)
  const abaAtual = ABAS.find((a) => a.id === aba)!
  const abas = ABAS.filter(pode)

  const [comissoes, setComissoes] = useState<number | null>(null)
  const [novos, setNovos] = useState(0)

  const lerTopo = useCallback(() => {
    if (podePainel) comissoesAPagar().then(setComissoes, () => undefined)
    if (podePedidos) listarPedidos({ loja: 'ALL', situacao: 'novo' }).then((l) => setNovos(l.length), () => undefined)
  }, [podePainel, podePedidos])
  useEffect(lerTopo, [lerTopo, local.pathname])
  useAoMudar(['pedidos', 'comissoes'], lerTopo)
  useEffect(() => (podePedidos ? assinarPedidos() : undefined), [podePedidos])

  const aoSair = async () => {
    await sair()
    navegar(caminhosDonos.entrar, { replace: true })
  }
  const verLoja = siglaSalva ? caminhoLoja.inicio(siglaSalva) : caminhoLoja.escolher()
  const inicial = (sessao?.usuario.nome ?? 'D').trim().charAt(0).toUpperCase() || 'D'

  if (!pode(abaAtual)) return <SemAcesso nome={sessao?.usuario.nome ?? ''} aoTrocar={aoSair} verLoja={verLoja} />

  const noMais = abaAtual.noMais
  return (
    <div className="min-h-dvh bg-loja-fundo text-loja-texto" data-donos={aba}>
      <header className="loja-escuro bg-loja-preto text-white">
        <div className="mx-auto flex h-[60px] w-full max-w-[1200px] items-center justify-between gap-3 px-4 tablet:px-8 computador:px-0">
          <div className="flex min-w-0 items-center gap-3">
            <img src={logoBranco} alt="Smoke House" className="h-9 w-11 shrink-0 object-contain tablet:h-10 tablet:w-12" />
            <span className="whitespace-nowrap rounded-full bg-loja-amarelo px-3 py-1 text-[12px] font-bold text-loja-preto">Painel dos donos</span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <p className="hidden text-right leading-tight tablet:block">
              <b className="block text-[14px] font-semibold">{sessao?.usuario.nome}</b>
              <small className="text-[12px] text-white/70">
                {comissoes === null ? ' ' : comissoes > 0 ? `Comissões a pagar: ${reais(comissoes)}` : 'Tudo em dia'}
              </small>
            </p>
            <Link
              to={verLoja}
              className="hidden h-10 items-center rounded-full border border-white/45 px-4 text-[14px] font-semibold transition-colors duration-150 ease-padrao hover:bg-white/10 tablet:inline-flex"
            >
              Ver loja
            </Link>
            <button
              type="button"
              onClick={aoSair}
              className="hidden h-10 items-center rounded-full border border-white/45 px-4 text-[14px] font-semibold transition-colors duration-150 ease-padrao hover:bg-white/10 tablet:inline-flex"
            >
              Sair
            </button>
            <button
              type="button"
              onClick={() => setMaisAberto(true)}
              aria-label={`${sessao?.usuario.nome ?? 'Conta'}: abrir o menu`}
              aria-haspopup="dialog"
              className="grid size-9 place-items-center rounded-full bg-loja-verde text-[15px] font-bold text-white tablet:hidden"
            >
              {inicial}
            </button>
          </div>
        </div>
        <nav aria-label="Painel dos donos" className="hidden bg-loja-preto-2 tablet:block">
          <ul className="mx-auto flex h-12 w-full max-w-[1200px] gap-1 overflow-x-auto px-8 computador:px-0">
            {abas.map((a) => {
              const ativa = a.id === aba
              return (
                <li key={a.id} className="shrink-0">
                  <Link
                    to={{ pathname: a.caminho, search: filtros.busca }}
                    aria-current={ativa ? 'page' : undefined}
                    className={cx(
                      'relative flex h-12 items-center gap-2 px-3.5 text-[14px] transition-colors duration-150 ease-padrao',
                      ativa ? 'font-semibold text-white' : 'text-white/70 hover:text-white',
                    )}
                  >
                    {a.rotulo}
                    {a.id === 'pedidos' && novos > 0 && <SeloNovos n={novos} />}
                    {ativa && <span aria-hidden className="absolute inset-x-3.5 bottom-0 h-[3px] rounded-full bg-loja-amarelo" />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </header>

      <main id="conteudo-donos" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-6 outline-none tablet:px-8 tablet:pb-16 tablet:pt-8 computador:px-0">
        {children}
      </main>

      <nav aria-label="Painel dos donos" className="loja-escuro fixed inset-x-0 bottom-0 z-40 bg-loja-preto pb-[env(safe-area-inset-bottom)] tablet:hidden">
        <ul className="grid grid-cols-5">
          {abas
            .filter((a) => !a.noMais)
            .map((a) => {
              const ativa = a.id === aba
              return (
                <li key={a.id}>
                  <Link
                    to={{ pathname: a.caminho, search: filtros.busca }}
                    aria-current={ativa ? 'page' : undefined}
                    className={cx('relative flex h-16 flex-col items-center justify-center gap-1 text-[11px]', ativa ? 'font-semibold text-loja-amarelo' : 'text-white/75')}
                  >
                    <span className="relative">
                      <Icone nome={a.icone} tamanho={22} />
                      {a.id === 'pedidos' && novos > 0 && <SeloNovos n={novos} flutuante />}
                    </span>
                    {a.rotulo}
                  </Link>
                </li>
              )
            })}
          <li>
            <button
              type="button"
              onClick={() => setMaisAberto(true)}
              aria-haspopup="dialog"
              className={cx('flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px]', noMais ? 'font-semibold text-loja-amarelo' : 'text-white/75')}
            >
              <Icone nome="pontos" tamanho={22} />
              Mais
            </button>
          </li>
        </ul>
      </nav>

      <FolhaDeBaixoLoja aberta={maisAberto} aoFechar={() => setMaisAberto(false)} titulo="Mais">
        <ul className="grid gap-1 text-[16px]">
          {abas
            .filter((a) => a.noMais)
            .map((a) => (
              <li key={a.id}>
                <Link
                  to={{ pathname: a.caminho, search: filtros.busca }}
                  onClick={() => setMaisAberto(false)}
                  className="flex h-12 items-center gap-3 rounded-controle px-2 font-medium hover:bg-loja-campo"
                >
                  <Icone nome={a.icone} tamanho={20} />
                  {a.rotulo}
                </Link>
              </li>
            ))}
          <li>
            <Link to={verLoja} className="flex h-12 items-center gap-3 rounded-controle px-2 font-medium hover:bg-loja-campo">
              <Icone nome="loja" tamanho={20} />
              Ver loja
            </Link>
          </li>
          <li>
            <button type="button" onClick={aoSair} className="flex h-12 w-full items-center gap-3 rounded-controle px-2 text-left font-medium text-loja-erro hover:bg-loja-campo">
              <Icone nome="sair" tamanho={20} />
              Sair
            </button>
          </li>
        </ul>
        {podePainel && comissoes !== null && (
          <p className="mt-3 border-t border-loja-linha pt-3 text-[13px] text-loja-secundario">
            {comissoes > 0 ? `Comissões a pagar: ${reais(comissoes)}` : 'Comissões em dia'}
          </p>
        )}
      </FolhaDeBaixoLoja>
    </div>
  )
}

function SeloNovos({ n, flutuante }: { n: number; flutuante?: boolean }) {
  return (
    <span
      role="status"
      aria-label={`${n} ${n === 1 ? 'pedido novo' : 'pedidos novos'}`}
      className={cx(
        'inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-loja-amarelo px-1 text-[11px] font-bold leading-none text-loja-preto',
        flutuante && 'absolute -right-3 -top-2',
      )}
    >
      {n}
    </span>
  )
}

function SemAcesso({ nome, aoTrocar, verLoja }: { nome: string; aoTrocar: () => void; verLoja: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-loja-fundo px-4">
      <section role="alert" className="grid w-full max-w-[420px] gap-4 rounded-[14px] border border-loja-linha bg-loja-cartao p-6 text-center">
        <h1 className="text-[18px] font-semibold">Sem acesso a esta tela</h1>
        <p className="text-[14px] text-loja-secundario">
          {nome ? `${nome} não tem` : 'Este usuário não tem'} permissão para ver esta parte do painel dos donos. Entre com outro usuário ou peça a liberação.
        </p>
        <div className="grid gap-2 tablet:grid-cols-2">
          <BotaoLoja variante="verde" onClick={aoTrocar}>
            Entrar com outro usuário
          </BotaoLoja>
          <Link to={verLoja} className="inline-flex h-10 items-center justify-center rounded-controle border-[1.5px] border-loja-texto px-5 text-sm font-medium">
            Voltar para a loja
          </Link>
        </div>
      </section>
    </div>
  )
}
