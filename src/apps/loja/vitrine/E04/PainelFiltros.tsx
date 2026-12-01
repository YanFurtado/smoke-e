/*
  Painel de filtros da listagem (E04 e E05): disponível na loja, em promoção (3 por 2), marca, preço e, quando o
  catálogo traz, tamanho e tipo de papel (sedas), cada opção com a contagem do que vai aparecer.
  Computador: coluna da esquerda, com caixas e botões de marcar. Celular e tablet: dentro da folha "Filtrar",
  com chips (variante "chips", como nas prévias da E05).
*/
import { Chave } from '@/ui/Chave'
import { Marcacao } from '@/ui/Marcacao'
import { Opcao } from '@/ui/Opcao'
import { ChipFiltro, TituloPincel } from '@/ui/loja'
import { contarFiltros, FILTRO_VAZIO, type Facetas, type Filtro } from './filtros'

function Contagem({ n }: { n: number }) {
  return <span className="ml-auto pl-3 text-xs tabular-nums text-loja-apagado">{n}</span>
}

function Grupo({ titulo, children, chips }: { titulo: string; children: React.ReactNode; chips?: boolean }) {
  return (
    <fieldset className="border-t border-loja-linha pt-4">
      <legend className={`float-left mb-2 w-full font-semibold ${chips ? 'text-base' : 'text-sm'}`}>{titulo}</legend>
      <div className={chips ? 'clear-left flex flex-wrap gap-2' : 'clear-left grid'}>{children}</div>
    </fieldset>
  )
}

/** Marcar e desmarcar uma opção de lista (marca, tamanho, tipo de papel): caixas no computador, chips na folha. */
function GrupoMultiplo({
  titulo,
  itens,
  marcados,
  aoAlternar,
  variante,
}: {
  titulo: string
  itens: Array<{ nome: string; n: number }>
  marcados: string[]
  aoAlternar: (nome: string) => void
  variante: 'lista' | 'chips'
}) {
  if (itens.length === 0) return null
  return (
    <Grupo titulo={titulo} chips={variante === 'chips'}>
      {itens.map((m) =>
        variante === 'chips' ? (
          <ChipFiltro key={m.nome} rotulo={m.nome} contagem={m.n} ativo={marcados.includes(m.nome)} desativado={m.n === 0 && !marcados.includes(m.nome)} aoAlternar={() => aoAlternar(m.nome)} />
        ) : (
          <Marcacao
            key={m.nome}
            checked={marcados.includes(m.nome)}
            disabled={m.n === 0 && !marcados.includes(m.nome)}
            onChange={() => aoAlternar(m.nome)}
            className="w-full text-sm computador:min-h-[30px]! computador:text-[13px] has-[:disabled]:text-loja-apagado [&>span:last-child]:flex [&>span:last-child]:flex-1"
            rotulo={
              <>
                {m.nome}
                <Contagem n={m.n} />
              </>
            }
          />
        ),
      )}
    </Grupo>
  )
}

export interface PainelFiltrosProps {
  filtro: Filtro
  facetas: Facetas
  mudar: (f: Filtro) => void
  codigoLoja: string
  /** Mostra "Em promoção" (3 por 2 ligado na loja). */
  promoLigada: boolean
  /** Sem o título (dentro da folha, que já tem o dela). */
  semTitulo?: boolean
  /** lista = caixas e botões de marcar (coluna do computador); chips = chips com contagem (folha do celular e do tablet). */
  variante?: 'lista' | 'chips'
}

export function PainelFiltros({ filtro, facetas, mudar, codigoLoja, promoLigada, semTitulo, variante = 'lista' }: PainelFiltrosProps) {
  const ativos = contarFiltros(filtro)
  const alternar = (lista: string[], nome: string) => (lista.includes(nome) ? lista.filter((m) => m !== nome) : [...lista, nome])

  return (
    <div className="grid gap-4" aria-label="Filtros" role="group">
      {!semTitulo && (
        <div className="flex items-center justify-between">
          <TituloPincel como="h2" tamanho="folha">
            Filtros
          </TituloPincel>
          {ativos > 0 && (
            <button type="button" onClick={() => mudar({ ...FILTRO_VAZIO, ordem: filtro.ordem })} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline">
              Limpar tudo
            </button>
          )}
        </div>
      )}
      <div className="grid">
        <Chave
          ligada={filtro.disponivel}
          aoMudar={(v) => mudar({ ...filtro, disponivel: v })}
          rotulo={
            <span className="text-sm computador:text-[13px]">
              Disponível na loja {codigoLoja} <span className="text-loja-apagado">({facetas.disponivel})</span>
            </span>
          }
          className="w-full flex-row-reverse justify-between"
        />
        {promoLigada && (
          <Chave
            ligada={filtro.promo}
            aoMudar={(v) => mudar({ ...filtro, promo: v })}
            desativada={!filtro.promo && facetas.promo === 0}
            rotulo={
              <span className="text-sm computador:text-[13px]">
                Em promoção <span className="text-loja-apagado">({facetas.promo})</span>
              </span>
            }
            className="w-full flex-row-reverse justify-between"
          />
        )}
      </div>
      <GrupoMultiplo titulo="Marca" itens={facetas.marcas} marcados={filtro.marcas} aoAlternar={(n) => mudar({ ...filtro, marcas: alternar(filtro.marcas, n) })} variante={variante} />
      <Grupo titulo="Preço" chips={variante === 'chips'}>
        {facetas.precos.map((f) =>
          variante === 'chips' ? (
            <ChipFiltro
              key={f.chave}
              rotulo={f.rotulo}
              contagem={f.n}
              ativo={filtro.preco === f.chave}
              desativado={f.n === 0 && filtro.preco !== f.chave}
              aoAlternar={() => mudar({ ...filtro, preco: filtro.preco === f.chave ? null : f.chave })}
            />
          ) : (
            <Opcao
              key={f.chave}
              name="preco"
              checked={filtro.preco === f.chave}
              disabled={f.n === 0 && filtro.preco !== f.chave}
              onChange={() => mudar({ ...filtro, preco: f.chave })}
              onClick={() => filtro.preco === f.chave && mudar({ ...filtro, preco: null })}
              className="w-full text-sm computador:min-h-[30px]! computador:text-[13px] has-[:disabled]:text-loja-apagado [&>span:last-child]:flex [&>span:last-child]:flex-1"
              rotulo={
                <>
                  {f.rotulo}
                  <Contagem n={f.n} />
                </>
              }
            />
          ),
        )}
      </Grupo>
      <GrupoMultiplo titulo="Tamanho" itens={facetas.tamanhos} marcados={filtro.tamanhos} aoAlternar={(n) => mudar({ ...filtro, tamanhos: alternar(filtro.tamanhos, n) })} variante={variante} />
      <GrupoMultiplo titulo="Tipo de papel" itens={facetas.papeis} marcados={filtro.papeis} aoAlternar={(n) => mudar({ ...filtro, papeis: alternar(filtro.papeis, n) })} variante={variante} />
    </div>
  )
}
