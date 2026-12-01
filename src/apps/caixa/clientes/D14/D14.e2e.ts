// D14 · Cadastro rápido (F2) no navegador, nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa). cadastrar_cliente é simulada: nada é gravado no banco.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'
const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page, consulta = '') {
  await fixarHora(page, SERVIDOR, { parado: true })
  const cadastros = await simularRpc(page, 'cadastrar_cliente', 'c-novo')
  await page.goto(vitrine(`/caixa/dev/cadastro-rapido${consulta}`))
  const janela = page.getByRole('dialog', { name: 'Novo cliente' })
  await expect(janela).toBeVisible()
  return { janela, cadastros }
}

async function salvar(page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }) {
  const botao = page.getByRole('button', { name: /Salvar e usar na venda/ })
  if (testInfo.project.use.hasTouch) await botao.tap()
  else await page.keyboard.press('Enter')
}

test.describe('D14 · Cadastro rápido (F2)', () => {
  test('CL-01 · captura da D14', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { janela, cadastros } = await abrir(page)
    await janela.getByLabel('CPF ou CNPJ').fill('12345678900')
    await janela.getByLabel('Telefone/WhatsApp').fill('87998123344')
    await janela.getByLabel('Data de nascimento').fill('31021996')
    await janela.getByLabel('Cidade').fill('Juazeiro')
    await janela.getByRole('checkbox', { name: 'Aceita ofertas pelo WhatsApp' }).check()
    await janela.getByLabel('E-mail (opcional)').click()
    await page.keyboard.press('Enter')
    await expect(janela.getByText('Informe o nome')).toBeVisible()
    await expect(janela.getByText('CPF com dígito errado')).toBeVisible()
    await expect(janela.getByText('Data inválida')).toBeVisible()
    await janela.getByLabel('E-mail (opcional)').focus()
    expect(cadastros).toHaveLength(0)
    await capturarTela(page, 'D14', testInfo, { paginaInteira: false })
  })

  test('CL-01 · validações nos campos e Enter salva e usa na venda', async ({ page }, testInfo) => {
    const { janela, cadastros } = await abrir(page)
    await expect(janela.getByLabel('CPF ou CNPJ')).toBeFocused()
    await expect(janela.getByLabel('Estado')).toHaveValue('BA')
    await janela.getByLabel('Nome').fill('Joana Prado')
    await salvar(page, testInfo)
    await expect(janela.getByText('Informe o documento ou o telefone com DDD')).toBeVisible()
    expect(cadastros).toHaveLength(0)

    await janela.getByLabel('CPF ou CNPJ').fill('12345678909')
    await expect(janela.getByLabel('CPF ou CNPJ')).toHaveValue('123.456.789-09')
    await janela.getByLabel('Telefone/WhatsApp').fill('87998123344')
    await expect(janela.getByLabel('Telefone/WhatsApp')).toHaveValue('(87) 99812-3344')
    await janela.getByLabel('Data de nascimento').fill('27111997')
    await salvar(page, testInfo)
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('cliente-da-venda')).toHaveText('Cliente da venda: Joana Prado')
    expect(cadastros).toEqual([
      {
        p_dados: {
          nome: 'Joana Prado',
          documento: '12345678909',
          telefone: '87998123344',
          nascimento: '1997-11-27',
          email: null,
          cidade: null,
          uf: 'BA',
          aceita_ofertas: false,
        },
        p_loja_id: 'loja-pnz',
      },
    ])
  })

  test('CL-01 · o número digitado no F1 já vem no campo certo; Esc fecha sem gravar', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { janela, cadastros } = await abrir(page, '?texto=87%2099812')
    await expect(janela.getByLabel('Telefone/WhatsApp')).toHaveValue('(87) 9981-2')
    await expect(janela.getByLabel('CPF ou CNPJ')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(janela).toBeHidden()
    expect(cadastros).toHaveLength(0)
  })

  test('CL-01 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só celular')
    await abrir(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
