// Folha no celular (390): a mesma página A4 (mesmo "1 de 3"), com as linhas em duas colunas
// legíveis (o que identifica à esquerda, o valor à direita), quebrando o texto dentro da largura.

import { descreverFiltros } from './filtros'
import { descreverCnpj, formatarDataHora } from './formatos'
import type { BlocoPagina, LinhaModelo, ModeloRelatorio, Pagina } from './tipos'

export interface FolhaCompactaProps {
  pagina: Pagina
  modelo: ModeloRelatorio
}

function Linha({ modelo, bloco }: { modelo: ModeloRelatorio; bloco: Extract<BlocoPagina, { tipo: 'linha' }> }) {
  const secao = modelo.secoes[bloco.secao]
  const l: LinhaModelo = bloco.linha
  if (l.tipo === 'grupo') return <p className="pt-2 text-celula font-medium text-tinta">{l.texto}</p>
  if (l.tipo === 'vazio') return <p className="py-1 text-celula text-apagado">{l.texto}</p>
  if (l.tipo === 'resumo') {
    return (
      <div className="flex items-start justify-between gap-3 py-0.5 text-celula">
        <span className="min-w-0 break-words text-secundario">{l.rotulo}</span>
        <span className="shrink-0 font-mono text-tinta">{l.valores.map((v) => v.texto).join(' / ')}</span>
      </div>
    )
  }
  const { esquerda, direita, separador } = secao.celular
  const valor = direita !== null ? l.celulas[direita]?.texto ?? '' : ''
  const rotulo =
    l.tipo === 'dados'
      ? esquerda
          .map((i) => l.celulas[i]?.texto)
          .filter(Boolean)
          .join(separador)
      : l.rotulo ?? ''
  const agregada = l.tipo !== 'dados'
  return (
    <div
      className={[
        'flex items-start justify-between gap-3 py-0.5 text-celula',
        agregada ? 'mt-1 border-t pt-1.5' : '',
        l.tipo === 'total' ? 'border-tinta' : 'border-linha-forte',
      ].join(' ')}
      data-papel={agregada ? 'total' : 'celula'}
    >
      <span className="min-w-0 break-words text-tinta [overflow-wrap:anywhere]">{rotulo}</span>
      {valor && <span className="shrink-0 font-mono text-tinta">{valor}</span>}
    </div>
  )
}

export function FolhaCompacta({ pagina, modelo }: FolhaCompactaProps) {
  const { empresa, usuario, emitidoEm } = modelo.contexto
  const def = modelo.definicao
  return (
    <article
      className="rl-folha-compacta w-full min-w-0 rounded-[2px] bg-cartao px-4 pb-4 pt-5 shadow-bobina"
      aria-label={`Página ${pagina.numero} de ${pagina.total}`}
      data-pagina={pagina.numero}
    >
      {pagina.numero === 1 ? (
        <header className="flex flex-col gap-0.5 border-b border-tinta pb-3">
          <p className="text-corpo font-medium text-tinta [overflow-wrap:anywhere]">{empresa.nomeFantasia}</p>
          <p className="text-tecla text-apagado">
            Loja {empresa.loja} · {empresa.cidade}-{empresa.uf} · {descreverCnpj(empresa.cnpj)}
          </p>
          <p className="mt-2 text-corpo font-medium text-tinta">{def.titulo}</p>
          <p className="text-tecla text-secundario">{descreverFiltros(modelo.filtros, def.filtros, true)}</p>
          <p className="text-tecla text-apagado">
            Emitido por {usuario} em {formatarDataHora(emitidoEm)}
          </p>
        </header>
      ) : (
        <header className="border-b border-linha-forte pb-2 text-tecla text-apagado">
          {def.titulo} · {descreverFiltros(modelo.filtros, def.filtros, true)}
        </header>
      )}
      <div className="flex flex-col pt-1">
        {pagina.blocos.map((b, i) => {
          if (b.tipo === 'colunas') return null
          if (b.tipo === 'titulo') {
            return (
              <h3 key={i} className={`text-meta font-medium ${b.continua ? 'text-secundario' : 'text-tinta'} ${i > 0 ? 'mt-5' : 'mt-3'} mb-1`}>
                {b.texto}
              </h3>
            )
          }
          return <Linha key={i} modelo={modelo} bloco={b} />
        })}
      </div>
      <p className="mt-4 text-right text-tecla text-apagado">
        Página {pagina.numero} de {pagina.total}
      </p>
    </article>
  )
}
