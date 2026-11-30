// promover
// "Último item" à direita do cupom: foto (do HOST; sem foto, as três primeiras letras), nome, cadastro e
// quantidade × preço. No celular vira uma faixa curta acima do cupom.
import { cx, reais } from '@/ui'

export interface DadosUltimoItem {
  descricao: string
  cadastro: string
  quantidade: number
  unitario: number
  foto?: string | null
}

const iniciais = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase()

function Foto({ item, className, texto }: { item: DadosUltimoItem; className: string; texto: string }) {
  if (item.foto) return <img src={item.foto} alt="" className={cx('object-cover', className)} />
  return (
    <div aria-hidden className={cx('flex items-center justify-center bg-host-forte font-mono font-medium text-white', className, texto)}>
      {iniciais(item.descricao)}
    </div>
  )
}

export function UltimoItem({ item, className }: { item: DadosUltimoItem | null; className?: string }) {
  if (!item) {
    return (
      <section aria-label="Último item" className={cx('flex items-center rounded-cartao border border-linha bg-cartao p-5', className)}>
        <p className="text-corpo text-secundario">Venda sem itens</p>
      </section>
    )
  }
  const qtd = `${item.quantidade} × ${reais(item.unitario)}`
  const total = reais(item.quantidade * item.unitario)
  return (
    <section aria-label="Último item" className={cx('rounded-cartao border border-linha bg-cartao', className)}>
      {/* celular */}
      <div className="flex items-center gap-3 p-3 tablet:hidden">
        <Foto item={item} className="size-12 shrink-0 rounded-controle" texto="text-meta" />
        <div className="flex min-w-0 flex-col">
          <span className="text-meta text-apagado">Último item</span>
          <span className="truncate text-corpo">{item.descricao}</span>
          <span className="font-mono text-meta text-secundario">{qtd}</span>
        </div>
      </div>
      {/* tablet e computador */}
      <div className="hidden gap-6 p-5 tablet:flex">
        <Foto item={item} className="aspect-square h-[clamp(160px,calc(100dvh-560px),280px)] shrink-0 rounded-controle" texto="text-[64px]" />
        <div className="flex min-w-0 flex-1 flex-col pt-3">
          <span className="text-celula text-apagado">Último item</span>
          <p className="mt-1.5 text-[22px] leading-[30px]">{item.descricao}</p>
          <span className="mt-3 font-mono text-meta text-secundario">Cadastro {item.cadastro}</span>
          <div className="mt-auto flex items-baseline justify-between gap-3 pb-3 font-mono text-[16px]">
            <span className="text-secundario">{qtd}</span>
            <span>{total}</span>
          </div>
        </div>
      </div>
    </section>
  )
}
