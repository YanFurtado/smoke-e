// promover
// Campo Usuário do H01: digita o login, ou escolhe entre quem já entrou neste aparelho (seta ▾).
// O anon não lê a lista de usuários do banco; por isso a lista vem do aparelho (ver aparelho.ts da sessão).
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { UsuarioLembrado } from '@/lib/sessao'
import { Icone } from '../../_moldura/icones'

export interface PropsCampoUsuario {
  id: string
  texto: string
  lembrados: UsuarioLembrado[]
  erro?: string | null
  desativado?: boolean
  autoFocus?: boolean
  aoMudar: (texto: string, escolhido: UsuarioLembrado | null) => void
  /** Depois de escolher alguém da lista (o H01 leva o foco para a senha). */
  aoEscolher?: () => void
}

function normalizar(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

export function CampoUsuario({ id, texto, lembrados, erro, desativado, autoFocus, aoMudar, aoEscolher }: PropsCampoUsuario) {
  const [aberto, setAberto] = useState(false)
  const [filtrar, setFiltrar] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const listaId = useId()
  const erroId = `${id}-erro`

  const opcoes = useMemo(() => {
    if (!filtrar || !texto.trim()) return lembrados
    const t = normalizar(texto)
    return lembrados.filter((u) => normalizar(u.nome).includes(t) || normalizar(u.login).includes(t))
  }, [lembrados, texto, filtrar])

  const mostrar = aberto && opcoes.length > 0
  const temLista = lembrados.length > 0

  const escolher = (u: UsuarioLembrado) => {
    aoMudar(u.nome, u)
    setAberto(false)
    setFiltrar(false)
    aoEscolher?.()
  }

  const abrir = (comFiltro: boolean) => {
    if (!temLista) return
    setFiltrar(comFiltro)
    const i = lembrados.findIndex((u) => u.nome === texto)
    setAtivo(i >= 0 ? i : 0)
    setAberto(true)
  }

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!mostrar) return abrir(false)
      setAtivo((i) => Math.min(opcoes.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (mostrar) setAtivo((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && mostrar && opcoes[ativo]) {
      e.preventDefault()
      escolher(opcoes[ativo])
    } else if (e.key === 'Escape' && mostrar) {
      e.preventDefault()
      e.stopPropagation()
      setAberto(false)
    }
  }

  return (
    <div className="relative">
      <div
        className={`flex h-10 items-center rounded-lg border bg-white transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:border-[#134a52] focus-within:shadow-[0_0_0_1px_#134a52] ${
          erro ? 'border-[#b4332f]' : 'border-[#1c1b18]/16'
        } ${desativado ? 'opacity-60' : ''}`}
      >
        <input
          ref={entrada}
          id={id}
          name="usuario"
          type="text"
          role="combobox"
          aria-expanded={mostrar}
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={mostrar ? `${listaId}-${ativo}` : undefined}
          aria-invalid={!!erro}
          aria-describedby={erro ? erroId : undefined}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          disabled={desativado}
          value={texto}
          onChange={(e) => {
            aoMudar(e.target.value, null)
            if (temLista) {
              setFiltrar(true)
              setAtivo(0)
              setAberto(true)
            }
          }}
          onKeyDown={tecla}
          onBlur={() => setTimeout(() => setAberto(false), 120)}
          className="h-full min-w-0 flex-1 rounded-lg bg-transparent px-3 text-[14px] leading-5 text-[#1c1b18] outline-none placeholder:text-[#77746c]"
          placeholder="Seu usuário"
        />
        {temLista && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Escolher usuário"
            disabled={desativado}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (mostrar) setAberto(false)
              else abrir(false)
              entrada.current?.focus()
            }}
            className="flex h-full w-10 shrink-0 items-center justify-center text-[#77746c]"
          >
            <Icone nome="seta-baixo" />
          </button>
        )}
      </div>
      <ul
        id={listaId}
        role="listbox"
        aria-label="Usuários deste aparelho"
        hidden={!mostrar}
        className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-60 overflow-y-auto rounded-xl border border-[#1c1b18]/10 bg-white p-1 shadow-[0_12px_32px_rgba(0,0,0,0.10)]"
      >
        {opcoes.map((u, i) => (
          <li
            key={u.login}
            id={`${listaId}-${i}`}
            role="option"
            aria-selected={i === ativo}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setAtivo(i)}
            onClick={() => escolher(u)}
            className={`flex h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 text-[14px] ${
              i === ativo ? 'border-[#1c1b18] bg-[#e6e4de]' : 'border-transparent'
            }`}
          >
            <span className="truncate">{u.nome}</span>
            <span className="shrink-0 font-['Menlo',ui-monospace,monospace] text-[12px] text-[#77746c]">{u.login}</span>
          </li>
        ))}
      </ul>
      {erro && (
        <p id={erroId} className="mt-1 text-[12px] leading-4 text-[#b4332f]">
          {erro}
        </p>
      )}
    </div>
  )
}
