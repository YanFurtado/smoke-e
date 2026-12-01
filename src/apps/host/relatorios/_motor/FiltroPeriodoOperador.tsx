// Filtro de período (De, Até, atalhos) e operador: o mesmo em todos os relatórios (H23 e H24).
// As datas são digitadas como dd/mm/aaaa; os atalhos contam a partir da data do servidor.

import { useEffect, useState } from 'react'
import { Botao, Campo, CampoSelecao, cx } from '@/ui'
import { ATALHOS, atalhoAtivo, periodoDoAtalho, type Atalho, type ErrosFiltro } from './filtros'
import type { FiltrosAceitos, FiltrosRelatorio } from './tipos'

export interface OperadorFiltro {
  id: string
  nome: string
}

export interface FiltroPeriodoOperadorProps {
  valor: FiltrosRelatorio
  aoMudar: (f: FiltrosRelatorio) => void
  operadores: readonly OperadorFiltro[]
  /** Data do servidor 'AAAA-MM-DD'. */
  hoje: string
  aceitos?: FiltrosAceitos
  erros?: ErrosFiltro
  className?: string
  /** Quais atalhos mostrar (padrão: os quatro; [] esconde). */
  atalhos?: readonly Atalho[]
}

/** 'AAAA-MM-DD' -> "dd/mm/aaaa" (texto do campo). */
function paraTexto(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso.includes('/') ? iso : ''
}

/** Máscara dd/mm/aaaa enquanto digita. */
export function mascararData(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

/** Texto do campo -> valor do filtro: 'AAAA-MM-DD' quando completo (mesmo inexistente, a validação recusa), senão o texto. */
export function textoParaData(texto: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : texto
}

function CampoData({ rotulo, valor, aoMudar, erro }: { rotulo: string; valor: string; aoMudar: (v: string) => void; erro?: string }) {
  const [texto, setTexto] = useState(paraTexto(valor))
  useEffect(() => {
    if (textoParaData(texto) !== valor) setTexto(paraTexto(valor))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor])
  return (
    <Campo
      rotulo={rotulo}
      mono
      inputMode="numeric"
      autoComplete="off"
      placeholder="dd/mm/aaaa"
      maxLength={10}
      value={texto}
      erro={erro}
      onChange={(e) => {
        const t = mascararData(e.target.value)
        setTexto(t)
        aoMudar(textoParaData(t))
      }}
      className="min-w-0 tablet:w-40"
    />
  )
}

export function FiltroPeriodoOperador({
  valor,
  aoMudar,
  operadores,
  hoje,
  aceitos = { periodo: true, operador: true },
  erros = {},
  atalhos = ATALHOS.map((a) => a.id),
  className,
}: FiltroPeriodoOperadorProps) {
  const ativo = atalhoAtivo(valor, hoje)
  return (
    <div className={cx('flex flex-col gap-3 tablet:flex-row tablet:flex-wrap tablet:items-start', className)}>
      {aceitos.periodo && (
        <div className="grid grid-cols-2 gap-2 tablet:flex tablet:gap-3">
          <CampoData rotulo="De" valor={valor.inicio} erro={erros.inicio} aoMudar={(inicio) => aoMudar({ ...valor, inicio })} />
          <CampoData rotulo="Até" valor={valor.fim} erro={erros.fim} aoMudar={(fim) => aoMudar({ ...valor, fim })} />
        </div>
      )}
      {aceitos.operador && (
        <CampoSelecao
          rotulo="Operador"
          value={valor.operadorId ?? ''}
          erro={erros.operador}
          onChange={(e) => {
            const op = operadores.find((o) => o.id === e.target.value)
            aoMudar({ ...valor, operadorId: op?.id ?? null, operadorNome: op?.nome ?? null })
          }}
          className="tablet:w-56"
        >
          <option value="">Todos</option>
          {operadores.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </CampoSelecao>
      )}
      {aceitos.periodo && atalhos.length > 0 && (
        <div className="flex flex-wrap gap-2 tablet:pt-5" role="group" aria-label="Período">
          {ATALHOS.filter((a) => atalhos.includes(a.id)).map((a) => (
            <Botao
              key={a.id}
              variante={ativo === a.id ? 'escuro' : 'secundario'}
              aria-pressed={ativo === a.id}
              onClick={() => aoMudar({ ...valor, ...periodoDoAtalho(a.id, hoje) })}
            >
              {a.rotulo}
            </Botao>
          ))}
        </div>
      )}
    </div>
  )
}
