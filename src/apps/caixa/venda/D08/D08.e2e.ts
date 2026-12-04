// D08 · Venda a prazo no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e telas de verdade, sessão falsa
// de Arthur na PNZ, operador sem a permissão de liberar cliente vencido). O banco é o servidor em memória das telas de venda
// (servidor-falso.ts), com as regras de finalizar_venda. Nada vai ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendaCom, vendasDaPrevia, vitrine } from '../D04/ligar-servidor'

const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })
const janela = (page: Page) => page.getByRole('dialog', { name: 'Formas de pagamento' })
const painel = (page: Page) => janela(page).getByRole('region', { name: 'Venda a prazo' })
const campoValor = (page: Page) => janela(page).getByRole('textbox', { name: 'Valor' })
const campoVencimento = (page: Page) => painel(page).getByRole('textbox', { name: '1º vencimento' })
const lancarPrazo = (page: Page) => janela(page).getByRole('button', { name: /Lançar PRAZO/ })
const cupomCarregado = (page: Page) => expect(page.getByRole('region', { name: 'Cupom' }).getByRole('listitem').first()).toBeVisible()
/** D10: o DAV fechou e a pré-visualização do cupom ocupa a tela; Esc volta ao Caixa livre sem imprimir. */
const bobina = (page: Page) => page.getByRole('document', { name: 'Cupom DAV' })

/** Computador: F3. Celular e tablet: o botão de pagamento da tela (toque). */
async function abrirPagamento(page: Page, comToque: boolean) {
  await expect(async () => {
    if (comToque) await page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true }).first().click()
    else await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await expect(janela(page).getByRole('option', { name: 'Dinheiro' })).toBeAttached()
}
const escolherPrazo = (page: Page) => janela(page).getByRole('combobox', { name: 'Forma' }).selectOption({ label: 'PRAZO' })

function vendaDe100(srv: ServidorFalso) {
  return vendaCom(srv, [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
}
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }

test.describe('D08 · Venda a prazo', () => {
  test('VE-06 · captura da D08 (3x com a parcela vencida pedindo o supervisor, como na prévia)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const toque = !!testInfo.project.use.hasTouch
    const srv = criarServidorFalso()
    vendasDaPrevia(srv) // Venda 1 · Mariana (cliente c1), R$ 100,00
    srv.definirPrazo('c1', {
      limite: 800,
      emAberto: [
        { valor: 93.33, vencimento: '2026-11-10' }, // vencida (hoje é 01/12/2026 no servidor da prévia)
        { valor: 186.67, vencimento: '2026-12-20' },
      ],
    })
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await barra(page).getByRole('tab', { name: /Venda 1/ }).click()
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await abrirPagamento(page, toque)
    await escolherPrazo(page)
    await expect(painel(page)).toContainText('Limite')
    await painel(page).getByRole('radio', { name: '3x' }).check()
    await campoVencimento(page).fill('24122026')
    await expect(campoVencimento(page)).toHaveValue('24/12/2026')
    await expect(painel(page).getByRole('table', { name: 'Parcelas do PRAZO' }).getByRole('row')).toHaveCount(4)
    await expect(lancarPrazo(page)).toBeDisabled() // falta a senha do supervisor
    // como na prévia: a data com o foco (no celular a folha rolaria até ela e esconderia o cabeçalho)
    if (testInfo.project.name !== 'celular') await campoVencimento(page).focus()
    await capturarTela(page, 'D08', testInfo)
    const largura = testInfo.project.name === 'celular' ? 390 : testInfo.project.name === 'tablet' ? 1180 : 1440
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
  })

  test('VE-06 · só teclado: ↑↓ até PRAZO, Enter lança (único, hoje + 30 dias), Enter finaliza e o banco grava o título', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    const v = vendaDe100(srv)
    srv.definirCliente(v, MARIANA)
    srv.definirPrazo(MARIANA.id, { limite: 800, emAberto: [{ valor: 280, vencimento: '2026-12-20' }] })
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible()
    await expect(janela(page).getByRole('option', { name: 'PRAZO' })).toBeAttached() // as formas chegam depois da janela
    await expect(campoValor(page)).toBeFocused()
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown') // Dinheiro, Pix, Débito, Crédito, PRAZO
    await expect(janela(page).getByRole('combobox', { name: 'Forma' })).toHaveValue('f-prz')
    await expect(painel(page)).toContainText('Disponível')
    await expect(campoVencimento(page)).toHaveValue('31/12/2026')
    await page.keyboard.press('Enter')
    await expect(janela(page).getByText('Único · 1º vencimento 31/12/2026')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(bobina(page)).toBeVisible() // D10: a pré-visualização do cupom; Esc volta ao Caixa livre sem imprimir
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada', numero: 1 })
    expect(srv.titulos).toEqual([{ venda_id: v, cliente_id: MARIANA.id, parcela: 1, total_parcelas: 1, vencimento: '2026-12-31', valor: 100 }])
  })

  test('VE-06 · só teclado: cliente com parcela vencida — Enter pede a senha do supervisor, a senha libera e o título entra', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    const v = vendaDe100(srv)
    srv.definirCliente(v, MARIANA)
    srv.definirPrazo(MARIANA.id, { limite: 800, emAberto: [{ valor: 93.33, vencimento: '2026-11-10' }] })
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible()
    await expect(janela(page).getByRole('option', { name: 'PRAZO' })).toBeAttached()
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
    await expect(painel(page)).toContainText('Parcela vencida')
    await expect(lancarPrazo(page)).toBeDisabled()
    await page.keyboard.press('Enter') // bloqueado pelo vencido: pede a senha em vez de lançar
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha).toContainText('Cliente com parcela vencida')
    await expect(senha.getByLabel('Senha de Carla')).toBeFocused()
    await page.keyboard.type('1234')
    await page.keyboard.press('Enter')
    await expect(painel(page)).toContainText('Liberado pelo supervisor')
    await expect(lancarPrazo(page)).toBeEnabled()
    await page.keyboard.press('Enter')
    await expect(janela(page).getByText('Único · 1º vencimento 31/12/2026')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(bobina(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada' })
    expect(srv.titulos).toHaveLength(1)
  })

  test('VE-06 · toque: 3x, 1º vencimento, parcelas na tela e finalizar, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'computador', 'roteiro de toque')
    const srv = criarServidorFalso()
    const v = vendaDe100(srv)
    srv.definirCliente(v, MARIANA)
    srv.definirPrazo(MARIANA.id, { limite: 800, emAberto: [{ valor: 280, vencimento: '2026-12-20' }] })
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await abrirPagamento(page, true)
    await escolherPrazo(page)
    await painel(page).getByRole('radio', { name: '3x' }).check()
    await campoVencimento(page).fill('24122026')
    const tabela = painel(page).getByRole('table', { name: 'Parcelas do PRAZO' })
    await expect(tabela.getByRole('row')).toHaveCount(4)
    await expect(tabela).toContainText('33,34')
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    await lancarPrazo(page).click()
    await janela(page).getByRole('button', { name: /Finalizar/ }).click()
    await expect(bobina(page)).toBeVisible()
    await page.getByRole('complementary', { name: 'Venda finalizada' }).getByRole('button', { name: /Caixa livre/ }).tap()
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    expect(srv.titulos.map((t) => [t.parcela, t.vencimento, t.valor])).toEqual([
      [1, '2026-12-24', 33.33],
      [2, '2027-01-24', 33.33],
      [3, '2027-02-24', 33.34],
    ])
  })

  test('VE-06 · sem cliente: o painel pede o F1 e não deixa lançar', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaDe100(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await cupomCarregado(page)
    await page.keyboard.press('F3')
    await expect(janela(page).getByRole('option', { name: 'PRAZO' })).toBeAttached()
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
    await expect(painel(page)).toContainText('Venda a prazo exige o cliente identificado')
    await expect(lancarPrazo(page)).toBeDisabled()
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('button', { name: /^Remover PRAZO/ })).toHaveCount(0)
  })
})
