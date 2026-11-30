import type { MouseEvent, ReactNode } from 'react'
import logo from './assets/logo-verde.png'
import { cx } from './cx'
import { Icone } from './Icone'

export type AppPdv = 'dav' | 'nfce' | 'host'

export const APPS_PDV: Record<AppPdv, { nome: string; sigla: string; ponto: string }> = {
  dav: { nome: 'Frente de caixa', sigla: 'DAV', ponto: 'bg-dav' },
  nfce: { nome: 'Cupom fiscal', sigla: 'NFC-e', ponto: 'bg-nfce' },
  host: { nome: 'Retaguarda', sigla: 'HOST', ponto: 'bg-host' },
}

const ORDEM: AppPdv[] = ['dav', 'nfce', 'host']

export interface BarraSuperiorProps {
  /** Aplicativo atual (aba marcada). */
  app: AppPdv
  usuario: string
  /** Linha de baixo do nome: "Terminal 01" ou "Retaguarda · Loja PNZ". */
  subtitulo?: string
  /** Endereço de cada aplicativo nas abas. */
  hrefApps?: Partial<Record<AppPdv, string>>
  /** Chamado ao clicar num aplicativo (dá para navegar pelo roteador e dar preventDefault). */
  aoTrocarApp?: (app: AppPdv, evento: MouseEvent) => void
  /** Mostra as abas de aplicativo (tablet e computador). Padrão: true. */
  mostrarApps?: boolean
  /** Só os aplicativos liberados para o usuário, na ordem DAV, NFC-e, HOST. Sem a prop, mostra os três. */
  apps?: AppPdv[]
  /** Celular: com isto aparece o botão ☰ à esquerda (os aplicativos vão para esse menu). */
  aoAbrirMenu?: () => void
  /** Troca o "Usuário: nome" da direita. */
  direita?: ReactNode
  className?: string
}

/**
 * Barra superior: logo, terminal, os três aplicativos (com o ponto na cor de cada um) e "Usuário: nome".
 * 56 de altura (52 no celular). No celular os aplicativos saem e vão para o menu ☰.
 */
export function BarraSuperior({
  app,
  usuario,
  subtitulo = 'Terminal 01',
  hrefApps,
  aoTrocarApp,
  mostrarApps = true,
  apps,
  aoAbrirMenu,
  direita,
  className,
}: BarraSuperiorProps) {
  const visiveis = apps ? ORDEM.filter((id) => apps.includes(id)) : ORDEM
  return (
    <header
      className={cx(
        'flex h-13 shrink-0 items-center gap-3 border-b border-linha bg-cartao px-4 tablet:h-14 tablet:px-5 computador:px-6',
        className,
      )}
    >
      {aoAbrirMenu && (
        <button
          type="button"
          onClick={aoAbrirMenu}
          aria-label="Abrir menu"
          className="-ml-2 inline-flex size-10 items-center justify-center rounded-controle text-secundario hover:bg-campo tablet:hidden"
        >
          <Icone nome="menu" />
        </button>
      )}
      <div className="flex min-w-0 items-center gap-[11px] tablet:w-[200px] tablet:shrink-0 computador:w-[220px]">
        <img src={logo} alt="" width={41} height={36} className="h-9 w-[41px] shrink-0 object-contain" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-corpo font-medium leading-5">Smoke House</span>
          <span className="truncate text-meta text-apagado">{subtitulo}</span>
        </div>
      </div>

      {mostrarApps && visiveis.length > 0 && (
        <nav aria-label="Aplicativos" className="hidden items-center gap-1 tablet:flex">
          {visiveis.map((id) => {
            const a = APPS_PDV[id]
            const atual = id === app
            const classe = cx(
              'inline-flex h-10 items-center gap-2 rounded-controle px-3 text-corpo transition-colors duration-150 ease-padrao computador:h-9',
              atual ? 'bg-campo font-medium text-tinta' : 'text-secundario hover:bg-campo/60 hover:text-tinta',
            )
            const miolo = (
              <>
                <span aria-hidden className={cx('size-2 rounded-full', a.ponto)} />
                {a.nome}
              </>
            )
            const href = hrefApps?.[id]
            return href ? (
              <a key={id} href={href} aria-current={atual ? 'page' : undefined} onClick={(e) => aoTrocarApp?.(id, e)} className={classe}>
                {miolo}
              </a>
            ) : (
              <button key={id} type="button" aria-current={atual ? 'page' : undefined} onClick={(e) => aoTrocarApp?.(id, e)} className={classe}>
                {miolo}
              </button>
            )
          })}
        </nav>
      )}

      <div className="ml-auto shrink-0 text-celula text-secundario">{direita ?? `Usuário: ${usuario}`}</div>
    </header>
  )
}
