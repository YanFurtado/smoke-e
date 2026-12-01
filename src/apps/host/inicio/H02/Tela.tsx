// H02 Início (RT-01): cartão Hoje com dados reais (inicio_hoje), vendas por forma de pagamento, chamados
// pendentes, produtos para repor na frente e o botão Etiquetas. Hora e data sempre do servidor. Atualiza sozinho
// quando muda venda, caixa ou estoque da loja (tempo real) e a cada minuto.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, cx, reais, Situacao } from '@/ui'
import { Etiquetas } from './Etiquetas'
import { fonteH02, type CaixaAberto, type ChamadoH02, type ProdutoH02 } from './fonte'
import { dataPorExtenso, hora, porcento, quando, terminal } from './formato'
import type { InicioHojeH02 } from './stub-rpc'

const MINUTO = 60_000

/** Caminho de outra tela do HOST pelo código (null se ainda não existe ou o usuário não tem a permissão). */
function useCaminhoDaTela(codigo: string): string | null {
  const { temPermissao } = useSessao()
  return useMemo(() => {
    const t = listarTelas().find((x) => x.app === 'host' && x.codigo === codigo)
    if (!t || !temPermissao(t.permissao)) return null
    return t.caminho ? `/host/${t.caminho}` : '/host'
  }, [codigo, temPermissao])
}

interface Estado {
  hoje: InicioHojeH02 | null
  caixas: CaixaAberto[] | null
  chamados: ChamadoH02[] | null
  repor: ProdutoH02[] | null
  erro: string | null
}

export default function TelaInicio() {
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const [e, setE] = useState<Estado>({ hoje: null, caixas: null, chamados: null, repor: null, erro: null })
  const [etiquetas, setEtiquetas] = useState(false)
  const verEstoque = temPermissao('estoque.ver')
  const verCaixas = temPermissao('host.caixas')
  const caminhoChamados = useCaminhoDaTela('H20')
  const caminhoEstoque = useCaminhoDaTela('H06')

  const carregar = useCallback(async () => {
    if (!lojaId) return
    const f = fonteH02()
    const [hoje, caixas, chamados, repor] = await Promise.allSettled([
      f.hoje(lojaId),
      verCaixas ? f.caixasAbertos(lojaId) : Promise.resolve(null),
      f.chamados(),
      verEstoque ? f.repor(lojaId) : Promise.resolve(null),
    ])
    setE((a) => ({
      hoje: hoje.status === 'fulfilled' ? hoje.value : a.hoje,
      caixas: caixas.status === 'fulfilled' ? caixas.value : null,
      chamados: chamados.status === 'fulfilled' ? chamados.value : a.chamados,
      repor: repor.status === 'fulfilled' ? repor.value : null,
      erro: hoje.status === 'rejected' ? (hoje.reason instanceof Error ? hoje.reason.message : 'Erro no servidor') : null,
    }))
  }, [lojaId, verCaixas, verEstoque])

  useEffect(() => {
    setE({ hoje: null, caixas: null, chamados: null, repor: null, erro: null })
    void carregar()
    if (!lojaId) return
    let espera: ReturnType<typeof setTimeout> | undefined
    // Várias mudanças seguidas (uma venda mexe em vendas, caixas e estoque) viram uma leitura só.
    const cancelar = fonteH02().assinar(lojaId, () => {
      clearTimeout(espera)
      espera = setTimeout(() => void carregar(), 800)
    })
    const relogio = setInterval(() => {
      if (document.visibilityState !== 'hidden') void carregar()
    }, MINUTO)
    return () => {
      cancelar()
      clearTimeout(espera)
      clearInterval(relogio)
    }
  }, [lojaId, carregar])

  const h = e.hoje
  const totalFormas = h ? h.por_forma.reduce((s, x) => s + Number(x.valor), 0) : 0
  // Barras em escala da maior forma (como no desenho); o percentual é sobre o total.
  const maiorForma = h ? Math.max(0, ...h.por_forma.map((x) => Number(x.valor))) : 0
  const reporOrdenado = useMemo(
    () => (e.repor ? [...e.repor].sort((a, b) => a.quantidade / (a.minimo || 1) - b.quantidade / (b.minimo || 1) || a.descricao.localeCompare(b.descricao)) : null),
    [e.repor],
  )

  return (
    <div className="flex flex-col gap-5 tablet:gap-4">
      <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
        <div>
          <h1 className="text-pagina-celular font-medium tablet:text-pagina">Início</h1>
          <p className="mt-1 text-celula text-secundario">
            {h ? `${dataPorExtenso(h.agora)} · Loja ${sessao?.loja.sigla ?? ''}` : `Loja ${sessao?.loja.sigla ?? ''}`}
          </p>
        </div>
        {verEstoque && (
          <Botao icone="impressora" onClick={() => setEtiquetas(true)} className="max-tablet:w-full">
            Etiquetas
          </Botao>
        )}
      </div>

      {e.erro && (
        <Aviso tom="erro" titulo="Não foi possível atualizar o Início" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
          {e.erro}
        </Aviso>
      )}

      {!h ? (
        !e.erro && (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando
          </p>
        )
      ) : (
        <>
          <CartaoHoje hoje={h} caixas={e.caixas} />

          <div className="grid gap-4 computador:grid-cols-[minmax(0,1fr)_400px]">
            <Cartao
              titulo="Vendas por forma de pagamento"
              direita={<span className="font-mono text-celula text-apagado">{reais(totalFormas)}</span>}
              rotulo="vendas-por-forma"
            >
              {h.por_forma.length === 0 ? (
                <p className="py-6 text-center text-celula text-apagado">Nenhuma venda hoje</p>
              ) : (
                <ul className="flex flex-col gap-5 pb-1">
                  {h.por_forma.map((f) => (
                    <li key={f.forma} className="flex flex-col gap-2">
                      <div className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate text-corpo">{f.forma}</span>
                        <span className="font-mono text-corpo">{reais(Number(f.valor))}</span>
                        <span className="w-14 text-right font-mono text-celula text-apagado">{porcento(Number(f.valor), totalFormas)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-campo" aria-hidden>
                        <div className="h-full rounded-full bg-secundario" style={{ width: `${maiorForma ? (Number(f.valor) / maiorForma) * 100 : 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-linha pt-4">
                <span className="text-celula text-secundario">NFC-e emitidas</span>
                <Situacao tom="apagado">{h.fiscal || 'Aguarda integração fiscal'}</Situacao>
              </div>
            </Cartao>

            <div className="flex min-w-0 flex-col gap-4">
              <Cartao
                titulo="Chamados pendentes"
                contagem={h.chamados_pendentes}
                direita={caminhoChamados && <LinkCartao para={caminhoChamados}>Ver todos</LinkCartao>}
                rotulo="chamados"
              >
                {!e.chamados || e.chamados.length === 0 ? (
                  <p className="py-4 text-celula text-apagado">Nenhum chamado pendente</p>
                ) : (
                  <ul className="flex flex-col">
                    {e.chamados.slice(0, 3).map((c, i) => (
                      <li key={c.id} className={cx('flex flex-col gap-0.5 py-3', i > 0 && 'border-t border-linha')}>
                        <span className="text-corpo">{c.titulo}</span>
                        <span className="text-meta text-apagado">
                          {c.categoria} · {c.aberto_por} · {quando(c.criado_em, h.agora)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>

              {reporOrdenado && (
                <Cartao
                  titulo="Para repor na frente"
                  contagem={h.produtos_repor}
                  direita={caminhoEstoque && <LinkCartao para={caminhoEstoque}>Abrir estoque</LinkCartao>}
                  rotulo="repor"
                >
                  {reporOrdenado.length === 0 ? (
                    <p className="py-4 text-celula text-apagado">Nada para repor</p>
                  ) : (
                    <>
                      <p className="pb-2 text-right text-meta text-apagado">Frente / mín.</p>
                      <ul className="flex flex-col">
                        {reporOrdenado.slice(0, 5).map((p) => (
                          <li key={p.id} className="flex min-h-10 items-center gap-3 border-t border-linha py-2">
                            <span className="min-w-0 flex-1 truncate text-celula">{p.descricao}</span>
                            <span className={cx('font-mono text-celula', p.quantidade <= 0 ? 'text-erro' : 'text-tinta')}>
                              {p.quantidade}/{p.minimo}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Cartao>
              )}
            </div>
          </div>
        </>
      )}

      {etiquetas && lojaId && <Etiquetas lojaId={lojaId} aoFechar={() => setEtiquetas(false)} />}
    </div>
  )
}

function CartaoHoje({ hoje: h, caixas }: { hoje: InicioHojeH02; caixas: CaixaAberto[] | null }) {
  const subVendas = h.vendas_dav != null && h.vendas_nfce != null ? `DAV ${h.vendas_dav} · NFC-e ${h.vendas_nfce}` : undefined
  const subCaixas = caixas && caixas.length > 0 ? caixas.map((c) => terminal(c.terminal)).join(' · ') : h.caixas_abertos === 0 ? 'nenhum aberto' : undefined
  const quadros: { rotulo: string; valor: string; sub?: string }[] = [
    { rotulo: 'Vendido', valor: reais(Number(h.vendido)), sub: 'PRAZO líquido incluído' },
    { rotulo: 'Vendas', valor: String(h.vendas), sub: subVendas },
    { rotulo: 'Caixas abertos', valor: String(h.caixas_abertos), sub: subCaixas },
    { rotulo: 'Produtos para repor', valor: String(h.produtos_repor), sub: 'na frente de loja' },
  ]
  return (
    <section aria-labelledby="h02-hoje" className="flex flex-col gap-3 tablet:rounded-cartao tablet:border tablet:border-linha tablet:bg-cartao tablet:px-5 tablet:py-4">
      <div className="flex items-baseline justify-between">
        <h2 id="h02-hoje" className="text-destaque font-medium tablet:text-corpo tablet:font-normal">
          Hoje
        </h2>
        <span className="text-meta text-apagado max-tablet:hidden">atualizado às {hora(h.agora)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 tablet:grid-cols-4 tablet:gap-0 tablet:divide-x tablet:divide-linha">
        {quadros.map((q, i) => (
          <div
            key={q.rotulo}
            className={cx(
              'flex min-w-0 flex-col gap-1 rounded-cartao border border-linha bg-cartao p-4 tablet:rounded-none tablet:border-0 tablet:bg-transparent tablet:p-0 tablet:py-1',
              i > 0 && 'tablet:pl-5',
            )}
          >
            <dt className="text-celula text-secundario">{q.rotulo}</dt>
            <dd className="text-quadro-celular tablet:text-quadro">{q.valor}</dd>
            {q.sub && <dd className="text-meta text-apagado tablet:truncate">{q.sub}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

function Cartao({ titulo, contagem, direita, rotulo, children }: { titulo: string; contagem?: number; direita?: ReactNode; rotulo: string; children: ReactNode }) {
  const id = `h02-${rotulo}`
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col rounded-cartao border border-linha bg-cartao px-5 pb-4 pt-4">
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 id={id} className="flex items-baseline gap-2 text-destaque">
          {titulo}
          {contagem != null && <span className="font-mono text-meta text-apagado">{contagem}</span>}
        </h2>
        {direita}
      </div>
      {children}
    </section>
  )
}

function LinkCartao({ para, children }: { para: string; children: ReactNode }) {
  return (
    <Link to={para} className="inline-flex h-10 items-center rounded-controle px-2 text-celula text-secundario transition-colors duration-150 ease-padrao hover:bg-campo hover:text-tinta computador:h-8">
      {children}
    </Link>
  )
}
