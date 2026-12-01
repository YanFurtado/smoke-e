// Etiquetas de preço (botão Etiquetas do Início): escolhe os produtos e a quantidade e imprime numa folha A4
// de etiquetas adesivas 3 × 10 (66,7 × 25,4 mm, padrão Pimaco 6180/6280). Preço e descrição vêm do cadastro.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Aviso, Botao, Campo, Icone, Janela, reais } from '@/ui'
import { fonteH02, type ProdutoH02 } from './fonte'

export interface ItemEtiqueta {
  produto: ProdutoH02
  quantidade: number
}

export const POR_FOLHA = 30

export function etiquetasDaFolha(itens: ItemEtiqueta[]): ProdutoH02[] {
  return itens.flatMap((i) => Array.from({ length: Math.max(0, Math.min(99, i.quantidade)) }, () => i.produto))
}

export interface EtiquetasProps {
  lojaId: string
  aoFechar: () => void
  /** Produtos já na folha ao abrir (ex.: os para repor). */
  iniciais?: ProdutoH02[]
  /** Troca o window.print (testes). */
  imprimir?: () => void
}

export function Etiquetas({ lojaId, aoFechar, iniciais = [], imprimir = () => window.print() }: EtiquetasProps) {
  const busca = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState('')
  const [achados, setAchados] = useState<ProdutoH02[]>([])
  const [buscando, setBuscando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [itens, setItens] = useState<ItemEtiqueta[]>(() => iniciais.map((produto) => ({ produto, quantidade: 1 })))

  useEffect(() => {
    const t = texto.trim()
    if (t.length < 2) {
      setAchados([])
      return
    }
    let vivo = true
    const timer = setTimeout(() => {
      setBuscando(true)
      fonteH02()
        .buscarProdutos(lojaId, t)
        .then((r) => vivo && (setAchados(r), setErro(null)))
        .catch((e) => vivo && setErro(e instanceof Error ? e.message : 'Erro na busca'))
        .finally(() => vivo && setBuscando(false))
    }, 250)
    return () => {
      vivo = false
      clearTimeout(timer)
    }
  }, [texto, lojaId])

  function adicionar(p: ProdutoH02) {
    setItens((a) => (a.some((i) => i.produto.id === p.id) ? a.map((i) => (i.produto.id === p.id ? { ...i, quantidade: Math.min(99, i.quantidade + 1) } : i)) : [...a, { produto: p, quantidade: 1 }]))
    busca.current?.focus()
  }

  const total = etiquetasDaFolha(itens).length
  const folhas = Math.ceil(total / POR_FOLHA)

  return (
    <Janela
      aberta
      titulo="Etiquetas de preço"
      aoFechar={aoFechar}
      largura={640}
      focoInicial={busca}
      rodape={
        <>
          <Botao onClick={aoFechar}>Fechar</Botao>
          <Botao variante="principal" icone="impressora" disabled={total === 0} onClick={imprimir}>
            {total === 0 ? 'Imprimir' : `Imprimir ${total} ${total === 1 ? 'etiqueta' : 'etiquetas'}`}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo
          ref={busca}
          rotulo="Produto"
          icone="busca"
          placeholder="Nome, código ou código de barras"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && achados[0]) {
              e.preventDefault()
              adicionar(achados[0])
            }
          }}
          autoComplete="off"
          ajuda={texto.trim().length < 2 ? 'Digite ao menos 2 letras. Enter põe o primeiro na folha' : buscando ? 'Buscando' : undefined}
        />
        {erro && <Aviso tom="erro" titulo={erro} />}
        {achados.length > 0 && (
          <ul aria-label="Produtos encontrados" className="flex max-h-52 flex-col overflow-y-auto rounded-cartao border border-linha bg-cartao p-1">
            {achados.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => adicionar(p)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-linha px-3 py-1.5 text-left hover:bg-fundo"
                >
                  <span className="w-14 shrink-0 font-mono text-meta text-apagado">{p.codigo_formatado}</span>
                  <span className="min-w-0 flex-1 truncate text-celula">{p.descricao}</span>
                  <span className="font-mono text-celula">{reais(p.preco_venda)}</span>
                  <Icone nome="mais" className="text-apagado" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <span className="text-celula text-secundario">Na folha</span>
            <span className="text-meta text-apagado">
              <span className="font-mono">{total}</span> de <span className="font-mono">{POR_FOLHA}</span> por folha
              {folhas > 1 && (
                <>
                  {' · '}
                  <span className="font-mono">{folhas}</span> folhas
                </>
              )}
            </span>
          </div>
          {itens.length === 0 ? (
            <p className="rounded-cartao border border-dashed border-linha-forte px-4 py-6 text-center text-celula text-apagado">Nenhum produto na folha</p>
          ) : (
            <ul aria-label="Produtos na folha" className="flex flex-col rounded-cartao border border-linha bg-cartao px-3">
              {itens.map((i, n) => (
                <li key={i.produto.id} className={`flex min-h-12 items-center gap-3 py-1.5 ${n > 0 ? 'border-t border-linha' : ''}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-celula">{i.produto.descricao}</span>
                    <span className="font-mono text-meta text-apagado">{reais(i.produto.preco_venda)}</span>
                  </span>
                  <Campo
                    aria-label={`Quantidade de ${i.produto.descricao}`}
                    className="w-20"
                    mono
                    inputMode="numeric"
                    value={String(i.quantidade)}
                    onChange={(e) => {
                      const q = Math.max(0, Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 0))
                      setItens((a) => a.map((x) => (x.produto.id === i.produto.id ? { ...x, quantidade: q } : x)))
                    }}
                  />
                  <Botao variante="fantasma" tamanho="compacto" icone="lixo" aria-label={`Tirar ${i.produto.descricao}`} onClick={() => setItens((a) => a.filter((x) => x.produto.id !== i.produto.id))} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {createPortal(<FolhaImpressao produtos={etiquetasDaFolha(itens)} />, document.body)}
    </Janela>
  )
}

/** Só aparece na impressão (A4, 3 × 10). Na tela fica escondida. */
function FolhaImpressao({ produtos }: { produtos: ProdutoH02[] }) {
  return (
    <div id="h02-etiquetas-impressao" aria-hidden className="hidden">
      <style>{`
        @media print {
          @page { size: A4; margin: 12.7mm 4.7mm; }
          body > *:not(#h02-etiquetas-impressao) { display: none !important; }
          #h02-etiquetas-impressao { display: grid !important; grid-template-columns: repeat(3, 66.7mm); grid-auto-rows: 25.4mm; column-gap: 2.5mm; }
          #h02-etiquetas-impressao .etq { box-sizing: border-box; padding: 2mm 3mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; font-family: Inter, sans-serif; color: #000; break-inside: avoid; }
          #h02-etiquetas-impressao .etq .nome { font-size: 8pt; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
          #h02-etiquetas-impressao .etq .preco { font-size: 15pt; font-weight: 600; }
          #h02-etiquetas-impressao .etq .cod { font-family: Menlo, monospace; font-size: 6.5pt; }
        }
      `}</style>
      {produtos.map((p, i) => (
        <div key={`${p.id}-${i}`} className="etq">
          <span className="nome">{p.descricao}</span>
          <span className="preco">{reais(p.preco_venda)}</span>
          <span className="cod">
            {p.codigo_formatado}
            {p.codigo_barras ? ` · ${p.codigo_barras}` : ''}
          </span>
        </div>
      ))}
    </div>
  )
}
