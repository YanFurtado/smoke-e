import type { ReactNode } from 'react'
import { cx } from '../cx'

export interface TextoCorridoProps {
  children: ReactNode
  className?: string
}

/**
 * Texto corrido das páginas da loja (E13, E14). Dentro dele: h2, p, b, listas com "pg-lista",
 * "pg-nota", "pg-destaque" (e "pg-destaque pg-atencao"), tabela dentro de "pg-tabela".
 * Regras em texto.css. Equivale a <div className="pg-texto">.
 */
export function TextoCorrido({ children, className }: TextoCorridoProps) {
  return <div className={cx('pg-texto', className)}>{children}</div>
}
