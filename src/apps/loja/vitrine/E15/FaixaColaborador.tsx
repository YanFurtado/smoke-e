// promover
/*
  Faixa "Você está comprando pelo link de <colaborador>", logo abaixo do topo da loja, em todas as telas
  da loja enquanto a atribuição valer. A moldura da loja (eco-vitrine) põe:
    <FaixaColaborador sigla={siglaDaLoja} />
  Sem atribuição para a loja, não desenha nada.
  Texto sem gênero ("de Carla", "para quem te atendeu"): o cadastro não diz se é ele ou ela.
*/
import { Icone } from '@/ui'
import { useColaboradorDoLink } from './atribuicao'

const LOJAS: Record<string, string> = {
  pnz: 'Smoke House PNZ · Petrolina · PE',
  lem: 'Smoke House LEM · Luís Eduardo Magalhães · BA',
}

export function FaixaColaborador({ sigla }: { sigla: string | undefined }) {
  const a = useColaboradorDoLink(sigla)
  if (!a) return null
  const loja = LOJAS[a.sigla]
  return (
    <section
      aria-label={`Atendimento: ${a.nome}`}
      data-faixa="colaborador"
      className="border-b border-loja-linha bg-[#e2efe7] font-loja text-loja-texto"
    >
      <div className="mx-auto flex min-h-[72px] max-w-[1264px] items-center gap-3 px-4 py-3 tablet:min-h-16 tablet:px-8">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-white bg-loja-verde text-[15px] font-bold text-white"
        >
          {a.nome.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          {/* celular: quem atende em cima; tablet e computador: a frase inteira em cima e a loja embaixo */}
          <p className="text-sm font-semibold leading-5">
            <span className="tablet:hidden">Atendimento: {a.nome}</span>
            <span className="hidden tablet:inline">Você está comprando pelo link de {a.nome}</span>
          </p>
          <p className="mt-0.5 text-xs leading-[17px] text-loja-secundario">
            <span className="tablet:hidden">Você está comprando pelo link de {a.nome}. A venda fica registrada para quem te atendeu</span>
            <span className="hidden tablet:inline">
              A venda fica registrada para quem te atendeu{loja ? ` · ${loja}` : ''}
            </span>
          </p>
        </div>
        <span className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full border border-loja-verde/40 bg-loja-cartao px-3 text-xs font-semibold tablet:inline-flex">
          <Icone nome="pessoa" className="text-loja-verde-escuro" />
          Atendimento: {a.nome}
        </span>
      </div>
    </section>
  )
}
