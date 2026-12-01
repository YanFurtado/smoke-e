// D05 · Produto sem estoque na frente: janela sobre a venda com o aviso do banco ("Sem estoque na frente de loja.
// Há 14 no fundo de loja: peça a reposição" ou "Em falta na frente e no fundo"), as quantidades e o alerta de estoque
// baixo. A linha "Disponível na frente" é frente menos o que está reservado em vendas abertas (o que dá para vender agora).
// O produto não entrou na venda. Esc (ou Voltar à busca) devolve à busca com o texto selecionado.
import { useRef } from 'react'
import { FotoProduto, type ProdutoBusca } from '@/apps/caixa/venda/D03'
import { Aviso, Botao, Janela, cx, reais } from '@/ui'

export type ProdutoParaAviso = Pick<
  ProdutoBusca,
  'id' | 'descricao' | 'codigo_formatado' | 'preco_venda' | 'foto_path' | 'marca' | 'disponivel' | 'reservado' | 'fundo' | 'minimo_frente'
>

export interface ProdutoSemEstoqueProps {
  produto: ProdutoParaAviso
  /** Texto do banco (lancar_item): primeira frase é o aviso, o resto é o apoio. */
  mensagem: string
  aoVoltar: () => void
}

/** "Sem estoque na frente de loja. Há 14 no fundo de loja: peça a reposição" → título e apoio. */
export function dividirMensagem(mensagem: string): { titulo: string; apoio?: string } {
  const i = mensagem.search(/\.\s+\S/)
  if (i < 0) return { titulo: mensagem.replace(/\.$/, '') }
  return { titulo: mensagem.slice(0, i), apoio: mensagem.slice(i + 1).trim() }
}

export function ProdutoSemEstoque({ produto, mensagem, aoVoltar }: ProdutoSemEstoqueProps) {
  const voltar = useRef<HTMLButtonElement>(null)
  const { titulo, apoio } = dividirMensagem(mensagem)
  const frente = Math.max(Number(produto.disponivel), 0)
  const minimo = Number(produto.minimo_frente)
  const baixo = minimo > 0 && frente <= minimo

  return (
    <Janela
      aberta
      titulo="Produto sem estoque"
      aoFechar={aoVoltar}
      largura={520}
      focoInicial={voltar}
      rodape={
        <Botao ref={voltar} variante="principal" tecla="Esc" onClick={aoVoltar}>
          Voltar à busca
        </Botao>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <div className="size-14 shrink-0">
            <FotoProduto produto={produto} tamanho="grande" className="h-full! w-full! rounded-controle! [&_span]:text-[18px]!" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-destaque font-medium">{produto.descricao}</span>
            <span className="font-mono text-meta text-secundario">
              Cadastro {produto.codigo_formatado} · {reais(Number(produto.preco_venda))}
            </span>
          </div>
        </div>

        <Aviso tom="erro" titulo={titulo}>
          {apoio}
        </Aviso>

        <dl aria-label="Estoque do produto" className="flex flex-col gap-2 text-celula">
          <Linha rotulo="Disponível na frente" valor={frente} tom={frente === 0 ? 'text-erro' : undefined} />
          {Number(produto.reservado) > 0 && <Linha rotulo="Reservado em vendas abertas" valor={Number(produto.reservado)} />}
          <Linha rotulo="Fundo de loja" valor={Number(produto.fundo)} />
          <Linha rotulo="Mínimo na frente" valor={minimo} />
        </dl>

        {baixo && (
          <Aviso tom="aviso" titulo="Estoque baixo na frente de loja">
            Frente de loja {frente === 0 ? 'zerada' : `com ${frente}`}, mínimo {minimo}. O produto entrou em Para repor
          </Aviso>
        )}

        <p className="text-celula text-secundario">O produto não entrou na venda</p>
      </div>
    </Janela>
  )
}

function Linha({ rotulo, valor, tom }: { rotulo: string; valor: number; tom?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('font-mono', tom)}>{valor}</dd>
    </div>
  )
}
