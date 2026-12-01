import { readFileSync } from 'node:fs'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { OPERADORES_EXEMPLO, respostaRpcDoExemplo } from '../_motor/definicoes/vendas-por-periodo.exemplo'

// A H24 fica fora da moldura e exige login: os testes abrem a tela de verdade pela vitrine (sessão falsa).
const VITRINE = '/src/apps/host/relatorios/H24/vitrine/index.html'
const naVitrine = (rota: string, extra = '') => `${VITRINE}?url=${encodeURIComponent(rota)}${extra}`
const URL_OK = '/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-24'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-24T14:40:00-03:00', { parado: true })
  // RPC relatorio('vendas_periodo') e usuários: simulados com os dados de exemplo (nada vai ao banco)
  await simularRpc(page, 'relatorio', (corpo) => {
    const c = corpo as { p_de: string; p_ate: string; p_operador_id?: string }
    return respostaRpcDoExemplo({ inicio: c.p_de, fim: c.p_ate, operadorId: c.p_operador_id ?? null })
  })
  await page.route('**/rest/v1/usuarios?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OPERADORES_EXEMPLO) }))
  // nome fantasia e CNPJ da loja (leitura de lojas): ainda sem CNPJ (P3)
  await page.route('**/rest/v1/lojas?**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ nome_fantasia: 'Smoke House Tabacaria', cnpj: null }]) }),
  )
})

async function abrir(page: import('@playwright/test').Page, rota = URL_OK) {
  await page.goto(naVitrine(rota))
  await expect(page.getByTestId('indicador-pagina')).toHaveText('1 de 3')
}

/** Confere, no navegador e com as fontes reais, que nenhum texto passa da sua caixa nem da folha. */
async function conferirFolhaAtual(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const erros: string[] = []
    const folha = document.querySelector('main .rl-folha, main .rl-folha-compacta') as HTMLElement
    if (!folha) return ['sem folha']
    const caixa = folha.getBoundingClientRect()
    const compacta = folha.classList.contains('rl-folha-compacta')
    // margens da folha A4: 40 pt dos lados (53,3 px a 100%); escala pelo zoom atual
    const escala = compacta ? 1 : caixa.width / ((595.28 * 4) / 3)
    const margem = compacta ? 0 : 40 * (4 / 3) * escala - 1
    for (const el of Array.from(folha.querySelectorAll<HTMLElement>(compacta ? 'p, span, h3' : '.rl-linha'))) {
      const r = el.getBoundingClientRect()
      if (!compacta && el.scrollWidth > el.clientWidth + 1) erros.push(`texto cortado: "${el.textContent}" (${el.scrollWidth} > ${el.clientWidth})`)
      if (r.left < caixa.left + margem - 0.5 || r.right > caixa.right - margem + 0.5) erros.push(`fora da folha: "${el.textContent}"`)
      if (r.bottom > caixa.bottom + 0.5) erros.push(`abaixo da folha: "${el.textContent}"`)
    }
    if (document.documentElement.scrollWidth > window.innerWidth) erros.push(`rolagem lateral: ${document.documentElement.scrollWidth}`)
    return erros
  })
}

test('RL-01 · nenhuma linha passa da folha A4, mesmo com nomes longos (as 3 folhas, fontes reais)', async ({ page }, testInfo) => {
  await abrir(page)
  // no celular a folha compacta mostra data, documento e total; o cliente sai na A4 (tablet e computador)
  if (testInfo.project.name !== 'celular') await expect(page.getByText('Associação dos Revendedores de Tabaco', { exact: false }).first()).toBeVisible()
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByTestId('indicador-pagina')).toHaveText(`${i} de 3`)
    expect(await conferirFolhaAtual(page)).toEqual([])
    if (i < 3) await page.getByRole('button', { name: 'Próxima página' }).click()
  }
})

test('RL-01 · teclado: setas trocam a folha, + e - mudam o zoom, Esc volta', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('indicador-pagina')).toHaveText('2 de 3')
  await page.keyboard.press('End')
  await expect(page.getByTestId('indicador-pagina')).toHaveText('3 de 3')
  await page.keyboard.press('+')
  await expect(page.getByTestId('indicador-zoom')).toHaveText('125%')
  expect(await conferirFolhaAtual(page)).toEqual([])
  await page.keyboard.press('-')
  await page.keyboard.press('-')
  await expect(page.getByTestId('indicador-zoom')).toHaveText('75%')
  expect(await conferirFolhaAtual(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByText('Relatórios (H23)')).toBeVisible()
})

test('RL-01 · toque: próxima folha e fechar', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  await abrir(page)
  await page.getByRole('button', { name: 'Próxima página' }).tap()
  await expect(page.getByTestId('indicador-pagina')).toHaveText('2 de 3')
  expect(await conferirFolhaAtual(page)).toEqual([])
  await page.getByRole('button', { name: 'Fechar' }).tap()
  await expect(page.getByText('Relatórios (H23)')).toBeVisible()
})

test('RL-01 · PDF e Excel baixam arquivos válidos', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'tablet', 'mesmo código do computador')
  await abrir(page)
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF' }).click()])
  expect(pdf.suggestedFilename()).toBe('vendas-por-periodo_2026-11-01_a_2026-11-24.pdf')
  const caminhoPdf = testInfo.outputPath(pdf.suggestedFilename())
  await pdf.saveAs(caminhoPdf)
  const bytesPdf = readFileSync(caminhoPdf, 'latin1')
  expect(bytesPdf.startsWith('%PDF-1.4')).toBe(true)
  expect(bytesPdf.match(/\/Type \/Page /g)).toHaveLength(3)

  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()])
  expect(xlsx.suggestedFilename()).toBe('vendas-por-periodo_2026-11-01_a_2026-11-24.xlsx')
  const caminhoXlsx = testInfo.outputPath(xlsx.suggestedFilename())
  await xlsx.saveAs(caminhoXlsx)
  const bytesXlsx = readFileSync(caminhoXlsx)
  expect(bytesXlsx.subarray(0, 2).toString('latin1')).toBe('PK')
})

test('RL-01 · Imprimir sai em 3 folhas A4, só o relatório', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'impressão é igual nos três tamanhos')
  await abrir(page)
  await page.evaluate(() => {
    ;(window as unknown as { __impressoes: number }).__impressoes = 0
    window.print = () => {
      ;(window as unknown as { __impressoes: number }).__impressoes++
    }
  })
  await page.getByRole('button', { name: 'Imprimir' }).click()
  expect(await page.evaluate(() => (window as unknown as { __impressoes: number }).__impressoes)).toBe(1)
  await expect(page.locator('.rl-impressao .rl-folha')).toHaveCount(3)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('#root')).toBeHidden()
  await expect(page.locator('.rl-impressao')).toBeVisible()
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(3)
  const caixas = [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])])
  expect(caixas).toHaveLength(3)
  for (const [l, a] of caixas) {
    expect(Math.abs(l - 595.28)).toBeLessThan(1.5) // A4 retrato em pontos
    expect(Math.abs(a - 841.89)).toBeLessThan(1.5)
  }
})

test('RL-01 · data futura é recusada (pela hora do servidor)', async ({ page }) => {
  await page.goto(naVitrine('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-25'))
  await expect(page.getByText('Período inválido')).toBeVisible()
  await expect(page.getByText('Data futura', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('RL-01 · sem login vai para Entrar; sem a permissão não abre', async ({ page }) => {
  await page.goto(naVitrine(URL_OK, '&anonimo=1'))
  await expect(page.getByText('Aqui abriria o H01 Entrar')).toBeVisible()
  await page.goto(naVitrine(URL_OK, '&permissoes=host.acessar'))
  await expect(page.getByText('Relatórios não liberados para o seu usuário')).toBeVisible()
})

test('RL-01 · captura da H24', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H24', testInfo)
})

test('RL-01 · captura do período inválido', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.goto(naVitrine('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-20&ate=2026-11-10'))
  await expect(page.getByText('Período inválido')).toBeVisible()
  await capturarTela(page, 'H24-periodo-invalido', testInfo)
})
