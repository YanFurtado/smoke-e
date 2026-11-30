import type { Locator, Page } from '@playwright/test'
import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'

/* Teclado a partir do conteúdo: o primeiro Tab cai em "Pular para o conteúdo" (o topo da moldura tem
   cerca de 17 paradas); Enter leva o foco ao <main> e daí se conta só o conteúdo da tela. */
async function tabAte(page: Page, alvo: Locator, maximo = 20) {
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused()
  await page.keyboard.press('Enter')
  for (let i = 0; i < maximo && !(await alvo.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(alvo).toBeFocused()
}

test.describe('E13 · Páginas institucionais', () => {
  // a moldura só mostra a tela com o 18+ confirmado (senão aparece a E01)
  test.beforeEach(async ({ page }) => {
    await prepararLoja(page, { sigla: 'pnz' })
  })

  test('E13 · trocas abre com prazos, regras e chamada para o WhatsApp da PNZ', async ({ page }) => {
    await page.goto('/loja/pnz/ajuda/trocas')
    await expect(page.getByRole('heading', { level: 1, name: /Trocas e devoluções/i })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Prazos' }).getByText('90 dias')).toBeVisible()
    const whats = page.getByRole('region', { name: 'Precisa trocar ou devolver?' }).getByRole('link', { name: 'Falar com a loja' })
    await expect(whats).toHaveAttribute('href', /^https:\/\/wa\.me\/5587988257595\?text=/)
  })

  test('E13 · celular sem rolagem lateral em todas as páginas', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    for (const p of ['entrega', 'trocas', 'pagamento', 'promocoes', 'privacidade', 'termos', 'sobre']) {
      await page.goto(`/loja/pnz/ajuda/${p}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(sobra, `rolagem lateral em ${p}`).toBeLessThanOrEqual(0)
    }
  })

  test('E13 · menu lateral no computador e no tablet; lista no fim no celular', async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/ajuda/trocas')
    const menu = page.getByRole('navigation', { name: 'Ajuda e institucional' })
    const lista = page.getByRole('navigation', { name: 'Outras páginas de ajuda' })
    if (testInfo.project.name === 'celular') {
      await expect(menu).toBeHidden()
      await expect(lista).toBeVisible()
    } else {
      await expect(menu).toBeVisible()
      await expect(lista).toBeHidden()
    }
  })

  test('E13 · teclado: Tab chega ao menu e Enter abre a página', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await page.goto('/loja/pnz/ajuda/trocas')
    const alvo = page.getByRole('navigation', { name: 'Ajuda e institucional' }).getByRole('link', { name: 'Formas de pagamento' })
    await tabAte(page, alvo)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/loja\/pnz\/ajuda\/pagamento$/)
    await expect(page.getByRole('heading', { level: 1, name: /Formas de pagamento/i })).toBeVisible()
  })

  test('E13 · toque: "Outras páginas de ajuda" leva à página tocada', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'lista só no celular')
    await page.goto('/loja/pnz/ajuda/trocas')
    await page.getByRole('navigation', { name: 'Outras páginas de ajuda' }).getByRole('link', { name: 'Regras de promoção' }).tap()
    await expect(page).toHaveURL(/\/loja\/pnz\/ajuda\/promocoes$/)
    await expect(page.getByRole('heading', { level: 1, name: /Regras de promoção/i })).toBeVisible()
  })

  test('E13 · toque: menu lateral do tablet troca a página', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'tablet', 'menu lateral com toque')
    await page.goto('/loja/pnz/ajuda/trocas')
    await page.getByRole('navigation', { name: 'Ajuda e institucional' }).getByRole('link', { name: 'Quem somos' }).tap()
    await expect(page.getByRole('list', { name: 'Nossas lojas' })).toBeVisible()
  })

  test('E13 · captura da página de trocas', { tag: '@captura' }, async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/ajuda/trocas')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await capturarTela(page, 'E13', testInfo)
  })
})
