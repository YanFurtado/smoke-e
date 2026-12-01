// Período dos DAVs emitidos: botão "24/11/2026 a 24/11/2026" que abre a janela com De e Até.
// Começa hoje (data do servidor). As datas vão ao banco como 'AAAA-MM-DD'.
import { useState } from 'react'
import { Botao, Campo, Icone, Janela } from '@/ui'

export interface ValorPeriodo {
  de: string
  ate: string
}

/** 'AAAA-MM-DD' → '24/11/2026'. */
export function dataBr(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export function BotaoPeriodo({ valor, hoje, aoMudar, className }: { valor: ValorPeriodo | null; hoje: string | null; aoMudar: (v: ValorPeriodo) => void; className?: string }) {
  const [aberto, setAberto] = useState(false)
  const atual = valor ?? (hoje ? { de: hoje, ate: hoje } : null)
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={atual ? `Período ${dataBr(atual.de)} a ${dataBr(atual.ate)}` : 'Período: hoje'}
        className={
          'inline-flex h-12 shrink-0 items-center gap-2.5 rounded-controle border border-linha-forte bg-cartao px-4 font-mono text-corpo text-tinta transition-colors duration-150 ease-padrao hover:bg-campo ' +
          (className ?? '')
        }
      >
        <Icone nome="calendario" className="text-secundario" />
        {atual ? `${dataBr(atual.de)} a ${dataBr(atual.ate)}` : 'Hoje'}
      </button>
      {aberto && <JanelaPeriodo inicial={atual} hoje={hoje} aoFechar={() => setAberto(false)} aoAplicar={(v) => (aoMudar(v), setAberto(false))} />}
    </>
  )
}

function JanelaPeriodo({ inicial, hoje, aoFechar, aoAplicar }: { inicial: ValorPeriodo | null; hoje: string | null; aoFechar: () => void; aoAplicar: (v: ValorPeriodo) => void }) {
  const [de, setDe] = useState(inicial?.de ?? hoje ?? '')
  const [ate, setAte] = useState(inicial?.ate ?? hoje ?? '')
  const invalido = !de || !ate ? 'Escolha as duas datas' : de > ate ? 'A data inicial passa da final' : undefined
  return (
    <Janela
      aberta
      titulo="Período"
      aoFechar={aoFechar}
      largura={420}
      rodape={
        <>
          {hoje && (
            <Botao onClick={() => aoAplicar({ de: hoje, ate: hoje })}>
              Hoje
            </Botao>
          )}
          <Botao type="submit" form="periodo-d16" variante="principal" tecla="Enter" disabled={!!invalido}>
            Aplicar
          </Botao>
        </>
      }
    >
      <form
        id="periodo-d16"
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!invalido) aoAplicar({ de, ate })
        }}
      >
        <Campo rotulo="De" type="date" value={de} max={hoje ?? undefined} onChange={(e) => setDe(e.target.value)} />
        <Campo rotulo="Até" type="date" value={ate} max={hoje ?? undefined} onChange={(e) => setAte(e.target.value)} erro={de && ate ? invalido : undefined} />
      </form>
    </Janela>
  )
}
