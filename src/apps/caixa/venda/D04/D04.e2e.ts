// D04 · Venda em andamento no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e
// telas de verdade, sessão falsa de Arthur na PNZ). O banco é um servidor em memória no processo do teste
// (servidor-falso.ts) atrás das RPCs simuladas, e o tempo real é um Realtime falso no WebSocket do Supabase:
// os dois terminais dividem o mesmo estado, como no banco. Nada vai ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso } from './servidor-falso'
import { ligarServidor, SERVIDOR, termId, vendaCom, vendasDaPrevia, vitrine } from './ligar-servidor'

const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })
const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
/** Digita na barra da venda (o 1º caractere abre a busca D03) e aperta Enter na hora, como o leitor: código exato lança sem esperar a lista. */
async function lancarPelaBusca(page: Page, texto: string) {
  await page.keyboard.type(texto)
  await page.keyboard.press('Enter')
}
const tocarOuClicar = async (page: Page, alvo: ReturnType<Page['locator']>, toque: boolean) => (toque ? alvo.tap() : alvo.click())

test.describe('D04 · Venda em andamento', () => {
  test('VE-03 · captura da D04', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await tocarOuClicar(page, barra(page).getByRole('tab', { name: /Venda 1/ }), !!testInfo.project.use.hasTouch)
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await expect(cupom(page)).toContainText('Mariana Albuquerque')
    await expect(page.getByRole('contentinfo').getByRole('status').filter({ visible: true }).first())
      .toHaveText('Servidor conectado', { timeout: 15_000 })
      .catch(() => {}) // celular não tem rodapé
    await page.getByRole('textbox', { name: 'Buscar produto' }).focus()
    await capturarTela(page, 'D04', testInfo)
  })

  test('VE-03 · cupom: sem código de barras, último item destacado, Último item, Qtde itens e TOTAL', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await tocarOuClicar(page, barra(page).getByRole('tab', { name: /Venda 1/ }), !!testInfo.project.use.hasTouch)
    const linhas = cupom(page).getByRole('listitem')
    await expect(linhas).toHaveCount(5)
    await expect(cupom(page)).toContainText('006264')
    await expect(cupom(page)).not.toContainText('7898950236264')
    await expect(linhas.nth(4)).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('region', { name: 'Último item' })).toContainText('Piteira de vidro Squadafum 6 mm')
    await expect(page.getByText('R$ 100,00').filter({ visible: true }).first()).toBeVisible()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true })).toBeVisible()
    } else {
      await expect(page.getByText('Qtde itens')).toBeVisible()
      await expect(page.getByRole('button', { name: /Formas de pagamento/ })).toContainText('Finalizar a venda')
    }
  })

  test('VE-03 · só teclado: "2*" + código lança 2, "0*" recusa, "-1" cancela e renumera', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [
      ['p-4120', 1],
      ['p-2210', 1],
    ])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await expect(page.getByRole('textbox', { name: 'Buscar produto' }).first()).toBeFocused()

    await lancarPelaBusca(page, '2*6264')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(3)
    await expect(cupom(page).getByRole('listitem').nth(2)).toContainText('2 × 5,00')

    await page.keyboard.type('0*6264')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Só quantidade inteira maior que zero').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem')).toHaveCount(3)

    await page.keyboard.type('-1')
    await page.keyboard.press('Enter')
    const janela = page.getByRole('dialog', { name: 'Cancelar o item' })
    await expect(janela).toContainText('Item 001')
    await expect(janela).toContainText('Papelito Marrom c/ Piteira + Bandeja')
    await expect(janela).not.toContainText('Isqueiro')
    await page.keyboard.press('s')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await expect(cupom(page).getByRole('listitem').first()).toContainText(/^001/)
    await expect(cupom(page).getByRole('listitem').first()).toContainText('Isqueiro')
  })

  test('VE-04 · F7 nova venda (não com a atual vazia), F8 troca; F2, F4, F5 não fazem nada', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(barra(page).getByRole('tab')).toHaveCount(1)
    await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
    for (const k of ['F2', 'F4', 'F5']) await page.keyboard.press(k)
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.keyboard.press('F7')
    await expect(barra(page).getByRole('tab')).toHaveCount(2)
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 2')
    await page.keyboard.press('F7')
    await expect(page.getByText('A venda atual ainda está vazia')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('F8')
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1')
    await expect(cupom(page)).toContainText('Seda Zomo King Size Brown')
  })

  test('VE-04 · toque na barra de vendas troca de venda', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 2')
    await barra(page).getByRole('tab', { name: /Venda 1/ }).tap()
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  })

  test('VE-04 · dois terminais: item lançado numa janela do Terminal 01 aparece na outra; o 02 não vê a venda do 01 e não vende a unidade reservada', async ({ doisTerminais }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]], 1)
    vendaCom(srv, [['p-2210', 1]], 2)
    const [a, b] = doisTerminais
    for (const t of [a, b]) {
      await ligarServidor(t.pagina, srv)
      await fixarHora(t.pagina, SERVIDOR)
    }
    // a e b no Terminal 01 (duas janelas do mesmo caixa)
    await a.pagina.goto(vitrine('/caixa/venda', 1))
    await b.pagina.goto(vitrine('/caixa/venda', 1))
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(1)

    await lancarPelaBusca(a.pagina, '9001')
    await expect(cupom(a.pagina).getByRole('listitem')).toHaveCount(2)
    // tempo real: a outra janela relê sozinha
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(2)
    await expect(b.pagina.getByRole('region', { name: 'Último item' })).toContainText('Narguilé Triton Mini')

    // b vira o Terminal 02: não vê a venda do 01 e a última unidade (reservada no 01) não entra
    await b.pagina.goto(vitrine('/caixa/venda', 2))
    await expect(barra(b.pagina).getByRole('tab')).toHaveCount(1)
    await expect(cupom(b.pagina)).toContainText('Isqueiro')
    await expect(cupom(b.pagina)).not.toContainText('Narguilé')
    await lancarPelaBusca(b.pagina, '9001')
    const aviso = b.pagina.getByRole('dialog', { name: 'Produto sem estoque' })
    await expect(aviso).toContainText('Sem estoque na frente de loja')
    await expect(aviso).toContainText('Há 3 no fundo de loja: peça a reposição')
    await b.pagina.keyboard.press('Escape')
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(1)
  })

  test('VE-03 · Caixa livre: o código + Enter abre a venda com o item lançado', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa'))
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await page.keyboard.type('7702')
    await page.keyboard.press('Enter')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(1)
    await expect(cupom(page)).toContainText('Piteira de vidro Squadafum 6 mm')
    // F6 cancela o cupom e volta ao Caixa livre
    await page.keyboard.press('F6')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })

  test('VE-07 · F1 identifica o cliente (D13) só pelo teclado; F11 abre o menu: Sangria (D20), Troca (D18) e Devolução (D19) abrem as janelas', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(1)

    await page.keyboard.press('F1')
    const janela = page.getByRole('dialog', { name: 'Identificar cliente' })
    await expect(janela).toBeVisible()
    await page.keyboard.type('mariana')
    await expect(janela.getByRole('option', { name: /Mariana Albuquerque/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(janela).toHaveCount(0)
    await expect(cupom(page)).toContainText('Mariana Albuquerque')
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')

    await page.keyboard.press('F11')
    const menu = page.getByRole('menu', { name: 'Menu principal' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /Trocar de venda/ })).toHaveAttribute('aria-disabled', 'true')
    await menu.getByRole('menuitem', { name: /Sangria/ }).focus()
    await page.keyboard.press('Enter')
    const sangria = page.getByRole('dialog', { name: 'Sangria' })
    await expect(sangria).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sangria).toHaveCount(0)

    // Troca (D18) e Devolução (D19) abrem as janelas do pdv-caixa por cima da venda; Esc volta à busca
    for (const [item, janela] of [
      [{ name: 'Troca', exact: true }, { name: 'Troca', exact: true }],
      [{ name: /^Devolução/ }, { name: /Devolução/ }],
    ] as const) {
      await page.keyboard.press('F11')
      await page.getByRole('menu', { name: 'Menu principal' }).getByRole('menuitem', item).focus()
      await page.keyboard.press('Enter')
      const aberta = page.getByRole('dialog', janela)
      await expect(aberta).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(aberta).toHaveCount(0)
      await expect(page.getByRole('textbox', { name: 'Buscar produto' }).first()).toBeFocused()
    }
  })

  test('VE-07 · só teclado: F4 dentro do F1 abre o histórico completo (D15) do cliente da lista; Esc volta ao F1 e Esc à venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(1)
    await page.keyboard.press('F4') // fora do F1, F4 não faz nada
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.keyboard.press('F1')
    const f1 = page.getByRole('dialog', { name: 'Identificar cliente' })
    await expect(f1).toBeVisible()
    await page.keyboard.type('mariana')
    await expect(f1.getByRole('option', { name: /Mariana Albuquerque/ })).toBeVisible()
    await page.keyboard.press('F4')
    const historico = page.getByRole('dialog', { name: /Histórico de Mariana/ })
    await expect(historico).toBeVisible()
    await expect(historico).toContainText('Compras')
    await page.keyboard.press('Escape')
    await expect(historico).toHaveCount(0)
    await expect(f1).toBeVisible() // o Esc fechou só o histórico
    await page.keyboard.press('Escape')
    await expect(f1).toHaveCount(0)
    await expect(cupom(page)).toContainText('Consumidor não identificado') // ver o histórico não pôs a cliente na venda
  })

  test('VE-07 · toque: ☰ abre o menu no Caixa livre e na venda', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const srv = criarServidorFalso()
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa'))
    await page.getByRole('button', { name: 'Menu principal' }).tap()
    await expect(page.getByRole('menu', { name: 'Menu principal' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /Cancelar cupom/ })).toHaveAttribute('aria-disabled', 'true')
  })
})
