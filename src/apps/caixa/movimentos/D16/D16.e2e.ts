// D16 · DAVs emitidos no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01 da PNZ). vendas_emitidas e venda_detalhe são simulados.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, detalheExemplo, LISTA } from './exemplo'

const vitrine = (url = '/caixa/davs') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page) {
  await fixarHora(page, AGORA, { parado: true })
  const lista = await simularRpc(page, 'vendas_emitidas', LISTA)
  const detalhe = await simularRpc(page, 'venda_detalhe', (corpo) => detalheExemplo((corpo as { p_venda_id: string }).p_venda_id))
  await page.goto(vitrine())
  await expect(page.getByRole('radio', { name: /Todos/ })).toContainText('12', { timeout: 15_000 })
  return { lista, detalhe }
}

const detalhe = (page: Page) => page.getByRole('region', { name: 'Detalhe da venda' })

async function escolher1479(page: Page, toque: boolean) {
  const linha = page.getByText('Larissa Menezes').first()
  if (toque) await linha.tap()
  else await linha.click()
  await expect(detalhe(page).getByText('DAV 001479')).toBeVisible()
}

test.describe('D16 · DAVs emitidos', () => {
  test('CX-04 · captura da D16 com o menu ⋯ aberto', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    const celular = testInfo.project.name === 'celular'
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    if (celular) await detalhe(page).getByRole('button', { name: 'Ações do DAV' }).tap()
    else await page.getByRole('button', { name: 'Ações do DAV 001479' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await capturarTela(page, 'D16', testInfo, { paginaInteira: false })
  })

  test('CX-04 · filtros com contagem, período começando hoje e todas as colunas sem rolagem lateral', async ({ page }, testInfo) => {
    const { lista } = await abrir(page)
    await expect(page.getByRole('radio', { name: /Finalizados/ })).toContainText('10')
    await expect(page.getByRole('radio', { name: /Cancelados/ })).toContainText('1')
    await expect(page.getByRole('radio', { name: /Importados/ })).toContainText('1')
    await expect(page.getByRole('radio', { name: /Devolvidos/ })).toContainText('1')
    await expect(page.getByRole('button', { name: 'Período 24/11/2026 a 24/11/2026' })).toBeVisible()
    expect(lista[0]).toEqual({ p_loja_id: 'loja-pnz', p_tipo: 'dav', p_filtro: 'todos' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport?.width ?? 1440)
    if (testInfo.project.name !== 'celular') {
      const cabecalho = page.getByRole('columnheader')
      await expect(cabecalho).toHaveText(['Número', 'Hora', 'Cliente', 'Pagamento', 'Vendedor', 'Desconto', 'Total', 'Situação', ''])
      // nenhuma célula escondida por rolagem dentro da tabela
      const grade = page.getByRole('grid', { name: 'DAVs emitidos' })
      expect(await grade.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await page.getByRole('radio', { name: /Cancelados/ }).click()
    await expect(page.getByText('001484').first()).toBeVisible()
    await expect(page.getByText('001486')).toHaveCount(0)
  })

  test('CX-04 · busca por número, cliente ou produto vai ao banco', async ({ page }) => {
    const { lista } = await abrir(page)
    await page.getByRole('searchbox', { name: 'Buscar DAV' }).fill('essencia')
    await expect.poll(() => lista.some((c) => (c as { p_busca?: string }).p_busca === 'essencia')).toBe(true)
  })

  test('CX-04 · detalhe do DAV escolhido, com a devolução', async ({ page }, testInfo) => {
    await abrir(page)
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    const d = detalhe(page)
    await expect(d.getByText('15:40 · Terminal 01 · Arthur')).toBeVisible()
    await expect(d.getByText('Larissa Menezes')).toBeVisible()
    await expect(d.getByText('Carvão de coco Zomo 1 kg')).toBeVisible()
    await expect(d.getByText('Devolução às 16:10')).toBeVisible()
  })

  test('CX-04 · teclado: setas escolhem, menu pela tecla, setas no menu, Esc fecha e Esc volta à venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.getByRole('grid', { name: 'DAVs emitidos' }).focus()
    await expect(detalhe(page).getByText('DAV 001486')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(detalhe(page).getByText('DAV 001485')).toBeVisible()
    await page.keyboard.press('Shift+F10')
    const menu = page.getByRole('menu', { name: 'Ações do DAV 001485' })
    await expect(menu.getByRole('menuitem', { name: 'Reimpressão do cupom' })).toBeFocused()
    await page.keyboard.press('ArrowDown') // WhatsApp, ticket, importar e alterar pagamento estão ligados
    await expect(menu.getByRole('menuitem', { name: 'Enviar por WhatsApp' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(menu.getByRole('menuitem', { name: 'Reimpressão do cupom' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })

  test('CX-04 · clique direito abre o menu da linha', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'mouse')
    await abrir(page)
    await page.getByText('Pedro Brandão').click({ button: 'right' })
    await expect(page.getByRole('menu', { name: 'Ações do DAV 001485' })).toBeVisible()
  })

  async function abrirMenuDe(page: Page, numero: string) {
    await page.getByRole('button', { name: `Ações do DAV ${numero}` }).filter({ visible: true }).first().click()
    await expect(page.getByRole('menu', { name: `Ações do DAV ${numero}` })).toBeVisible()
  }

  test('CX-04 · DAV cancelado: reimpressão, WhatsApp e ticket apagados no menu', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'mouse')
    await abrir(page)
    await page.getByRole('radio', { name: /Cancelados/ }).click()
    await abrirMenuDe(page, '001484')
    const menu = page.getByRole('menu')
    for (const item of ['Reimpressão do cupom', 'Enviar por WhatsApp', 'Imprimir ticket para troca']) {
      await expect(menu.getByRole('menuitem', { name: item })).toHaveAttribute('aria-disabled', 'true')
    }
  })

  test('CX-04 · busca "001479" vai ao banco como 1479', async ({ page }) => {
    const { lista } = await abrir(page)
    await page.getByRole('searchbox', { name: 'Buscar DAV' }).fill('001479')
    await expect.poll(() => lista.some((c) => (c as { p_busca?: string }).p_busca === '1479')).toBe(true)
  })

  test('CX-04 · WhatsApp: valida DDD + número e abre a conversa com o resumo', { tag: '@captura' }, async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __abertas: string[] }).__abertas = []
      window.open = ((url: string) => {
        ;(window as unknown as { __abertas: string[] }).__abertas.push(String(url))
        return null
      }) as typeof window.open
    })
    await abrir(page)
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    const celular = testInfo.project.name === 'celular'
    if (celular) await detalhe(page).getByRole('button', { name: 'Ações do DAV' }).tap()
    else await page.getByRole('button', { name: 'Ações do DAV 001479' }).click()
    await page.getByRole('menuitem', { name: 'Enviar por WhatsApp' }).click()
    const j = page.getByRole('dialog', { name: /WhatsApp · DAV 001479/ })
    await expect(j.getByLabel('Telefone com DDD')).toHaveValue('(87) 99643-1180')
    await capturarTela(page, 'D16-whatsapp', testInfo, { paginaInteira: false })
    await j.getByLabel('Telefone com DDD').fill('996431180')
    await j.getByRole('button', { name: /Abrir WhatsApp/ }).click()
    await expect(j.getByText('Informe o DDD e o número')).toBeVisible()
    await j.getByLabel('Telefone com DDD').fill('87996431180')
    await j.getByRole('button', { name: /Abrir WhatsApp/ }).click()
    await expect(page.getByText('Conversa aberta no WhatsApp com o resumo do DAV 001479')).toBeVisible()
    const abertas = await page.evaluate(() => (window as unknown as { __abertas: string[] }).__abertas)
    expect(abertas).toHaveLength(1)
    expect(abertas[0]).toContain('https://wa.me/5587996431180?text=')
  })

  test('CX-04 · Importar no NFC-e: abre a N08 com o DAV escolhido; nada é importado antes de "Emitir NFC-e"', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await simularRpc(page, 'proxima_nfce', [{ serie: 1, numero: 4824 }])
    const chamadas = await simularRpc(page, 'importar_dav_nfce', 'nfce-1')
    await page.getByText('Pedro Brandão').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Importar no NFC-e' }).click()
    const n08 = page.getByRole('dialog', { name: 'Importar DAV no NFC-e' })
    await expect(n08).toBeVisible()
    await expect(n08.getByRole('button', { name: /Emitir NFC-e/ })).toBeVisible()
    await expect(page.getByText('Importar o DAV 001485 no NFC-e?')).toHaveCount(0) // o Sim/Não do D16 só vale sem a N08
    expect(chamadas).toEqual([])
    await page.keyboard.press('Escape')
    await expect(n08).toHaveCount(0)
  })

  test('CX-04 · Alterar forma de pagamento: soma igual ao total, senha do supervisor e token na RPC', { tag: '@captura' }, async ({ page }, testInfo) => {
    await simularRpc(page, 'formas_pagamento_caixa', [
      { id: 'f-dinheiro', nome: 'Dinheiro', tipo: 'dinheiro', ordem: 1, aceita_troco: true, max_parcelas: 1, permite_parcelar: false, saldo_cliente: 0 },
      { id: 'f-pix', nome: 'Pix', tipo: 'pix', ordem: 2, aceita_troco: false, max_parcelas: 1, permite_parcelar: false, saldo_cliente: 0 },
      { id: 'f-debito', nome: 'Débito', tipo: 'debito', ordem: 3, aceita_troco: false, max_parcelas: 1, permite_parcelar: false, saldo_cliente: 0 },
    ])
    await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
    const autorizar = await simularRpc(page, 'autorizar', 'token-1')
    const alterar = await simularRpc(page, 'alterar_forma_pagamento', null)
    await abrir(page)
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    const celular = testInfo.project.name === 'celular'
    if (celular) await detalhe(page).getByRole('button', { name: 'Ações do DAV' }).tap()
    else await page.getByRole('button', { name: 'Ações do DAV 001479' }).click()
    await page.getByRole('menuitem', { name: 'Alterar forma de pagamento' }).click()
    const j = page.getByRole('dialog', { name: 'Alterar forma de pagamento' })
    await expect(j.getByLabel('Pix')).toHaveValue('66,00')
    await j.getByLabel('Pix').fill('40')
    await j.getByLabel('Débito').fill('26')
    await expect(j.getByText('Confere com o total')).toBeVisible()
    await capturarTela(page, 'D16-alterar-pagamento', testInfo, { paginaInteira: false })
    await j.getByRole('button', { name: /Continuar/ }).click()
    const s = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(s.getByLabel('Quem autoriza')).toHaveValue('u-carla')
    await s.getByLabel('Senha').fill('abc123')
    await s.getByRole('button', { name: /Autorizar/ }).click()
    await expect(page.getByText('Forma de pagamento do DAV 001479 alterada')).toBeVisible()
    expect(autorizar).toEqual([{ p_acao: 'venda.alterar_pagamento', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Alterar forma de pagamento do DAV 001479' }])
    expect(alterar).toEqual([
      {
        p_venda_id: 'v-1479',
        p_pagamentos: [
          { forma_id: 'f-pix', valor: 40, parcelas: 1 },
          { forma_id: 'f-debito', valor: 26, parcelas: 1 },
        ],
        p_token: 'token-1',
      },
    ])
    if (celular) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
