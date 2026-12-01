/*
  Filtros ligados da listagem (E05): um chip para cada escolha, com o X para tirar, e "Limpar filtros" quando
  há mais de uma. Fica acima da grade de produtos, nos três tamanhos.
*/
import { Icone } from '@/ui/Icone'
import type { ChipAtivo } from './filtros'

export function ChipsAtivos({ chips, aoRemover, aoLimparTudo }: { chips: ChipAtivo[]; aoRemover: (c: ChipAtivo) => void; aoLimparTudo: () => void }) {
  if (chips.length === 0) return null
  return (
    <div role="group" aria-label="Filtros ativos" className="mb-4 flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <button
          key={c.chave}
          type="button"
          onClick={() => aoRemover(c)}
          aria-label={`Remover filtro ${c.rotulo}`}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-loja-linha-forte bg-loja-cartao pl-4 pr-3 text-[13px] text-loja-texto transition-colors hover:border-loja-texto"
        >
          {c.rotulo}
          <Icone nome="fechar" tamanho={14} />
        </button>
      ))}
      {chips.length > 1 && (
        <button
          type="button"
          onClick={aoLimparTudo}
          className="ml-1 border-b-2 border-loja-amarelo pb-0.5 text-[13px] font-semibold text-loja-verde-escuro transition-colors hover:text-loja-verde-botao"
        >
          Limpar filtros
        </button>
      )}
    </div>
  )
}
