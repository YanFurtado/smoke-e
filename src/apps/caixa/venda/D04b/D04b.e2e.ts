// D04b · Alerta de estoque baixo no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e telas
// de verdade, sessão falsa de Arthur na PNZ). O servidor em memória devolve alerta_estoque como lancar_item. Nada vai
// ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, PRODUTOS_TESTE } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendasDaPrevia, vitrine } from '../D04/ligar-servidor'

const ROSA = { id: 'p-6265', codigo: 6265, descricao: 'Seda Zomo King Size Rosa', codigo_barras: '7898950236265', preco: 5, frente: 3, fundo: 8, minimo: 6 }

const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })
const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
const faixa = (page: Page) => page.getByRole('status').filter({ hasText: 'Estoque baixo' })

async function abrir(page: Page) {
  const srv = criarServidorFalso([...PRODUTOS_TESTE, ROSA])
  vendasDaPrevia(srv)
  await ligarServidor(page, srv)
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(vitrine('/caixa/venda'))
  await barra(page).getByRole('tab', { name: /Venda 1/ }).click()
  await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  return srv
}
/** Código de barras + Enter na barra: a busca (D03) abre com o texto e o Enter lança o produto exato. */
async function ler(page: Page, codigo: string) {
  await page.getByRole('textbox', { name: 'Buscar produto' }).first().focus()
  await page.keyboard.type(codigo)
  await page.keyboard.press('Enter')
}

test.describe('D04b · Alerta de estoque baixo (P14)', () => {
  test('VE-02 · captura da D04b', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await ler(page, '6265')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(6)
    await expect(faixa(page)).toBeVisible()
    await expect(faixa(page)).toContainText('Seda Zomo King Size Rosa ficou com 2 na frente · mínimo 6')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await capturarTela(page, 'D04b', testInfo)
  })

  test('VE-02 · só teclado: a faixa não interrompe, o foco segue na barra e ela some na próxima leitura', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await ler(page, '6265')
    await expect(faixa(page)).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Buscar produto' }).first()).toBeFocused()
    await ler(page, '7702') // sem alerta
    await expect(cupom(page).getByRole('listitem')).toHaveCount(7)
    await expect(faixa(page)).toHaveCount(0)
  })
})
