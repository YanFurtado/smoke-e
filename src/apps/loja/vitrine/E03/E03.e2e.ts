import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '../../_moldura/preparar-e2e'

let chamadasCatalogo: unknown[] = []

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  chamadasCatalogo = (await prepararLoja(page, { sigla: 'pnz' })).catalogo
  await page.goto('/loja/pnz')
  await expect(page.getByRole('heading', { level: 1, name: /Do jeito que você imagina/i })).toBeVisible()
})

test('E03 · prateleiras com preço no Pix e no cartão, do catálogo da PNZ', async ({ page }) => {
  const mv = page.getByRole('region', { name: /Mais vendidos/i })
  const zomo = mv.getByRole('article').filter({ hasText: 'Seda Zomo King Size Brown' })
  await expect(zomo).toContainText('R$ 4,75')
  await expect(zomo).toContainText('ou R$ 5,00 no cartão')
  await expect(mv.getByRole('article')).toHaveCount(4)
  await expect(page.getByRole('region', { name: /Ofertas da semana/i }).getByText('3 por 2').first()).toBeVisible()
  expect(chamadasCatalogo[0]).toMatchObject({ p_loja: 'PNZ' })
})

test('E03 · teclado: Enter no "Adicionar ao carrinho" põe no carrinho do topo', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const botao = page.getByRole('button', { name: 'Adicionar Seda Zomo King Size Brown ao carrinho' }).first()
  await botao.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /Carrinho, 1 item/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Seda Zomo King Size Brown no carrinho' }).first()).toBeVisible()
})

test('E03 · toque: adicionar mostra o contador na barra de baixo (celular) ou no topo (tablet)', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  await page.getByRole('button', { name: 'Adicionar Seda Zomo King Size Brown ao carrinho' }).first().tap()
  await expect(page.getByRole('status')).toContainText('Seda Zomo King Size Brown no carrinho')
  if (testInfo.project.name === 'celular') {
    await expect(page.getByRole('navigation', { name: 'Navegação da loja' }).getByRole('button', { name: /Carrinho/ })).toContainText('1')
  } else {
    await expect(page.getByRole('button', { name: /Carrinho, 1 item/ })).toBeVisible()
  }
})

test('E03 · "Ver ofertas da semana" leva até a prateleira de ofertas', async ({ page }, testInfo) => {
  const botao = page.getByRole('button', { name: 'Ver ofertas da semana' })
  if (testInfo.project.use.hasTouch) await botao.tap()
  else await botao.click()
  await expect(page.getByRole('heading', { name: /Ofertas da semana/i })).toBeInViewport()
})

test('E03 · círculo de categoria abre a categoria', async ({ page }) => {
  await page.getByRole('region', { name: /Encontre o produto certo/i }).getByRole('link', { name: 'Isqueiros' }).click()
  await expect(page).toHaveURL(/\/loja\/pnz\/categoria\/isqueiros$/)
})

test('E03 · sem rolagem lateral', async ({ page }) => {
  await expect(page.getByRole('region', { name: /Mais vendidos/i }).getByRole('article').first()).toBeVisible()
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E03 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(page.getByRole('region', { name: /Ofertas da semana/i }).getByRole('article').first()).toBeVisible()
  await capturarTela(page, 'E03', testInfo)
})
