/**
 * Dois (ou mais) terminais no mesmo teste: cada um é um contexto de navegador separado
 * (cookies, localStorage e sessão próprios), como duas máquinas no balcão.
 */
import type { Browser, BrowserContext, BrowserContextOptions, Page, TestInfo } from '@playwright/test'
import { protegerBanco } from './banco'

export interface Terminal {
  /** '01', '02'… (mesma numeração dos terminais da loja). */
  numero: string
  pagina: Page
  contexto: BrowserContext
}

export interface OpcoesTerminais {
  /** Opções extras do contexto (ex.: storageState com a sessão logada). Por cima das do projeto. */
  contexto?: BrowserContextOptions | ((numero: string) => BrowserContextOptions)
  /** Roda em cada terminal antes do teste usar (ex.: gravar no localStorage qual terminal é). */
  preparar?: (terminal: Terminal) => Promise<void>
  /** Liga a barreira de escrita no banco (ver ./banco.ts). */
  banco?: { barradas: string[]; rpcsDeLeitura: readonly string[] }
}

/** Opções do projeto atual (largura, toque, fuso, idioma, baseURL) para abrir outro contexto igual. */
export function opcoesDoProjeto(testInfo: TestInfo): BrowserContextOptions {
  const u = testInfo.project.use
  return {
    baseURL: u.baseURL,
    viewport: u.viewport,
    hasTouch: u.hasTouch,
    isMobile: u.isMobile,
    deviceScaleFactor: u.deviceScaleFactor,
    locale: u.locale,
    timezoneId: u.timezoneId,
    userAgent: u.userAgent,
  }
}

export async function abrirTerminais(browser: Browser, testInfo: TestInfo, quantos = 2, opcoes: OpcoesTerminais = {}) {
  const terminais: Terminal[] = []
  for (let i = 1; i <= quantos; i++) {
    const numero = String(i).padStart(2, '0')
    const extra = typeof opcoes.contexto === 'function' ? opcoes.contexto(numero) : opcoes.contexto
    const contexto = await browser.newContext({ ...opcoesDoProjeto(testInfo), ...extra })
    if (opcoes.banco) await protegerBanco(contexto, opcoes.banco.barradas, opcoes.banco.rpcsDeLeitura)
    const pagina = await contexto.newPage()
    const terminal = { numero, pagina, contexto }
    if (opcoes.preparar) await opcoes.preparar(terminal)
    terminais.push(terminal)
  }
  return terminais
}

/** Fecha os terminais; se o teste falhou, anexa a captura de cada um ao relatório antes. */
export async function fecharTerminais(terminais: Terminal[], testInfo: TestInfo) {
  const falhou = testInfo.status !== testInfo.expectedStatus
  for (const t of terminais) {
    if (falhou && !t.pagina.isClosed()) {
      const imagem = await t.pagina.screenshot({ fullPage: true }).catch(() => null)
      if (imagem) await testInfo.attach(`terminal-${t.numero}.png`, { body: imagem, contentType: 'image/png' })
    }
    await t.contexto.close()
  }
}
