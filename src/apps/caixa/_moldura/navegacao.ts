// Navegação do caixa: os três aplicativos no topo e as abas da frente de caixa.
import { useLocation } from 'react-router-dom'
import type { AppPdv } from '@/ui'
import type { RotaTela } from '@/app/tipos'

export type ModoCaixa = 'dav' | 'nfce'

/** Endereço de cada aplicativo (no celular os aplicativos vão para o menu ☰: o D11 usa esta lista). */
export const APLICATIVOS: Record<AppPdv, string> = {
  dav: '/caixa',
  nfce: '/caixa/nfce',
  host: '/host',
}

// Cada tela registra o próprio caminho no seu rota.tsx; a moldura acha pelo código da tela.
// Se a tela ainda não existe, usa o caminho combinado abaixo.
const rotas = import.meta.glob<{ default: RotaTela }>('../**/rota.tsx', { eager: true })

const CAMINHO_COMBINADO: Record<string, string> = {
  D01: 'abrir', // Abrir caixa (pdv-caixa)
  D02: '', // Caixa livre (Venda do DAV)
  D04: 'venda', // Venda em andamento (pdv-venda)
  D16: 'davs', // DAVs emitidos (pdv-caixa)
  D22: 'fechamento', // Fechamento de caixa (pdv-caixa)
  D23: 'fechado', // Caixa fechado (pdv-caixa)
  N01: 'nfce', // Venda no cupom fiscal (pdv-fiscal + pdv-venda)
  N04: 'nfce/notas', // Notas emitidas (pdv-fiscal)
}

function rotaDaTela(codigo: string): RotaTela | undefined {
  return Object.values(rotas)
    .map((m) => m.default)
    .find((r) => r && r.app === 'caixa' && r.codigo === codigo)
}

/** true quando a tela já registrou a rota (rota.tsx juntado). Tela sem rota nem caminho combinado cai no índice. */
export function telaExiste(codigo: string): boolean {
  return !!rotaDaTela(codigo)
}

/** Caminho absoluto de uma tela do caixa pelo código ("/caixa/fechamento"). */
export function caminhoDaTela(codigo: string): string {
  const rota = rotaDaTela(codigo)
  const relativo = rota ? rota.caminho : (CAMINHO_COMBINADO[codigo] ?? '')
  return relativo ? `/caixa/${relativo}` : '/caixa'
}

export interface AbaDoCaixa {
  id: string
  rotulo: string
  caminho: string
}

/** Abas logo abaixo do topo: DAV tem Fechamento (o caixa só fecha pelo DAV); NFC-e tem Notas emitidas. */
export function abasDoCaixa(modo: ModoCaixa): AbaDoCaixa[] {
  return modo === 'dav'
    ? [
        { id: 'venda', rotulo: 'Venda', caminho: caminhoDaTela('D02') },
        { id: 'davs', rotulo: 'DAVs emitidos', caminho: caminhoDaTela('D16') },
        { id: 'fechamento', rotulo: 'Fechamento de caixa', caminho: caminhoDaTela('D22') },
      ]
    : [
        { id: 'venda', rotulo: 'Venda', caminho: caminhoDaTela('N01') },
        { id: 'notas', rotulo: 'Notas emitidas', caminho: caminhoDaTela('N04') },
      ]
}

const contem = (caminho: string, base: string) => caminho === base || caminho.startsWith(`${base}/`)

/** A aba ativa é a de caminho mais longo que contém o endereço atual. */
export function abaAtiva(abas: AbaDoCaixa[], caminho: string): AbaDoCaixa | undefined {
  const limpo = caminho.length > 1 ? caminho.replace(/\/+$/, '') : caminho
  return abas.filter((a) => contem(limpo, a.caminho)).sort((a, b) => b.caminho.length - a.caminho.length)[0]
}

const semBarra = (c: string) => (c.length > 1 ? c.replace(/\/+$/, '') : c)

/** Telas da aba Venda: Caixa livre e Venda em andamento (DAV) ou a venda no cupom fiscal (NFC-e). */
export function ehCaminhoDaVenda(caminho: string): boolean {
  const c = semBarra(caminho)
  return [caminhoDaTela('D02'), caminhoDaTela('D04'), caminhoDaTela('N01')].includes(c)
}

export function modoDoCaminho(caminho: string): ModoCaixa {
  return /^\/caixa\/nfce(\/|$)/.test(caminho) ? 'nfce' : 'dav'
}

/** DAV ou NFC-e, pelo endereço. As telas de venda usam para saber onde lançar. */
export function useModoCaixa(): ModoCaixa {
  return modoDoCaminho(useLocation().pathname)
}
