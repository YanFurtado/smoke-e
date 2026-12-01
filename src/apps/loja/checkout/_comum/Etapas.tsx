/* Peças comuns das etapas do checkout (E09 a E11): trilha de etapas, etapa feita (com Alterar) e etapa fechada. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icone } from '@/ui'

const ETAPAS = ['Seus dados', 'Entrega', 'Pagamento'] as const

/** Trilha "1 Seus dados — 2 Entrega — 3 Pagamento": feitas com ✓ em preto, a atual em verde. */
export function Etapas({ atual }: { atual: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Etapas do pedido" className="mt-3 flex items-center gap-1.5 whitespace-nowrap text-xs tablet:gap-3 tablet:text-sm">
      {ETAPAS.map((e, i) => {
        const n = i + 1
        const on = n === atual
        const feita = n < atual
        return (
          <li key={e} className="flex items-center gap-1.5 tablet:gap-3" aria-current={on ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-3 bg-loja-linha-forte tablet:w-8" />}
            <span
              className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${
                feita ? 'bg-loja-preto text-white' : on ? 'bg-loja-verde-botao text-white' : 'bg-loja-campo text-loja-secundario'
              }`}
            >
              {feita ? <Icone nome="ok" tamanho={14} rotulo="feita" /> : n}
            </span>
            <span className={on ? 'font-semibold text-loja-texto' : 'text-loja-secundario'}>{e}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Etapa já preenchida: título, resumo em uma linha e "Alterar". */
export function EtapaFeita({ titulo, alterar, rotuloAlterar, children }: { titulo: string; alterar: string; rotuloAlterar: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="rounded-cartao border border-loja-linha bg-loja-cartao px-4 py-4 tablet:px-6 tablet:py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold tablet:text-lg">{titulo}</h2>
        <Link to={alterar} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline" aria-label={rotuloAlterar}>
          Alterar
        </Link>
      </div>
      <p className="mt-1.5 text-sm text-loja-secundario">{children}</p>
    </section>
  )
}

/** Etapa que ainda não pode ser aberta (cadeado). */
export function EtapaFechada({ titulo }: { titulo: string }) {
  return (
    <section aria-label={titulo} aria-disabled="true" className="flex min-h-14 items-center justify-between rounded-cartao border border-loja-linha bg-loja-campo px-4 py-4 tablet:min-h-[70px] tablet:px-6">
      <h2 className="text-base font-semibold text-loja-apagado tablet:text-lg">{titulo}</h2>
      <Icone nome="cadeado" tamanho={18} rotulo="Preencha a etapa anterior" className="text-loja-apagado" />
    </section>
  )
}

/** "Voltar para a loja / Finalizar pedido" */
export function MigalhasCheckout({ inicio }: { inicio: string }) {
  return (
    <nav aria-label="Você está em" className="text-[13px] text-loja-apagado">
      <Link to={inicio} className="text-loja-secundario underline underline-offset-2 hover:text-loja-texto">
        Voltar para a loja
      </Link>
      <span aria-hidden className="mx-2">
        /
      </span>
      <span aria-current="page">Finalizar pedido</span>
    </nav>
  )
}
