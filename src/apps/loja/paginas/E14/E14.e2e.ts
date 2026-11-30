import type { Page } from '@playwright/test'
import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'

/*
  Enquanto o onda0/design não chega ao branch, as fontes da loja (Poppins e o pincel SH Brush) não têm
  @font-face no app. Só para a captura, injeta as duas se ainda faltarem, para a imagem sair como no site.
*/
async function fontesDaLoja(page: Page) {
  // document.fonts.check() devolve true para fonte que nem foi declarada; por isso procura pelo nome
  const temPincel = await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'SH Brush'))
  if (temPincel) return
  await page.addStyleTag({ url: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap' }).catch(() => {})
  await page.addStyleTag({
    content: '@font-face{font-family:"SH Brush";src:url("/smokehouse-ecommerce/assets/web/brush.woff2") format("woff2")}',
  })
  await page.evaluate(async () => {
    await Promise.all([document.fonts.load('40px "SH Brush"'), document.fonts.load('600 16px Poppins')])
  })
}

const cartoes = (page: Page) => page.getByRole('list', { name: 'Guias' }).getByRole('link')

test.describe('E14 · Guias', () => {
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
    for (let i = 0; i < 10 && !(await alvo.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(alvo).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: /Como escolher a sua seda/i })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/loja\/pnz\/guias$/)
    await expect(page.getByRole('heading', { level: 1, name: /Guias Smoke House/i })).toBeVisible()
  })

  test('E14 · captura da lista de guias', { tag: '@captura' }, async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/guias')
    await expect(cartoes(page)).toHaveCount(3)
    await fontesDaLoja(page)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete))
    await capturarTela(page, 'E14', testInfo)
  })
})
