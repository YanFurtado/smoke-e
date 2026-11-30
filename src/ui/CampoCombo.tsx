import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from './cx'
import { Icone } from './Icone'

export interface CampoComboProps<T> {
  /** id do input (o rótulo aponta para ele). Padrão: automático. */
  id?: string
  rotulo: string
  /** O que está escrito no campo (controlado). */
  texto: string
  /** Sugestões. Sem sugestões, é um campo comum. */
  opcoes: T[]
  /** Chave única de cada opção. */
  chaveDe: (opcao: T) => string
  /** Texto que vai para o campo ao escolher (e que aparece na lista). */
  rotuloDe: (opcao: T) => string
  /** Texto menor à direita na lista, em Menlo (ex.: o login). */
  detalheDe?: (opcao: T) => string | undefined
  /** Chamado a cada mudança: o texto e a opção escolhida (null quando a pessoa digitou). */
  aoMudar: (texto: string, escolhida: T | null) => void
  /** Depois de escolher na lista (ex.: levar o foco para a senha). */
  aoEscolher?: (opcao: T) => void
  erro?: string | null
  desativado?: boolean
  autoFocus?: boolean
  placeholder?: string
  name?: string
  autoComplete?: string
  /** Nome da lista para leitor de tela. Padrão: o rótulo. */
  rotuloLista?: string
  /** Nome do botão ▾. Padrão: "Escolher". */
  rotuloBotao?: string
  className?: string
}

function normalizar(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Campo com sugestões (combobox): digita, ou escolhe na lista pela seta ▾. Setas andam na lista, Enter
 * escolhe, Esc fecha a lista (sem fechar a janela de trás). Mesmo desenho do Campo. Promovido do H01
 * (campo Usuário) na junção DS-02.
 */
export function CampoCombo<T>({
  id,
  rotulo,
  texto,
  opcoes,
  chaveDe,
  rotuloDe,
  detalheDe,
  aoMudar,
  aoEscolher,
  erro,
  desativado,
  autoFocus,
  placeholder,
  name,
  autoComplete = 'off',
  rotuloLista,
  rotuloBotao = 'Escolher',
  className,
}: CampoComboProps<T>) {
  const automatico = useId()
  const idCampo = id ?? automatico
  const listaId = useId()
  const erroId = `${idCampo}-mensagem`
  const [aberto, setAberto] = useState(false)
  const [filtrar, setFiltrar] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)

  const visiveis = useMemo(() => {
    if (!filtrar || !texto.trim()) return opcoes
    const t = normalizar(texto)
    return opcoes.filter((o) => normalizar(rotuloDe(o)).includes(t) || normalizar(detalheDe?.(o) ?? chaveDe(o)).includes(t))
  }, [opcoes, texto, filtrar, rotuloDe, detalheDe, chaveDe])

  const mostrar = aberto && visiveis.length > 0
  const temLista = opcoes.length > 0

  const escolher = (o: T) => {
    aoMudar(rotuloDe(o), o)
    setAberto(false)
    setFiltrar(false)
    aoEscolher?.(o)
  }

  const abrir = () => {
    if (!temLista) return
    setFiltrar(false)
    const i = opcoes.findIndex((o) => rotuloDe(o) === texto)
    setAtivo(i >= 0 ? i : 0)
    setAberto(true)
  }

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!mostrar) return abrir()
      setAtivo((i) => Math.min(visiveis.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (mostrar) setAtivo((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && mostrar && visiveis[ativo]) {
      e.preventDefault()
      escolher(visiveis[ativo])
    } else if (e.key === 'Escape' && mostrar) {
      e.preventDefault()
      e.stopPropagation()
      setAberto(false)
    }
  }

  return (
    <div className={cx('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={idCampo} className="text-celula leading-4 text-secundario">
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
            id={idCampo}
            name={name}
            type="text"
            role="combobox"
            aria-expanded={mostrar}
            aria-controls={listaId}
            aria-autocomplete="list"
            aria-activedescendant={mostrar ? `${listaId}-${ativo}` : undefined}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? erroId : undefined}
            autoComplete={autoComplete}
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
            placeholder={placeholder}
            className="h-full w-full min-w-0 rounded-controle bg-transparent pl-3 pr-3 text-base text-tinta outline-none placeholder:text-apagado focus-visible:outline-none disabled:cursor-not-allowed tablet:text-corpo"
          />
          {temLista && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={rotuloBotao}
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
          aria-label={rotuloLista ?? rotulo}
          hidden={!mostrar}
          className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-60 overflow-y-auto rounded-cartao border border-linha bg-cartao p-1 shadow-janela"
        >
          {visiveis.map((o, i) => {
            const detalhe = detalheDe?.(o)
            return (
              <li
                key={chaveDe(o)}
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={i === ativo}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(o)}
                className={cx('flex h-10 cursor-pointer items-center justify-between gap-3 rounded-linha px-3 text-corpo', i === ativo && 'selecionado')}
              >
                <span className="truncate">{rotuloDe(o)}</span>
                {detalhe && <span className="shrink-0 font-mono text-meta text-apagado">{detalhe}</span>}
              </li>
            )
          })}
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
