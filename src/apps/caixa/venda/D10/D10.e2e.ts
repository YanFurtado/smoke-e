// D10 · Pré-visualização do cupom DAV no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e telas de verdade,
// sessão falsa de Arthur na PNZ). Finaliza o DAV pela D07 e confere a prévia, Enter (imprime) e Esc (volta sem imprimir). O banco é o
// servidor em memória das telas de venda (servidor-falso.ts). A impressão do navegador é contada (window.print) e nada vai à VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendaCom, vitrine } from '../D04/ligar-servidor'

const janela = (page: Page) => page.getByRole('dialog', { name: 'Formas de pagamento' })
const campoValor = (page: Page) => janela(page).getByRole('textbox', { name: 'Valor' })
const bobina = (page: Page) => page.getByRole('document', { name: 'Cupom DAV' })
const lateral = (page: Page) => page.getByRole('complementary', { name: 'Venda finalizada' })
const cupomCarregado = (page: Page) => expect(page.getByRole('region', { name: 'Cupom' }).getByRole('listitem').first()).toBeVisible()
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }

/**
 * Conta as impressões do navegador: cada uma monta um iframe escondido com a página de 80 mm e chama window.print() (que no teste
 * "fecha" na hora, ver ligarServidor). Devolve quantos iframes já foram montados.
 */
function contarImpressoes(page: Page) {
  let quadros = 0
  page.on('frameattached', () => void quadros++)
  return () => quadros
}

/** Computador: F3. Celular e tablet: o botão de pagamento da tela (toque). */
async function abrirPagamento(page: Page, comToque: boolean) {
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

/** A venda da prévia do FigCraft: R$ 100,00 (7 itens), cliente Mariana, um item cancelado e a observação "embalar para presente". */
function vendaDaPrevia(srv: ServidorFalso) {
  const v = vendaCom(srv, [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
  srv.cancelarItem(srv.lancar(v, 'p-9001', 1).item_id)
  srv.definirCliente(v, MARIANA)
  srv.definirObservacao(v, 'embalar para presente')
  return v
}
/** Finaliza como na prévia: desconto de R$ 5,00, Pix 45,00 e Dinheiro 60,00 (troco de R$ 10,00). */
async function finalizarComoNaPrevia(page: Page, toque: boolean) {
  await abrirPagamento(page, toque)
  await janela(page).getByRole('button', { name: /^Desconto/ }).click()
  const ajuste = page.getByRole('dialog', { name: 'Desconto e acréscimo' })
  await ajuste.getByRole('textbox', { name: 'Desconto' }).fill('5')
  await ajuste.getByRole('button', { name: /Aplicar/ }).click()
  await expect(ajuste).toHaveCount(0)
  await lancar(page, 'Pix', '45')
  await lancar(page, 'Dinheiro', '60,00')
  await janela(page).getByRole('button', { name: /Finalizar/ }).click()
  await expect(bobina(page)).toBeVisible()
}

test.describe('D10 · Pré-visualização do cupom DAV', () => {
  test('VE-05 · captura da D10', { tag: '@captura' }, async ({ page }, testInfo) => {
    const toque = !!testInfo.project.use.hasTouch
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    await ligarServidor(page, srv)
    const impressoes = contarImpressoes(page)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    // como na prévia: aparelho sem gaveta ligada (o navegador sem impressora pareada não abre gaveta e o aviso "A gaveta não abriu" sairia na tela)
    await page.evaluate(async () => {
      const caminho = '/src/lib/dispositivos/config.ts'
      const config = await import(/* @vite-ignore */ caminho)
      await config.salvarConfig({ gaveta: { ligada: false } })
    })
    await finalizarComoNaPrevia(page, toque)
    await expect(bobina(page)).toContainText('CANCELAMENTOS')
    await expect(bobina(page)).toContainText('Obs.: embalar para presente')
    await expect(bobina(page)).toContainText('PARABÉNS POR SUA COMPRA!')
    await expect(lateral(page)).toContainText('Venda finalizada')
    await expect(lateral(page).getByLabel('Troco')).toHaveText(/R\$\s10,00/)
    await expect(lateral(page).getByRole('button', { name: /^Imprimir/ })).toBeFocused()
    await capturarTela(page, 'D10', testInfo)
    const largura = testInfo.project.name === 'celular' ? 390 : testInfo.project.name === 'tablet' ? 1180 : 1440
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    expect(impressoes()).toBe(0) // só mostrou: o operador decide se imprime
  })

  test('VE-05 · só teclado: F3, Enter lança, Enter finaliza, Enter imprime e volta ao Caixa livre; a próxima venda começa sem cliente', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    const v = vendaCom(srv, [
      ['p-6264', 2],
      ['p-7702', 1],
    ]) // R$ 35,00
    srv.definirCliente(v, MARIANA)
    await ligarServidor(page, srv)
    const impressoes = contarImpressoes(page)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible()
    await expect(janela(page).getByRole('option', { name: 'Dinheiro' })).toBeAttached() // as formas chegam depois da janela
    await expect(campoValor(page)).toBeFocused()
    await page.keyboard.type('50')
    await page.keyboard.press('Enter') // lança R$ 50,00 em Dinheiro
    await page.keyboard.press('Enter') // finaliza: troco de R$ 15,00
    await expect(bobina(page)).toBeVisible()
    await expect(bobina(page)).toContainText('DAV 000001')
    await expect(bobina(page)).toContainText('Cliente Mariana Albuquerque')
    // o rodapé só tem as teclas da prévia
    const rodape = page.getByRole('list', { name: 'Teclas' })
    await expect(rodape.getByRole('listitem')).toHaveText(['EnterImprimir', 'EscCaixa livre'])
    expect(impressoes()).toBe(0)
    await page.keyboard.press('F6') // as teclas da venda não agem por baixo da prévia
    await expect(bobina(page)).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada' })
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(page.getByText('DAV 1 finalizado · troco R$ 15,00')).toBeVisible()
    expect(impressoes()).toBe(1)
    // próxima venda: sem cliente (é preciso apertar F1 de novo)
    await page.getByRole('textbox', { name: 'Buscar produto' }).fill('006264')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'Cupom' })).toContainText('Consumidor não identificado')
  })

  test('VE-05 · só teclado: Esc na prévia volta ao Caixa livre sem imprimir', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 2]]) // R$ 10,00
    await ligarServidor(page, srv)
    const impressoes = contarImpressoes(page)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page).getByRole('option', { name: 'Dinheiro' })).toBeAttached() // as formas chegam depois da janela
    await expect(campoValor(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('button', { name: /^Remover Dinheiro/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(bobina(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(page.getByText('DAV 1 finalizado')).toBeVisible()
    expect(impressoes()).toBe(0)
  })

  test('VE-05 · toque: Imprimir na prévia manda o cupom e volta ao Caixa livre, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'computador', 'roteiro de toque')
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    await ligarServidor(page, srv)
    const impressoes = contarImpressoes(page)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await finalizarComoNaPrevia(page, true)
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    await lateral(page).getByRole('button', { name: /^Imprimir/ }).tap()
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(impressoes()).toBe(1)
  })
})
