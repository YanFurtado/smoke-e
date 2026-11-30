import type { SVGProps } from 'react'
import { ICONES, type NomeIcone } from './icones'

export type { NomeIcone }

export interface IconeProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'dangerouslySetInnerHTML'> {
  nome: NomeIcone
  /** Lado em px. Padrão 16 (direção visual). */
  tamanho?: number
  /** Texto para leitor de tela. Sem ele, o ícone é decorativo (aria-hidden). */
  rotulo?: string
}

/** Ícone de linha (Lucide), traço de 1,5 px no tamanho final, na cor do texto (currentColor). */
export function Icone({ nome, tamanho = 16, rotulo, ...resto }: IconeProps) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={(1.5 * 24) / tamanho}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(rotulo ? { role: 'img', 'aria-label': rotulo } : { 'aria-hidden': true })}
      {...resto}
      className={['shrink-0', resto.className].filter(Boolean).join(' ')}
      dangerouslySetInnerHTML={{ __html: ICONES[nome] }}
    />
  )
}
