// FI-03 · H16 Recibo no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade, sessão falsa. As leituras do
// banco e a gravação (desfazer_baixa) são simuladas com os dados do desenho (recibo 0143 que substitui o 0142 desfeito).
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA_EXEMPLO, AUTORIZADORES_EXEMPLO } from '../H14/exemplo'
import { CLIENTE_ID, FORMAS_EXEMPLO, LINHAS_RECIBOS, RECIBO_0143, recibosPorId } from './exemplo'

const VITRINE = '/src/apps/host/financeiro/H16/vitrine/index.html'
const RECIBO = (id: string, extra = '') => `/host/financeiro/receber/${CLIENTE_ID}/recibo/${id}${extra}`
const FICHA = `/host/financeiro/receber/${CLIENTE_ID}?aba=recibos`
const naVitrine = (urls: string[]) => `${VITRINE}?url=${encodeURIComponent(urls.join('|'))}`

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

/** O que o servidor mostra: com a baixa do 0143 de pé ou desfeita (o teste do Desfazer vira a chave). */
interface EstadoServidor {
  desfeita143: boolean
}

async function abrir(page: Page, id = 'r143', servidor: EstadoServidor = { desfeita143: false }, extra = '') {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'recibo', (corpo: unknown) => {
    const rid = (corpo as { p_recibo_id: string }).p_recibo_id
    if (rid === 'r143' && servidor.desfeita143) return { ...RECIBO_0143, desfeito: true, motivo_desfazer: 'Valor errado', desfeito_por: 'Lucas', desfeito_em: '2026-11-24T15:10:00-03:00' }
    return recibosPorId[rid]
  })
  await simularRpc(page, 'recibos_cliente', () => LINHAS_RECIBOS.map((l) => (l.recibo_id === 'r143' && servidor.desfeita143 ? { ...l, desfeito: true, pode_desfazer: false } : l)))
  await simularRpc(page, 'formas_pagamento_caixa', FORMAS_EXEMPLO)
  await page.goto(naVitrine([FICHA, RECIBO(id, extra)]))
  await expect(page.getByRole('heading', { name: `Recibo Nº ${id === 'r143' ? '0143' : '0142'}`, level: 1 })).toBeVisible()
  await expect(page.getByRole('document', { name: /^Recibo \d{4}$/ })).toContainText('SALDO DEVEDOR TOTAL')
}

test('FI-03 · captura da H16: recibo 0143 que substitui o 0142 desfeito', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await expect(page.getByRole('region', { name: 'Recibo 0142' })).toContainText('Baixa desfeita')
  await page.evaluate(() => window.scrollTo(0, 0)) // a barra de cima fica fixa: sem rolar, ela sai no meio da captura
  await capturarTela(page, 'H16', testInfo)
})

test('FI-03 · recibo com compras, PAGO AGORA, quanto falta, multa e juros, formas e saldo; celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const bobina = page.getByRole('document', { name: 'Recibo 0143' })
  await expect(bobina).toContainText('SUBSTITUI O RECIBO Nº 0142 (DESFEITO)')
  await expect(bobina).toContainText('PAGO AGORA: PARCELA 3 DE 3')
  await expect(bobina).toContainText('COMPRA QUITADA')
  await expect(bobina).toContainText('FALTA DESTA COMPRA')
  await expect(bobina).toContainText('218,76')
  await expect(bobina).toContainText('SALDO DEVEDOR TOTAL')
  await expect(bobina).toContainText('403,56')
  const dinheiro = page.getByRole('region', { name: 'Para onde foi o dinheiro' })
  await expect(dinheiro).toContainText('PIX · Conta PIX')
  await expect(dinheiro).toContainText('Dinheiro · Caixa da loja')
  await expect(dinheiro).toContainText('Liberado até 23:59 de hoje')
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('FI-03 · Imprimir monta o recibo no montador de dispositivos (página de 80 mm do navegador)', async ({ page }, testInfo) => {
  // registra a página que iria para a impressora, sem abrir o diálogo do sistema
  await page.addInitScript(() => {
    const w = window as unknown as { impressos: string[] }
    w.impressos = []
    const original = Node.prototype.appendChild
    Node.prototype.appendChild = function <T extends Node>(this: Node, no: T): T {
      if (no instanceof HTMLIFrameElement && no.srcdoc) w.impressos.push(no.srcdoc)
      return original.call(this, no) as T
    }
  })
  await abrir(page)
  await tocar(page.getByRole('button', { name: 'Imprimir' }), testInfo)
  await expect.poll(() => page.evaluate(() => (window as unknown as { impressos: string[] }).impressos.length)).toBeGreaterThan(0)
  const html = await page.evaluate(() => (window as unknown as { impressos: string[] }).impressos[0])
  expect(html).toContain('RECIBO Nº 0143')
  expect(html).toContain('SUBSTITUI O RECIBO Nº 0142')
  expect(html).toContain('SALDO DEVEDOR TOTAL')
})

test('FI-03 · WhatsApp abre o wa.me do cliente com o texto do recibo', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const w = window as unknown as { abertos: string[] }
    w.abertos = []
    window.open = ((url: string) => {
      w.abertos.push(String(url))
      return null
    }) as typeof window.open
  })
  await abrir(page)
  await tocar(page.getByRole('button', { name: /WhatsApp/ }), testInfo)
  const abertos = await page.evaluate(() => (window as unknown as { abertos: string[] }).abertos)
  expect(abertos).toHaveLength(1)
  expect(abertos[0].startsWith('https://wa.me/5587991027754?text=')).toBe(true)
  expect(decodeURIComponent(abertos[0].split('?text=')[1])).toContain('Recibo Nº 0143')
})

test('FI-03 · Desfazer baixa: motivo, senha do administrador, parcelas voltam e a baixa certa leva o recibo desfeito', async ({ page }, testInfo) => {
  const servidor: EstadoServidor = { desfeita143: false }
  await abrir(page, 'r143', servidor)
  // Sem token o banco recusa com senha_administrador (P0001, status 400); com o token desfaz.
  const gravacoes: { p_token?: string; p_baixa_id?: string; p_motivo?: string }[] = []
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/rpc/desfazer_baixa'),
    async (route) => {
      const req = route.request()
      const cors = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const corpo = req.postDataJSON() as { p_token?: string }
      gravacoes.push(corpo)
      if (!corpo.p_token)
        return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: 'Precisa da senha do administrador', hint: 'senha_administrador', details: 'financeiro.desfazer_baixa' } })
      servidor.desfeita143 = true
      return route.fulfill({ status: 200, headers: cors, json: null })
    },
  )
  await simularRpc(page, 'autorizadores', AUTORIZADORES_EXEMPLO)
  await simularRpc(page, 'autorizar', 'token-de-teste')

  await tocar(page.getByRole('button', { name: /^Desfazer/ }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Desfazer baixa · Recibo Nº 0143' })
  await expect(janela).toContainText('Este recibo pagou 2 parcelas')
  await janela.getByLabel('Motivo').fill('Valor errado')
  await tocar(janela.getByRole('button', { name: /Desfazer baixa/ }), testInfo)
  const senha = page.getByRole('dialog', { name: 'Senha do administrador' })
  await expect(senha).toBeVisible()
  await senha.getByLabel(/Senha/).first().fill('1234')
  await tocar(senha.getByRole('button', { name: /Autorizar/ }), testInfo)

  await expect(page.getByText('As 2 parcelas voltaram a ficar em aberto, com o saldo, a multa e os juros de antes')).toBeVisible()
  await expect(page.getByRole('document', { name: /^Recibo \d{4}$/ })).toContainText('BAIXA DESFEITA')
  expect(gravacoes).toHaveLength(2)
  expect(gravacoes[1]).toMatchObject({ p_baixa_id: 'b143', p_motivo: 'Valor errado', p_token: 'token-de-teste' })

  await tocar(page.getByRole('button', { name: 'Dar a baixa certa' }).first(), testInfo)
  await expect(page.getByRole('heading', { name: 'Dar baixa (marcador da H15)' })).toBeVisible()
  await expect(page.getByTestId('rota')).toHaveText(new RegExp(`^/host/financeiro/receber/${CLIENTE_ID}/baixa\\?p=t-4517-3,t-4702-2&substitui=r143$`))
})

test('FI-03 · baixa de outro dia: Desfazer bloqueado e o recibo explica', async ({ page }) => {
  await abrir(page, 'r142')
  await expect(page.getByRole('button', { name: /^Desfazer/ })).toBeDisabled()
  const bobina = page.getByRole('document', { name: 'Recibo 0142' })
  await expect(bobina).toContainText('BAIXA DESFEITA')
  await expect(bobina).toContainText('SUBSTITUÍDO PELO RECIBO Nº 0143')
  await expect(page.getByRole('region', { name: 'Baixa desfeita' })).toContainText('Forma errada')
})

test('FI-03 · teclado: Esc volta para a aba Pagamentos e recibos (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Ficha do cliente (marcador da H14)' })).toBeVisible()
  await expect(page.getByTestId('rota')).toHaveText(`/host/financeiro/receber/${CLIENTE_ID}?aba=recibos`)
})
