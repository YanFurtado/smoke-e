// promover
// Foto do produto (busca, detalhes e "Último item" do D04). Sem foto ou com erro ao carregar: quadrado
// escuro com três letras da marca em Menlo (como no FigCraft).
import { useState } from 'react'
import { cx } from '@/ui'
import { siglaDoProduto, urlDaFoto, type ProdutoBusca } from './busca'

export interface FotoProdutoProps {
  produto: Pick<ProdutoBusca, 'foto_path' | 'marca' | 'descricao'>
  /** 'miniatura' (40, na lista) ou 'grande' (detalhes). */
  tamanho?: 'miniatura' | 'grande'
  className?: string
}

export function FotoProduto({ produto, tamanho = 'miniatura', className }: FotoProdutoProps) {
  const url = urlDaFoto(produto.foto_path)
  const [falhou, setFalhou] = useState<string | null>(null)
  const grande = tamanho === 'grande'
  const base = cx(
    'shrink-0 overflow-hidden',
    grande ? 'h-45 w-full rounded-cartao' : 'size-10 rounded-controle',
    className,
  )
  if (url && falhou !== url) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFalhou(url)}
        className={cx(base, 'border border-linha bg-campo object-contain')}
      />
    )
  }
  return (
    <div aria-hidden className={cx(base, 'grid place-items-center bg-tinta font-mono font-bold text-white')}>
      <span className={grande ? 'text-[44px] leading-none' : 'text-[10px] leading-none'}>{siglaDoProduto(produto)}</span>
    </div>
  )
}
