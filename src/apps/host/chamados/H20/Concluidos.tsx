// Aba Concluídos: período De/Até, indicadores, gráfico por categoria, lista paginada e relatório para imprimir.
import { useEffect, useState } from 'react'
import { Aviso, Botao, Campo, Quadro, Tabela, useTamanho } from '@/ui'
import { dataCompleta, duracao, indicadores, minutosAteConcluir, paginar, POR_PAGINA, quando, validarPeriodo, type Chamado, type Periodo } from './regras'

export interface ConcluidosProps {
  lista: Chamado[]
  periodo: Periodo
  hoje: string
  agora: string
  carregando: boolean
  /** Período confirmado (já válido). */
  aoMudarPeriodo: (p: Periodo) => void
  aoAbrir: (c: Chamado) => void
  aoRelatorio: () => void
}

export function Concluidos({ lista, periodo, hoje, agora, carregando, aoMudarPeriodo, aoAbrir, aoRelatorio }: ConcluidosProps) {
  const tamanho = useTamanho()
  const [rascunho, setRascunho] = useState(periodo)
  const [pagina, setPagina] = useState(1)
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const erro = validarPeriodo(rascunho, hoje)
  const ind = indicadores(lista)
  const pg = paginar(lista, pagina)
  const max = Math.max(1, ...ind.porCategoria.map((x) => x.contagem))

  useEffect(() => setRascunho(periodo), [periodo])
  useEffect(() => setPagina(1), [lista])

  function mudar(campo: keyof Periodo, valor: string) {
    const novo = { ...rascunho, [campo]: valor }
    setRascunho(novo)
    if (!validarPeriodo(novo, hoje)) aoMudarPeriodo(novo)
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={carregando}>
      <div className="flex flex-wrap items-end gap-3">
        <Campo rotulo="De" type="date" value={rascunho.de} max={hoje} onChange={(e) => mudar('de', e.target.value)} className="w-44" />
        <Campo rotulo="Até" type="date" value={rascunho.ate} max={hoje} onChange={(e) => mudar('ate', e.target.value)} className="w-44" />
        <Botao icone="impressora" onClick={aoRelatorio} disabled={!!erro || lista.length === 0} className="max-tablet:w-full tablet:ml-auto">
          Relatório
        </Botao>
      </div>
      {erro && <Aviso tom="erro" titulo={erro} />}

      <div className="grid grid-cols-1 gap-3 tablet:grid-cols-3">
        <Quadro rotulo="Concluídos no período" valor={ind.total} />
        <Quadro rotulo="Tempo médio até concluir" valor={duracao(ind.tempoMedioMin)} />
        <Quadro rotulo="Categoria mais frequente" valor={ind.categoriaTop?.categoria ?? '-'} nota={ind.categoriaTop ? `${ind.categoriaTop.contagem} ${ind.categoriaTop.contagem === 1 ? 'chamado' : 'chamados'}` : undefined} />
      </div>

      <section aria-label="Concluídos por categoria" className="rounded-cartao border border-linha bg-cartao px-5 py-4">
        <h2 className="mb-3 text-destaque">Por categoria</h2>
        {ind.porCategoria.length === 0 ? (
          <p className="text-celula text-apagado">Nenhum chamado concluído no período</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {ind.porCategoria.map((x) => (
              <li key={x.categoria} className="flex items-center gap-3 text-celula">
                <span className="w-20 shrink-0 text-secundario tablet:w-24">{x.categoria}</span>
                <span aria-hidden className="h-2.5 min-w-0 flex-1 rounded-full bg-campo">
                  <span className="block h-full rounded-full bg-host" style={{ width: `${Math.round((x.contagem / max) * 100)}%` }} />
                </span>
                <span className="w-8 shrink-0 text-right font-mono">{x.contagem}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Tabela
        rotulo="Chamados concluídos"
        colunas={[
          { id: 'quando', titulo: 'Concluído', celula: (c) => quando(c.concluido_em, agora), mono: true, largura: '120px' },
          { id: 'categoria', titulo: 'Categoria', celula: (c) => c.categoria, largura: '110px' },
          { id: 'titulo', titulo: 'Assunto', celula: (c) => c.titulo, principal: true, largura: 'minmax(0,2fr)' },
          { id: 'de', titulo: 'De para', celula: (c) => `${c.aberto_por} para ${c.para}`, largura: 'minmax(0,1fr)', ocultarNoTablet: true },
          { id: 'tempo', titulo: 'Tempo', celula: (c) => duracao(minutosAteConcluir(c)), mono: true, alinhar: 'direita', largura: '100px' },
        ]}
        linhas={pg.itens}
        chave={(c) => c.id}
        selecionada={selecionada}
        aoSelecionar={(chave, c) => {
          setSelecionada(chave)
          if (tamanho !== 'computador') aoAbrir(c)
        }}
        aoAbrir={aoAbrir}
        cartao={(c) => ({
          titulo: c.titulo,
          sub: `${c.aberto_por} para ${c.para} · ${quando(c.concluido_em, agora)}`,
          direita: c.categoria,
          direitaSub: duracao(minutosAteConcluir(c)),
        })}
        vazio={<p className="py-8 text-center text-celula text-apagado">{carregando ? 'Carregando' : 'Nenhum chamado concluído no período'}</p>}
      />

      {lista.length > POR_PAGINA && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-3">
          <span className="text-meta text-apagado" title={dataCompleta(agora)}>
            <span className="font-mono">{(pg.pagina - 1) * POR_PAGINA + 1}</span> a <span className="font-mono">{Math.min(pg.pagina * POR_PAGINA, lista.length)}</span> de <span className="font-mono">{lista.length}</span>
          </span>
          <div className="flex items-center gap-2">
            <Botao tamanho="compacto" icone="seta-esquerda" disabled={pg.pagina <= 1} onClick={() => setPagina(pg.pagina - 1)} aria-label="Página anterior" />
            <span className="min-w-14 text-center font-mono text-celula" aria-live="polite">
              {pg.pagina} de {pg.paginas}
            </span>
            <Botao tamanho="compacto" icone="seta-direita" disabled={pg.pagina >= pg.paginas} onClick={() => setPagina(pg.pagina + 1)} aria-label="Próxima página" />
          </div>
        </nav>
      )}
    </div>
  )
}
