// D07 · Formas de pagamento no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e telas de
// verdade, sessão falsa de Arthur na PNZ). O banco é o servidor em memória das telas de venda (servidor-falso.ts),
// com as regras de finalizar_venda. Nada vai ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendaCom, vendasDaPrevia, vitrine } from '../D04/ligar-servidor'

const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })
const janela = (page: Page) => page.getByRole('dialog', { name: 'Formas de pagamento' })
const campoValor = (page: Page) => janela(page).getByRole('textbox', { name: 'Valor' })
const linha = (page: Page, rotulo: string) => janela(page).locator('dt', { hasText: rotulo }).locator('xpath=following-sibling::dd[1]')

/** Aperta S/N e espera a janela Sim/Não sair. Máquina carregada pode perder a 1ª tecla logo depois de a janela abrir: tenta de novo. */
const responderComTecla = (page: Page, tecla: 's' | 'n', pergunta: ReturnType<Page['locator']>) =>
  expect(async () => {
    await page.keyboard.press(tecla)
    await expect(pergunta).toHaveCount(0, { timeout: 1500 })
  }).toPass({ timeout: 8000 })

const cupomCarregado = (page: Page) => expect(page.getByRole('region', { name: 'Cupom' }).getByRole('listitem').first()).toBeVisible()

/** D10: o DAV fechou e a pré-visualização do cupom ocupa a tela; Esc volta ao Caixa livre sem imprimir. */
const bobina = (page: Page) => page.getByRole('document', { name: 'Cupom DAV' })

/** Computador: F3. Celular e tablet: o botão de pagamento da tela (toque). */
async function abrirPagamento(page: Page, comToque: boolean) {
  // a tecla que chega antes de a venda carregar é ignorada (F3 só abre com item): com a máquina carregada, tenta de novo
  await expect(async () => {
    if (comToque) await page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true }).first().click()
    else await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await expect(janela(page).getByRole('option', { name: 'Dinheiro' })).toBeAttached()
}
async function lancar(page: Page, forma: string, valor: string) {
  await janela(page).getByRole('combobox', { name: 'Forma' }).selectOption({ label: forma })
  await campoValor(page).fill(valor)
  await janela(page).getByRole('button', { name: 'Ok', exact: true }).click()
}
/** Desconto pela janela F8 (no toque, tocando em "Desconto"). */
async function aplicarDesconto(page: Page, texto: string) {
  await janela(page).getByRole('button', { name: /^Desconto/ }).click()
  const ajuste = page.getByRole('dialog', { name: 'Desconto e acréscimo' })
  await ajuste.getByRole('textbox', { name: 'Desconto' }).fill(texto)
  await ajuste.getByRole('button', { name: /Aplicar/ }).click()
  await expect(ajuste).toHaveCount(0)
}

function vendaDe100(srv: ServidorFalso) {
  return vendaCom(srv, [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
}

test.describe('D07 · Formas de pagamento', () => {
  test('VE-05 · captura da D07', { tag: '@captura' }, async ({ page }, testInfo) => {
    const toque = !!testInfo.project.use.hasTouch
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await barra(page).getByRole('tab', { name: /Venda 1/ }).click()
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await abrirPagamento(page, toque)
    await expect(janela(page).getByText('Mariana Albuquerque')).toBeVisible()
    // como na prévia: desconto de R$ 5,00 (o limite), Pix 45,00 e Dinheiro 60,00, troco de R$ 10,00
    await aplicarDesconto(page, '5')
    await lancar(page, 'Pix', '45')
    await lancar(page, 'Dinheiro', '60,00')
    await expect(linha(page, 'Troco')).toHaveText('10,00')
    await campoValor(page).focus()
    await capturarTela(page, 'D07', testInfo)
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
  })

  test('VE-05 · só teclado: F3, Enter lança em Dinheiro, Enter finaliza e volta ao Caixa livre com o aviso', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    const v = vendaCom(srv, [
      ['p-6264', 2],
      ['p-7702', 1],
    ]) // R$ 35,00
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible()
    await expect(campoValor(page)).toBeFocused()
    await expect(campoValor(page)).toHaveValue('35,00')
    await page.keyboard.type('50') // o campo abre selecionado: 50 em dinheiro, troco de 15
    await page.keyboard.press('Enter')
    await expect(linha(page, 'Troco')).toHaveText('15,00')
    await page.keyboard.press('Enter')
    await expect(bobina(page)).toBeVisible() // D10: a pré-visualização do cupom; Esc volta ao Caixa livre sem imprimir
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(page.getByText('DAV 1 finalizado · troco R$ 15,00')).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada', numero: 1, troco: 15 })
    expect(srv.produtos.find((p) => p.id === 'p-6264')!.frente).toBe(38)
  })

  test('VE-05 · só teclado: ↑↓ trocam a forma; Esc com pagamentos pergunta "Sair do pagamento?" e N/S respondem', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaDe100(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page).getByRole('combobox', { name: 'Forma' })).toHaveValue('f-din')
    await page.keyboard.press('ArrowDown')
    await expect(janela(page).getByRole('combobox', { name: 'Forma' })).toHaveValue('f-pix')
    await page.keyboard.type('40')
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('button', { name: /^Remover Pix/ })).toBeVisible()
    await page.keyboard.press('Escape')
    const sair = page.getByRole('dialog', { name: 'Sair do pagamento' })
    await expect(sair).toContainText('Sair do pagamento?')
    await expect(sair.getByRole('button', { name: /^Sim/ })).toBeFocused()
    await responderComTecla(page, 'n', sair)
    await expect(janela(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sair.getByRole('button', { name: /^Sim/ })).toBeFocused()
    await responderComTecla(page, 's', sair)
    await expect(janela(page)).toHaveCount(0)
    expect(srv.vendas[0].situacao).toBe('aberta')
  })

  test('VE-05 · só teclado: desconto de 10% (F8) pede a senha do supervisor ao finalizar e fecha com o token', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    const v = vendaDe100(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible()
    await page.keyboard.press('F8')
    await expect(page.getByRole('dialog', { name: 'Desconto e acréscimo' })).toBeVisible()
    await page.keyboard.type('10%')
    await page.keyboard.press('Enter')
    await expect(linha(page, 'Restante')).toHaveText('90,00')
    await expect(campoValor(page)).toBeFocused() // a janela do F8 devolve o foco ao valor
    await page.keyboard.press('Enter') // lança os R$ 90,00 em Dinheiro
    await expect(linha(page, 'Pago')).toHaveText('90,00')
    await page.keyboard.press('Enter') // finaliza: o banco pede o supervisor
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha).toContainText('Desconto de 10% acima do limite sem senha')
    await expect(senha.getByRole('option', { name: /Carla/ })).toBeVisible()
    await expect(senha.getByLabel('Senha de Carla')).toBeFocused()
    await page.keyboard.type('9999')
    await page.keyboard.press('Enter')
    await expect(senha.getByText('Senha incorreta')).toBeVisible()
    await page.keyboard.type('1234')
    await page.keyboard.press('Enter')
    await expect(bobina(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada', desconto: 10 })
  })

  test('VE-05 · toque: pagamento misto, forma sem troco recusada, remover e finalizar, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'computador', 'roteiro de toque')
    const srv = criarServidorFalso()
    const v = vendaDe100(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await abrirPagamento(page, true)
    await lancar(page, 'Pix', '120') // recusado: não aceita troco
    await expect(janela(page).getByText('Pix não aceita troco: o valor não pode passar do restante')).toBeVisible()
    await lancar(page, 'Débito', '30')
    await lancar(page, 'Pix', '70')
    await expect(linha(page, 'Restante')).toHaveText('0,00')
    await janela(page).getByRole('button', { name: /^Remover Débito/ }).click()
    await expect(linha(page, 'Restante')).toHaveText('30,00')
    await lancar(page, 'Dinheiro', '30')
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    await janela(page).getByRole('button', { name: /Finalizar/ }).click()
    await expect(bobina(page)).toBeVisible()
    await page.getByRole('complementary', { name: 'Venda finalizada' }).getByRole('button', { name: /Caixa livre/ }).tap()
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada', numero: 1 })
  })
})
