import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'papelito', nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: 'lion', nome: 'Lion Rolling Circus KS Alfafa', preco: 9, quantidade: 1 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
  { produtoId: 'piteira', nome: 'Piteira de vidro 6 mm', preco: 25, quantidade: 1 },
]
const PRECO: Record<string, number> = { zomo: 5, papelito: 7, lion: 9, macarico: 45, piteira: 25 }
const linha = (id: string, marca: string, promo: boolean) => ({ id, marca, preco: PRECO[id], promocao_3por2: promo, disponivel: 10 })
const CATALOGO = [linha('zomo', 'Zomo', true), linha('papelito', 'Papelito', true), linha('lion', 'Lion', true), linha('macarico', 'Smoking', false), linha('piteira', 'Squadafum', false)]
const RASCUNHO = {
  versao: 1,
  sigla: 'pnz',
  uuidLocal: '7b1e3c4a-0000-4000-8000-000000000001',
  etapas: { dados: true, entrega: true, pagamento: false },
  cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' },
  colaborador: null,
  entrega: { tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214', complemento: '', referencia: '', taxa: 7 },
  atualizadoEm: '2026-12-01T13:00:00.000Z',
}
const CRIADO = {
  pedido_id: 'p1',
  codigo: 'PNZ-1043',
  total: 98,
  mensagem_whatsapp: '*Pedido PNZ-1043* · Smoke House PNZ',
  whatsapp_loja: '5587988257595',
  criado_em: '2026-12-01T18:20:00+00:00',
  subtotal: 96,
  desconto_promocao: 5,
  desconto_pix: 0,
  taxa_entrega: 7,
  itens: CARRINHO.map((c, i) => ({ produto_id: c.produtoId, codigo: i + 1, descricao: c.nome, unidade: 'UN', quantidade: c.quantidade, preco_unitario: c.preco, total: c.preco * c.quantidade })),
}

async function abrir(page: Page) {
  await page.goto('/loja/pnz/checkout/pagamento')
  await expect(page.getByRole('heading', { level: 2, name: '3. Pagamento' })).toBeVisible({ timeout: 20_000 })
}

test.describe('E11 · Checkout · pagamento', () => {
  test.beforeEach(async ({ page }) => {
    await fixarHora(page, '2026-12-01T15:20:00-03:00')
    await prepararLoja(page, { sigla: 'pnz' })
    await page.addInitScript(
      ([c, r]) => {
        if (!sessionStorage.getItem('e2e.preparado')) {
          localStorage.setItem('smokehouse.loja.carrinho.pnz', JSON.stringify(c))
          sessionStorage.setItem('smokehouse.loja.checkout.pnz', JSON.stringify(r))
          sessionStorage.setItem('e2e.preparado', '1')
        }
      },
      [CARRINHO, RASCUNHO] as const,
    )
    await simularRpc(page, 'loja_catalogo', CATALOGO)
  })

  test('E11 · Pix padrão R$ 93,45; crédito em 3x dá R$ 98,00 e cria o pedido', async ({ page }, testInfo) => {
    const chamadas = await simularRpc(page, 'loja_criar_pedido', [CRIADO])
    await abrir(page)
    await expect(page.getByRole('radio', { name: /^Pix/ })).toBeChecked()
    await expect(page.getByText('boleto', { exact: false })).toHaveCount(0)
    const tocar = testInfo.project.use.hasTouch
    const clicar = async (alvo: ReturnType<Page['getByRole']>) => (tocar ? alvo.tap() : alvo.click())
    await clicar(page.getByRole('radio', { name: /Cartão de crédito/ }))
    await clicar(page.getByRole('radio', { name: /3x de R\$\s32,67 sem juros/ }))
    await clicar(page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }))
    await clicar(page.getByRole('button', { name: /Confirmar pedido/ }))
    await expect(page).toHaveURL(/\/loja\/pnz\/pedido\/PNZ-1043$/)
    expect(chamadas).toHaveLength(1)
    expect(chamadas[0]).toMatchObject({ p_loja: 'PNZ', p_pedido: { pagamento: { forma: 'credito', parcelas: 3 }, uuid_local: RASCUNHO.uuidLocal } })
  })

  test('E11 · preço subiu depois de posto no carrinho: total, parcelas e troco usam o de agora', async ({ page }) => {
    await simularRpc(page, 'loja_catalogo', CATALOGO.map((l) => (l.id === 'macarico' ? { ...l, preco: 55 } : l)))
    const chamadas = await simularRpc(page, 'loja_criar_pedido', [CRIADO])
    await abrir(page)
    await page.getByRole('radio', { name: /Cartão de crédito/ }).check()
    await expect(page.getByRole('radio', { name: /3x de R\$\s36,00 sem juros/ })).toBeVisible()
    await page.getByRole('radio', { name: /Dinheiro/ }).check()
    await page.getByLabel('Troco para quanto?').fill('100')
    await page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }).check()
    await page.getByRole('button', { name: /Confirmar pedido/ }).click()
    await expect(page.getByText(/O valor para o troco é menor que o total \(R\$\s108,00\)/)).toBeVisible()
    expect(chamadas).toHaveLength(0)
  })

  test('E11 · servidor recusa o troco (troco_insuficiente): a recusa aparece no campo do troco, com o foco nele', async ({ page }) => {
    const texto = 'O troco precisa ser para um valor igual ou maior que o total do pedido (R$ 108,00).'
    await simularRpc(page, 'loja_criar_pedido', { code: 'P0001', message: texto, hint: 'troco_insuficiente', details: null }, { status: 400 })
    await abrir(page)
    await page.getByRole('radio', { name: /Dinheiro/ }).check()
    await page.getByLabel('Troco para quanto?').fill('100')
    await page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }).check()
    await page.getByRole('button', { name: /Confirmar pedido/ }).click()
    await expect(page.getByText(texto)).toBeVisible()
    await expect(page.getByLabel('Troco para quanto?')).toBeFocused()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('E11 · sem o 18+ não envia', async ({ page }) => {
    const chamadas = await simularRpc(page, 'loja_criar_pedido', [CRIADO])
    await abrir(page)
    await page.getByRole('button', { name: /Confirmar pedido/ }).click()
    await expect(page.getByText('Confirme que você tem 18 anos ou mais.')).toBeVisible()
    expect(chamadas).toHaveLength(0)
  })

  test('E11 · teclado: setas trocam a forma, Espaço marca o 18+ e Enter confirma', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const chamadas = await simularRpc(page, 'loja_criar_pedido', [CRIADO])
    await abrir(page)
    await page.getByRole('radio', { name: /^Pix/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: /Cartão de crédito/ })).toBeChecked()
    await page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }).focus()
    await page.keyboard.press('Space')
    await page.getByLabel('Observações').focus()
    await page.getByRole('button', { name: /Confirmar pedido/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/pedido\/PNZ-1043$/)
    expect(chamadas).toHaveLength(1)
  })

  test('E11 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    await abrir(page)
    await page.getByRole('radio', { name: /Cartão de crédito/ }).tap()
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(sobra).toBeLessThanOrEqual(0)
  })

  test('E11 · captura com crédito em 3x', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await page.getByRole('radio', { name: /Cartão de crédito/ }).check()
    await page.getByRole('radio', { name: /3x de/ }).check()
    await page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }).check()
    await page.evaluate(() => window.scrollTo(0, 0)) // o cabeçalho fixo não aparece no meio da página inteira
    await capturarTela(page, 'E11', testInfo)
  })
})
