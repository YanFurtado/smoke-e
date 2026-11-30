/**
 * Capturas de tela nas três larguras: tests/capturas/<código>/<390|1180|1440>.png
 *
 * Só grava em tests/capturas quando PDV_CAPTURAS=1 (é o que `npm run e2e:capturas` faz). Numa rodada
 * comum (`npm run e2e`) a captura vai para test-results/ e aparece no relatório, sem mexer no git.
 */
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Page, TestInfo } from '@playwright/test'

export const LARGURAS = [390, 1180, 1440] as const

export interface OpcoesCaptura {
  /** Página inteira, rolando (padrão true). Com false, só o que cabe na janela. */
  paginaInteira?: boolean
  /** Pasta base no lugar de tests/capturas (os testes do próprio utilitário usam test-results). */
  pasta?: string
}

/** Pasta raiz do projeto (onde está o playwright.config.ts). */
export function raizDoProjeto(testInfo: TestInfo): string {
  return testInfo.config.configFile ? path.dirname(testInfo.config.configFile) : process.cwd()
}

/**
 * Salva a captura da página na largura do projeto atual e anexa ao relatório.
 * Devolve o caminho do arquivo.
 */
export async function capturarTela(pagina: Page, codigo: string, testInfo: TestInfo, opcoes: OpcoesCaptura = {}) {
  if (!/^[A-Za-z0-9-]+$/.test(codigo)) throw new Error(`capturarTela: código de tela inválido "${codigo}"`)
  const largura = pagina.viewportSize()?.width
  if (!largura || !(LARGURAS as readonly number[]).includes(largura)) {
    throw new Error(`capturarTela: largura ${largura} fora de 390, 1180 e 1440 (rode pelos projetos celular, tablet e computador)`)
  }

  const noRepositorio = process.env.PDV_CAPTURAS === '1'
  const base = opcoes.pasta ?? (noRepositorio ? path.join(raizDoProjeto(testInfo), 'tests', 'capturas') : testInfo.outputPath('capturas'))
  const arquivo = path.join(base, codigo, `${largura}.png`)
  mkdirSync(path.dirname(arquivo), { recursive: true })

  await pagina.evaluate(() => document.fonts.ready)
  await pagina.screenshot({
    path: arquivo,
    fullPage: opcoes.paginaInteira ?? true,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  })
  await testInfo.attach(`${codigo}-${largura}.png`, { path: arquivo, contentType: 'image/png' })
  return arquivo
}
