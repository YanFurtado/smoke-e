import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from './preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  // ainda não há E03: o endereço cai na página "não encontrada", que já vem com a moldura
  await page.goto('/loja/pnz/vitrine')
  await expect(page.getByRole('banner')).toBeVisible()
})

test('moldura-loja · celular: barra de baixo e busca em linha própria, sem barra de categorias', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Todas categorias' })).toHaveCount(0)
  await expect(page.getByRole('searchbox', { name: 'Buscar produtos' })).toBeVisible()
})

test('moldura-loja · tablet e computador: barra de categorias, sem barra de baixo', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'tablet e computador')
  await expect(page.getByRole('button', { name: 'Todas categorias' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toHaveCount(0)
  const colaborador = page.getByRole('link', { name: /Sou colaborador/ })
  if (testInfo.project.name === 'computador') await expect(colaborador).toBeVisible()
  else await expect(colaborador).toHaveCount(0)
})

test('moldura-loja · celular: Buscar abre o topo em modo busca e Enter busca', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await page.getByRole('navigation', { name: 'Navegação da loja' }).getByRole('button', { name: 'Buscar' }).tap()
  const campo = page.getByRole('searchbox', { name: 'Buscar produtos' })
  await expect(campo).toBeFocused()
  await expect(page.getByRole('button', { name: 'Fechar a busca' })).toBeVisible()
  await campo.fill('seda')
  await campo.press('Enter')
  await expect(page).toHaveURL(/\/loja\/pnz\/busca\?q=seda$/)
})

test('moldura-loja · computador: busca do topo com Enter', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const campo = page.getByRole('searchbox', { name: 'Buscar produtos' })
  await campo.click()
  await page.keyboard.type('isqueiro')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/loja\/pnz\/busca\?q=isqueiro$/)
})

test('moldura-loja · pílula da loja leva para a troca de loja', async ({ page }, testInfo) => {
  const pilula = page.getByRole('link', { name: /Comprando em Petrolina/ })
  if (testInfo.project.use.hasTouch) await pilula.tap()
  else await pilula.click()
  await expect(page).toHaveURL(/\/loja\?trocar=1$/)
  await expect(page.getByRole('heading', { name: 'Escolha a sua loja' })).toBeVisible()
})

test('moldura-loja · sem rolagem lateral e WhatsApp da loja', async ({ page }) => {
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
  await expect(page.getByRole('link', { name: 'Falar no WhatsApp da loja PNZ' })).toBeInViewport()
})

test('moldura-loja · captura do topo', { tag: '@captura' }, async ({ page }, testInfo) => {
  await capturarTela(page, 'LOJA-moldura', testInfo, { paginaInteira: false })
})

test('moldura-loja · captura do rodapé', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await capturarTela(page, 'LOJA-moldura-rodape', testInfo, { paginaInteira: false })
})

test.describe('aviso de cookies', () => {
  test.beforeEach(async ({ page }) => {
    // o beforeEach de fora responde o aviso; aqui ele volta a valer só no primeiro carregamento
    await page.addInitScript(() => {
      if (sessionStorage.getItem('cookies-limpos')) return
      sessionStorage.setItem('cookies-limpos', '1')
      localStorage.removeItem('smokehouse.loja.cookies')
    })
    await page.goto('/loja/pnz/vitrine')
  })

  test('moldura-loja · aviso de cookies: "Aceitar todos" guarda e some', async ({ page }, testInfo) => {
    const aviso = page.getByRole('region', { name: 'Aviso de cookies' })
    await expect(aviso).toBeInViewport()
    const botao = aviso.getByRole('button', { name: 'Aceitar todos' })
    if (testInfo.project.use.hasTouch) await botao.tap()
    else await botao.click()
    await expect(aviso).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Aviso de cookies' })).toHaveCount(0)
  })

  test('moldura-loja · captura do aviso de cookies', { tag: '@captura' }, async ({ page }, testInfo) => {
    await expect(page.getByRole('region', { name: 'Aviso de cookies' })).toBeVisible()
    await capturarTela(page, 'LOJA-moldura-cookies', testInfo, { paginaInteira: false })
  })
})
