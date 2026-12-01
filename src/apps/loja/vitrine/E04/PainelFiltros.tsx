/*
  Painel de filtros da listagem: disponível na loja, em promoção (3 por 2), marca e preço, cada opção com
  a contagem do que vai aparecer. Computador: coluna da esquerda. Celular e tablet: dentro da folha "Filtrar".
  Tamanho e tipo de papel (sedas) ficam de fora: o catálogo do banco ainda não tem esses atributos.
*/
import { Chave } from '@/ui/Chave'
import { Marcacao } from '@/ui/Marcacao'
import { Opcao } from '@/ui/Opcao'
import { TituloPincel } from '@/ui/loja'
import { contarFiltros, FILTRO_VAZIO, type Facetas, type Filtro } from './filtros'

function Contagem({ n }: { n: number }) {
  return <span className="ml-auto pl-3 text-xs tabular-nums text-loja-apagado">{n}</span>
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-t border-loja-linha pt-4">
      <legend className="float-left mb-2 w-full text-sm font-semibold">{titulo}</legend>
      <div className="clear-left grid">{children}</div>
    </fieldset>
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
}

export function PainelFiltros({ filtro, facetas, mudar, codigoLoja, promoLigada, semTitulo }: PainelFiltrosProps) {
  const ativos = contarFiltros(filtro)
  const alternarMarca = (nome: string) =>
    mudar({ ...filtro, marcas: filtro.marcas.includes(nome) ? filtro.marcas.filter((m) => m !== nome) : [...filtro.marcas, nome] })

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
            <span className="text-sm">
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
              <span className="text-sm">
                Em promoção <span className="text-loja-apagado">({facetas.promo})</span>
              </span>
            }
            className="w-full flex-row-reverse justify-between"
          />
        )}
      </div>
      {facetas.marcas.length > 0 && (
        <Grupo titulo="Marca">
          {facetas.marcas.map((m) => (
            <Marcacao
              key={m.nome}
              checked={filtro.marcas.includes(m.nome)}
              disabled={m.n === 0 && !filtro.marcas.includes(m.nome)}
              onChange={() => alternarMarca(m.nome)}
              className="w-full text-sm computador:min-h-[30px]! has-[:disabled]:text-loja-apagado [&>span:last-child]:flex [&>span:last-child]:flex-1"
              rotulo={
                <>
                  {m.nome}
                  <Contagem n={m.n} />
                </>
              }
            />
          ))}
        </Grupo>
      )}
      <Grupo titulo="Preço">
        {facetas.precos.map((f) => (
          <Opcao
            key={f.chave}
            name="preco"
            checked={filtro.preco === f.chave}
            disabled={f.n === 0 && filtro.preco !== f.chave}
            onChange={() => mudar({ ...filtro, preco: f.chave })}
            onClick={() => filtro.preco === f.chave && mudar({ ...filtro, preco: null })}
            className="w-full text-sm computador:min-h-[30px]! has-[:disabled]:text-loja-apagado [&>span:last-child]:flex [&>span:last-child]:flex-1"
            rotulo={
              <>
                {f.rotulo}
                <Contagem n={f.n} />
              </>
            }
          />
        ))}
      </Grupo>
    </div>
  )
}
