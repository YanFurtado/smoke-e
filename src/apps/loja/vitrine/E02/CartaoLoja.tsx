import { situacaoHorario } from '../../_moldura/horario'
import { Icone } from '@/ui/Icone'
import type { LojaPublica } from '../../_moldura/contexto'

/** Cinco estrelas; a última apagada quando a nota não é cheia (como no FigCraft). */
function Estrelas({ nota }: { nota: number }) {
  const cheias = nota >= 4.95 ? 5 : 4
  return (
    <span aria-hidden className="tracking-[1px]">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < cheias ? '' : 'opacity-35'}>
          ★
        </span>
      ))}
    </span>
  )
}

export function CartaoLoja({ loja, destaque, aoEscolher, agora }: { loja: LojaPublica; destaque: boolean; aoEscolher: () => void; agora?: Date }) {
  const horario = situacaoHorario(loja.horario, agora)
  return (
    <button
      type="button"
      onClick={aoEscolher}
      aria-label={`Comprar na ${loja.codigo}, ${loja.nome}`}
      aria-describedby={`e02-${loja.sigla}-detalhes`}
      className={`group grid w-full overflow-hidden rounded-[16px] border bg-loja-preto-2 text-center text-white transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-1 hover:border-loja-verde hover:shadow-[0_18px_40px_rgb(0_0_0/0.5)] focus-visible:border-loja-verde ${
        destaque ? 'border-loja-verde' : 'border-white/12'
      }`}
    >
      <span className="grid justify-items-center gap-1.5 px-5 pb-4 pt-5 tablet:pt-6">
        <span className="font-pincel text-[44px] leading-none text-loja-verde tablet:text-[52px]">{loja.codigo}</span>
        <span className="mt-1 text-[17px] font-semibold">{loja.nome}</span>
        <span id={`e02-${loja.sigla}-detalhes`} className="grid justify-items-center gap-1.5">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-loja-amarelo">
            <Estrelas nota={loja.notaValor} />
            <span>
              {loja.nota} · {loja.avaliacoes} avaliações
              <span className="sr-only"> no Google</span>
            </span>
          </span>
          <span className="mt-1 text-[13px] text-white/70">{loja.descricao}</span>
          <span className="flex items-center gap-1.5 text-xs text-white/55">
            <Icone nome="pin" tamanho={14} />
            {loja.enderecoCurto}
          </span>
        </span>
      </span>
      <span className="flex items-center justify-between border-t border-white/10 px-5 py-3.5">
        <span className={`text-xs ${horario.aberta ? 'text-white/70' : 'text-[#ff9c8a]'}`}>{horario.texto}</span>
        <span className={`flex items-center gap-1.5 text-sm font-semibold ${destaque ? 'text-loja-amarelo' : 'text-white group-hover:text-loja-amarelo'}`}>
          Comprar na {loja.codigo}
          <Icone nome="seta-direita" tamanho={16} />
        </span>
      </span>
    </button>
  )
}
