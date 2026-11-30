// Navegação do caixa: os três aplicativos no topo e as abas da frente de caixa.
import { useLocation } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'

export type ModoCaixa = 'dav' | 'nfce'

export interface Aplicativo {
  id: 'dav' | 'nfce' | 'host'
  nome: string
  /** Variável de cor do aplicativo (moldura.css). */
  cor: string
  caminho: string
}

/** Os três aplicativos (no celular vão para o menu ☰: o D11 usa esta lista). */
export const APLICATIVOS: Aplicativo[] = [
  { id: 'dav', nome: 'Frente de caixa', cor: 'var(--cor-dav)', caminho: '/caixa' },
  { id: 'nfce', nome: 'Cupom fiscal', cor: 'var(--cor-nfce)', caminho: '/caixa/nfce' },
  { id: 'host', nome: 'Retaguarda', cor: 'var(--cor-host)', caminho: '/host' },
]

// Cada tela registra o próprio caminho no seu rota.tsx; a moldura acha pelo código da tela.
// Se a tela ainda não existe, usa o caminho combinado abaixo.
const rotas = import.meta.glob<{ default: RotaTela }>('../**/rota.tsx', { eager: true })

const CAMINHO_COMBINADO: Record<string, string> = {
  D02: '', // Caixa livre (Venda do DAV)
  D16: 'davs', // DAVs emitidos (pdv-caixa)
  D22: 'fechamento', // Fechamento de caixa (pdv-caixa)
  N01: 'nfce', // Venda no cupom fiscal (pdv-fiscal + pdv-venda)
  N04: 'nfce/notas', // Notas emitidas (pdv-fiscal)
}

/** Caminho absoluto de uma tela do caixa pelo código ("/caixa/fechamento"). */
export function caminhoDaTela(codigo: string): string {
  const rota = Object.values(rotas)
    .map((m) => m.default)
    .find((r) => r && r.app === 'caixa' && r.codigo === codigo)
  const relativo = rota ? rota.caminho : (CAMINHO_COMBINADO[codigo] ?? '')
  return relativo ? `/caixa/${relativo}` : '/caixa'
}

export interface Aba {
  rotulo: string
  caminho: string
}

/** Abas logo abaixo do topo: DAV tem Fechamento (o caixa só fecha pelo DAV); NFC-e tem Notas emitidas. */
export function abasDoCaixa(modo: ModoCaixa): Aba[] {
  return modo === 'dav'
    ? [
        { rotulo: 'Venda', caminho: caminhoDaTela('D02') },
        { rotulo: 'DAVs emitidos', caminho: caminhoDaTela('D16') },
        { rotulo: 'Fechamento de caixa', caminho: caminhoDaTela('D22') },
      ]
    : [
        { rotulo: 'Venda', caminho: caminhoDaTela('N01') },
        { rotulo: 'Notas emitidas', caminho: caminhoDaTela('N04') },
      ]
}

const contem = (caminho: string, base: string) => caminho === base || caminho.startsWith(base.endsWith('/') ? base : `${base}/`)

/** A aba ativa é a de caminho mais longo que contém o endereço atual. */
export function abaAtiva(abas: Aba[], caminho: string): Aba | undefined {
  const limpo = caminho.length > 1 ? caminho.replace(/\/+$/, '') : caminho
  return abas.filter((a) => contem(limpo, a.caminho)).sort((a, b) => b.caminho.length - a.caminho.length)[0]
}

export function modoDoCaminho(caminho: string): ModoCaixa {
  return /^\/caixa\/nfce(\/|$)/.test(caminho) ? 'nfce' : 'dav'
}

/** DAV ou NFC-e, pelo endereço. As telas de venda usam para saber onde lançar e que cor usar. */
export function useModoCaixa(): ModoCaixa {
  return modoDoCaminho(useLocation().pathname)
}
