// promover
// Campo Usuário do H01: digita o login, ou escolhe entre quem já entrou neste aparelho (seta ▾).
// O anon não lê a lista de usuários do banco; por isso a lista vem do aparelho (ver aparelho.ts da sessão).
// Mesmo desenho do Campo de src/ui (rótulo 13, caixa 40, foco na cor do aplicativo).
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cx, Icone } from '@/ui'
import type { UsuarioLembrado } from '@/lib/sessao'

export interface PropsCampoUsuario {
  id: string
  rotulo: string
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

export function CampoUsuario({ id, rotulo, texto, lembrados, erro, desativado, autoFocus, aoMudar, aoEscolher }: PropsCampoUsuario) {
  const [aberto, setAberto] = useState(false)
  const [filtrar, setFiltrar] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const listaId = useId()
  const erroId = `${id}-mensagem`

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

  const abrir = () => {
    if (!temLista) return
    setFiltrar(false)
    const i = lembrados.findIndex((u) => u.nome === texto)
    setAtivo(i >= 0 ? i : 0)
    setAberto(true)
  }

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!mostrar) return abrir()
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
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-celula leading-4 text-secundario">
        {rotulo}
      </label>
      <div className="relative">
        <div
          className={cx(
            'relative flex h-10 items-center rounded-controle border bg-cartao transition-colors duration-150 ease-padrao',
            'focus-within:border-app focus-within:ring-1 focus-within:ring-app',
            erro ? 'border-erro' : 'border-linha-forte',
            desativado && 'opacity-60',
          )}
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
            aria-invalid={erro ? true : undefined}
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
            placeholder="Seu usuário"
            className="h-full w-full min-w-0 rounded-controle bg-transparent pl-3 pr-3 text-base text-tinta outline-none placeholder:text-apagado focus-visible:outline-none disabled:cursor-not-allowed tablet:text-corpo"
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
                else abrir()
                entrada.current?.focus()
              }}
              className="flex h-full w-10 shrink-0 items-center justify-center text-apagado"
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
          className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-60 overflow-y-auto rounded-cartao border border-linha bg-cartao p-1 shadow-janela"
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
              className={cx('flex h-10 cursor-pointer items-center justify-between gap-3 rounded-linha px-3 text-corpo', i === ativo && 'selecionado')}
            >
              <span className="truncate">{u.nome}</span>
              <span className="shrink-0 font-mono text-meta text-apagado">{u.login}</span>
            </li>
          ))}
        </ul>
      </div>
      {erro && (
        <p id={erroId} className="text-meta text-erro">
          {erro}
        </p>
      )}
    </div>
  )
}
