// promover: ícones de linha no desenho do Lucide (ISC), 16 px, traço 1,5, sem dependência nova.
import type { SVGProps } from 'react'

type Props = SVGProps<SVGSVGElement> & { tamanho?: number }

function Icone({ tamanho = 16, children, ...resto }: Props) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // traço de 1,5 px no tamanho final, qualquer que seja o tamanho
      strokeWidth={(1.5 * 24) / tamanho}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...resto}
    >
      {children}
    </svg>
  )
}

export const IconeBusca = (p: Props) => (
  <Icone {...p}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </Icone>
)

export const IconeMenu = (p: Props) => (
  <Icone {...p}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </Icone>
)

export const IconeDica = (p: Props) => (
  <Icone {...p}>
    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
    <path d="M9 18h6M10 22h4" />
  </Icone>
)

export const IconeCadeado = (p: Props) => (
  <Icone {...p}>
    <rect width="18" height="11" x="3" y="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </Icone>
)

export const IconeFechar = (p: Props) => (
  <Icone {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Icone>
)
