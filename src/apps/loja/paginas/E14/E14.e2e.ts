import type { Locator, Page } from '@playwright/test'
import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'

const cartoes = (page: Page) => page.getByRole('list', { name: 'Guias' }).getByRole('link')

/* Teclado a partir do conteúdo: o primeiro Tab cai em "Pular para o conteúdo" (o topo da moldura tem
   cerca de 17 paradas); Enter leva o foco ao <main> e daí se conta só o conteúdo da tela. */
async function tabAte(page: Page, alvo: Locator, maximo = 20) {
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused()
  await page.keyboard.press('Enter')
  for (let i = 0; i < maximo && !(await alvo.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(alvo).toBeFocused()
}

test.describe('E14 · Guias', () => {
  // a moldura só mostra a tela com o 18+ confirmado (senão aparece a E01)
  test.beforeEach(async ({ page }) => {
    await prepararLoja(page, { sigla: 'pnz' })
  })

  test('E14 · lista os três guias e a faixa "Ainda em dúvida?"', async ({ page }) => {
    await page.goto('/loja/pnz/guias')
    await expect(page.getByRole('heading', { level: 1, name: /Guias Smoke House/i })).toBeVisible()
    await expect(cartoes(page)).toHaveCount(3)
    const faixa = page.getByRole('region', { name: 'Ainda em dúvida?' })
    await expect(faixa.getByRole('link', { name: 'Falar com a loja' })).toHaveAttribute('href', /^https:\/\/wa\.me\/5587988257595\?text=/)
  })

  test('E14 · celular: primeiro guia em pé, os outros deitados; tablet e computador em três colunas', async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/guias')
    const [a, b, c] = await Promise.all([0, 1, 2].map((i) => cartoes(page).nth(i).boundingBox()))
    const imgB = await cartoes(page).nth(1).locator('img').boundingBox()
    const tituloB = await cartoes(page).nth(1).getByRole('heading').boundingBox()
    if (testInfo.project.name === 'celular') {
      expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1)
      expect(c!.y).toBeGreaterThan(b!.y + b!.height - 1)
      expect(imgB!.x + imgB!.width).toBeLessThanOrEqual(tituloB!.x) // imagem à esquerda do texto
    } else {
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(2)
      expect(Math.abs(b!.y - c!.y)).toBeLessThan(2)
      expect(imgB!.y + imgB!.height).toBeLessThanOrEqual(tituloB!.y) // imagem em cima do texto
    }
  })

  test('E14 · celular sem rolagem lateral na lista e nos guias', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    for (const url of ['/loja/pnz/guias', '/loja/pnz/guias/seda', '/loja/pnz/guias/tattoo', '/loja/pnz/guias/presente']) {
      await page.goto(url)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(sobra, `rolagem lateral em ${url}`).toBeLessThanOrEqual(0)
    }
  })

  test('E14 · toque no cartão abre o guia', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await page.goto('/loja/pnz/guias')
    await cartoes(page).nth(1).tap()
    await expect(page).toHaveURL(/\/loja\/pnz\/guias\/tattoo$/)
    await expect(page.getByRole('heading', { level: 1, name: /Começando na tatuagem/i })).toBeVisible()
  })

  test('E14 · teclado: Enter no cartão abre o guia e Esc volta para a lista', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await page.goto('/loja/pnz/guias')
    const alvo = cartoes(page).first()
    await tabAte(page, alvo)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: /Como escolher a sua seda/i })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/loja\/pnz\/guias$/)
    await expect(page.getByRole('heading', { level: 1, name: /Guias Smoke House/i })).toBeVisible()
  })

  test('E14 · captura da lista de guias', { tag: '@captura' }, async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/guias')
    await expect(cartoes(page)).toHaveCount(3)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete))
    await capturarTela(page, 'E14', testInfo)
  })
})
