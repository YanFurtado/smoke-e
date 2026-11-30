import type { ReactNode } from 'react'
import { cx } from '../cx'
import { reais } from '../formato'
import { BotaoLoja } from './BotaoLoja'
import { CORES_MARCA, FotoMarca } from './FotoMarca'
import { Selo } from './Selo'

export interface CartaoProdutoProps {
  nome: string
  /** Preço no Pix (o de destaque). Quem chama calcula o desconto. */
  precoPix: number
  /** Preço no cartão. */
  precoCartao: number
  /** Parcelado no cartão: troca "ou R$ X no cartão" por "ou 3x de R$ Y sem juros". */
  parcelas?: { vezes: number; valor: number }
  /** Preço antigo riscado (oferta). */
  precoAntigo?: number
  /** Selo no canto da foto (<Selo>3 por 2</Selo>). */
  selo?: ReactNode
  /** Foto do produto. Sem ela, o bloco da marca. */
  imagem?: string
  /** Nome da marca para o bloco sem foto. Padrão: a marca conhecida (CORES_MARCA) que aparece no nome, ou a segunda palavra. */
  marca?: string
  coresMarca?: [string, string]
  esgotado?: boolean
  /** Já está no carrinho (botão verde "Adicionado"). */
  adicionado?: boolean
  /** Link da página do produto (foto e nome). */
  href?: string
  aoAdicionar?: () => void
  className?: string
}

/**
 * Cartão de produto da vitrine: foto, nome em até duas linhas, preço no Pix em destaque, preço no cartão
 * e o botão. Com menos de 200 px de largura o botão vira "Adicionar".
 */
export function CartaoProduto({
  nome,
  precoPix,
  precoCartao,
  parcelas,
  precoAntigo,
  selo,
  imagem,
  marca,
  coresMarca,
  esgotado,
  adicionado,
  href,
  aoAdicionar,
  className,
}: CartaoProdutoProps) {
  const foto = imagem ? (
    <img src={imagem} alt="" loading="lazy" className="size-full object-cover" />
  ) : (
    <FotoMarca marca={marca ?? marcaDoNome(nome)} cores={coresMarca} className="size-full" />
  )
  const cartao = parcelas
    ? `ou ${parcelas.vezes}x de ${reais(parcelas.valor)} sem juros`
    : `ou ${reais(precoCartao)} no cartão`

  return (
    <article
      className={cx(
        '@container flex min-w-0 flex-col rounded-cartao border border-black/[0.08] bg-loja-cartao p-2.5 transition-[border-color,transform] duration-200 ease-padrao hover:-translate-y-0.5 hover:border-black/15',
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden rounded-controle">
        {href ? (
          <a href={href} tabIndex={-1} aria-hidden className="block size-full">
            {foto}
          </a>
        ) : (
          foto
        )}
        {(selo || esgotado) && <div className="absolute left-2 top-2 flex gap-1">{esgotado ? <Selo tom="escuro">Esgotado</Selo> : selo}</div>}
      </div>

      <div className="flex flex-1 flex-col px-0.5 pt-2.5 @[200px]:px-1">
        <h3 className="line-clamp-2 min-h-9 text-[13px] font-medium leading-[18px]">
          {href ? (
            <a href={href} className="hover:underline">
              {nome}
            </a>
          ) : (
            nome
          )}
        </h3>
        {precoAntigo != null && <s className="mt-1.5 text-xs text-loja-apagado">{reais(precoAntigo)}</s>}
        <p className={cx('flex flex-wrap items-baseline gap-x-1', precoAntigo != null ? 'mt-0' : 'mt-2')}>
          <span className="text-[15px] font-bold leading-[22px] tabular-nums @[200px]:text-[17px]">{reais(precoPix)}</span>
          <span className="text-[11px] font-semibold text-loja-verde-escuro">no Pix</span>
        </p>
        <p className="text-[11px] leading-4 text-loja-apagado tabular-nums">{cartao}</p>
        <div className="min-h-3 flex-1" />
        <BotaoLoja
          variante={adicionado ? 'verde' : 'escuro'}
          larguraTotal
          disabled={esgotado}
          onClick={aoAdicionar}
          aria-label={esgotado ? `${nome} esgotado` : adicionado ? `${nome} no carrinho` : `Adicionar ${nome} ao carrinho`}
          className="h-9 @[200px]:h-10"
        >
          {esgotado ? (
            'Esgotado'
          ) : adicionado ? (
            'Adicionado'
          ) : (
            <>
              <span className="@[200px]:hidden">Adicionar</span>
              <span className="hidden @[200px]:inline">Adicionar ao carrinho</span>
            </>
          )}
        </BotaoLoja>
      </div>
    </article>
  )
}

function marcaDoNome(nome: string): string {
  const maiusculo = nome.toUpperCase()
  return Object.keys(CORES_MARCA).find((k) => maiusculo.includes(k)) ?? nome.split(' ')[1] ?? nome
}
