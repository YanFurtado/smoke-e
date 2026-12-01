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
// mesmo formato de interno.mensagem_pedido (0900_loja.sql)
const MENSAGEM = [
  '*Pedido PNZ-1043* · Smoke House PNZ',
  '',
  '*Cliente:* Mariana Albuquerque',
  '*WhatsApp:* 87988412207',
  '',
  '*Itens*',
  '• 2x Seda Zomo King Size Brown — R$ 10,00',
  '• 1x Seda Papelito King Size Brown Large — R$ 7,00',
  '• 1x Lion Rolling Circus KS Alfafa — R$ 9,00',
  '• 1x Isqueiro maçarico Smoking — R$ 45,00',
  '• 1x Piteira de vidro 6 mm — R$ 25,00',
  '',
  'Subtotal: R$ 96,00',
  'Promoção 3 por 2: -R$ 5,00',
  'Entrega: R$ 7,00',
  '',
  '*Endereço:* Rua Dr. Pacífico da Luz, 214 · Areia Branca',
  '',
  '*Total: R$ 98,00*',
  '*Pagamento:* Cartão de crédito em 3x sem juros',
].join('\n')
const CRIADO = { pedido_id: 'p1', codigo: 'PNZ-1043', total: 98, mensagem_whatsapp: MENSAGEM, whatsapp_loja: '5587988257595' }

/** Faz o pedido pela E11 (crédito em 3x) e chega na E12. */
async function fazerPedido(page: Page) {
  await page.goto('/loja/pnz/checkout/pagamento')
  await expect(page.getByRole('heading', { level: 2, name: '3. Pagamento' })).toBeVisible({ timeout: 20_000 })
  await page.getByRole('radio', { name: /Cartão de crédito/ }).check()
  await page.getByRole('radio', { name: /3x de/ }).check()
  await page.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }).check()
  await page.getByRole('button', { name: /Confirmar pedido/ }).click()
  await expect(page).toHaveURL(/\/loja\/pnz\/pedido\/PNZ-1043$/)
  await expect(page.getByRole('heading', { level: 1, name: /Pedido registrado!/i })).toBeVisible({ timeout: 20_000 })
}

test.describe('E12 · Pedido enviado', () => {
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
    await simularRpc(page, 'loja_criar_pedido', [CRIADO])
  })

  test('E12 · do pagamento ao pedido: número, total R$ 98,00, carrinho vazio e WhatsApp com a mensagem', async ({ page }) => {
    await fazerPedido(page)
    await expect(page.getByText('PNZ-1043', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Resumo do pedido' }).getByText('R$ 98,00')).toBeVisible()
    const href = await page.getByRole('link', { name: 'Enviar pelo WhatsApp' }).getAttribute('href')
    const url = new URL(href!)
    expect(url.origin + url.pathname).toBe('https://wa.me/5587988257595')
    expect(url.searchParams.get('text')).toBe(MENSAGEM)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('smokehouse.loja.carrinho.pnz') ?? '[]'))).toEqual([])
  })

  test('E12 · preço subiu antes do pedido: mostra o que o servidor gravou (isqueiro R$ 55,00, total R$ 108,00)', async ({ page }) => {
    const mensagem = MENSAGEM.replace('R$ 45,00', 'R$ 55,00').replace('Subtotal: R$ 96,00', 'Subtotal: R$ 106,00').replace('Total: R$ 98,00', 'Total: R$ 108,00')
    await simularRpc(page, 'loja_catalogo', CATALOGO.map((l) => (l.id === 'macarico' ? { ...l, preco: 55 } : l)))
    await simularRpc(page, 'loja_criar_pedido', [{ ...CRIADO, total: 108, mensagem_whatsapp: mensagem }])
    await fazerPedido(page)
    const resumo = page.getByRole('region', { name: 'Resumo do pedido' })
    await expect(resumo.getByText('R$ 108,00', { exact: true })).toBeVisible()
    await expect(resumo.getByText('R$ 55,00', { exact: true })).toBeVisible()
    await expect(resumo.getByText('R$ 45,00', { exact: true })).toHaveCount(0)
    await expect(resumo.getByText(/3x de R\$\s36,00 sem juros/)).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0) // tela e servidor no mesmo valor: sem aviso
  })

  test('E12 · servidor com total diferente do da tela: aviso "Confira antes de enviar" com os dois valores', async ({ page }) => {
    const mensagem = MENSAGEM.replace('R$ 45,00', 'R$ 55,00').replace('Subtotal: R$ 96,00', 'Subtotal: R$ 106,00').replace('Total: R$ 98,00', 'Total: R$ 108,00')
    await simularRpc(page, 'loja_criar_pedido', [{ ...CRIADO, total: 108, mensagem_whatsapp: mensagem }]) // a tela leu R$ 45 e mostrava R$ 98,00
    await fazerPedido(page)
    const aviso = page.getByRole('alert')
    await expect(aviso).toContainText('Confira antes de enviar')
    await expect(aviso).toContainText(/O total deste pedido é R\$\s108,00, e a tela de pagamento mostrava R\$\s98,00/)
  })

  test('E12 · mensagem que não dá para ler: só o total do servidor e a mensagem, sem conta da tela', async ({ page }, testInfo) => {
    await simularRpc(page, 'loja_criar_pedido', [{ ...CRIADO, mensagem_whatsapp: '*Pedido PNZ-1043* · Smoke House PNZ\n\n*Total: R$ 98,00*' }])
    await fazerPedido(page)
    const resumo = page.getByRole('region', { name: 'Resumo do pedido' })
    await expect(resumo.getByText('R$ 98,00', { exact: true })).toBeVisible()
    await expect(resumo.getByText(/Os itens e os descontos estão na mensagem do pedido/)).toBeVisible()
    await expect(resumo.getByText('Promoção 3 por 2')).toHaveCount(0)
    if (testInfo.project.name === 'celular') await expect(resumo.getByText('Pedido PNZ-1043')).toBeVisible()
    else await expect(page.getByRole('complementary', { name: 'Mensagem que vai para a loja' }).getByText('Pedido PNZ-1043')).toBeVisible()
  })

  test('E12 · toque: guardar os dados só marcando a caixa', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await fazerPedido(page)
    expect(await page.evaluate(() => localStorage.getItem('smokehouse.loja.cliente'))).toBeNull()
    await page.getByRole('checkbox', { name: /Lembrar meu nome/ }).tap()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('smokehouse.loja.cliente') ?? 'null'))).toMatchObject({ nome: 'Mariana Albuquerque' })
    await page.getByRole('link', { name: 'Voltar para a loja' }).tap()
    await expect(page).toHaveURL(/\/loja\/pnz$/)
  })

  test('E12 · teclado: Esc volta para a loja', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await fazerPedido(page)
    await page.getByRole('button', { name: 'Copiar pedido' }).focus()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
  })

  test('E12 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    await fazerPedido(page)
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(sobra).toBeLessThanOrEqual(0)
  })

  test('E12 · captura do pedido enviado', { tag: '@captura' }, async ({ page }, testInfo) => {
    await fazerPedido(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    await capturarTela(page, 'E12', testInfo)
  })
})
