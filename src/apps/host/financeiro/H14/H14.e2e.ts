// FI-01 · H14 Ficha do cliente a prazo no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade,
// sessão falsa. As leituras do banco são simuladas com os dados do desenho; a única gravação (alterar_limite_prazo)
// também é simulada.
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA_EXEMPLO, AUTORIZADORES_EXEMPLO, CLIENTE_ID, EXTRATO_EXEMPLO, FICHA_PRAZO_EXEMPLO, RECIBOS_EXEMPLO, respostaParcelas, respostaSimulacao } from './exemplo'

const VITRINE = '/src/apps/host/financeiro/H14/vitrine/index.html'
const FICHA = `/host/financeiro/receber/${CLIENTE_ID}`
const naVitrine = (urls: string[], extra = '') => `${VITRINE}?url=${encodeURIComponent(urls.join('|'))}${extra}`

// Id da outra loja da vitrine (definirSessaoTeste: LOJA_PNZ é a da sessão, LOJA_LEM a outra).
const LEM = 'loja-lem'

async function abrir(page: Page, opcoes: { comLista?: boolean; aba?: string; dav4517DaOutraLoja?: boolean } = {}) {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'extrato_cliente', EXTRATO_EXEMPLO)
  await simularRpc(page, 'ficha_prazo', FICHA_PRAZO_EXEMPLO)
  await simularRpc(page, 'parcelas_cliente', (corpo: unknown) =>
    respostaParcelas(corpo).map((p) => (opcoes.dav4517DaOutraLoja && p.venda_numero === 4517 ? { ...p, loja_id: LEM } : p)),
  )
  await simularRpc(page, 'recibos_cliente', RECIBOS_EXEMPLO)
  const simulacoes = await simularRpc(page, 'simular_baixa', respostaSimulacao)
  const ficha = opcoes.aba ? `${FICHA}?aba=${opcoes.aba}` : FICHA
  await page.goto(naVitrine(opcoes.comLista ? ['/host/financeiro/receber', ficha] : [ficha]))
  await expect(page.getByRole('heading', { name: 'Rafael Coelho Nunes', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Resumo a prazo' })).toContainText('R$ 694,80')
  return { simulacoes }
}

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

async function marcarAsVencidas(page: Page, testInfo: TestInfo) {
  if (testInfo.project.name === 'celular') {
    await tocar(page.getByRole('option', { name: /Parcela 3 de 3 · DAV 004517/ }), testInfo)
    await tocar(page.getByRole('option', { name: /Parcela 2 de 3 · DAV 004702/ }), testInfo)
  } else {
    await tocar(page.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' }), testInfo)
    await tocar(page.getByRole('checkbox', { name: 'Marcar parcela 2 de 3 da venda 004702' }), testInfo)
  }
}

test('FI-01 · captura da H14 com duas parcelas marcadas', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await marcarAsVencidas(page, testInfo)
  await expect(page.getByTestId('total-marcadas')).toHaveText('R$ 318,76')
  await capturarTela(page, 'H14', testInfo)
})

test('FI-01 · captura da aba Compras a prazo', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page, { aba: 'compras' })
  await expect(page.getByRole('region', { name: 'Novembro de 2026' })).toBeVisible()
  await capturarTela(page, 'H14b', testInfo)
})

test('FI-01 · captura da aba Pagamentos e recibos', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page, { aba: 'recibos' })
  await expect(page.getByText('Substitui o 0142').first()).toBeVisible()
  await capturarTela(page, 'H14c', testInfo)
})

test('FI-01 · limite, em aberto, vencido e disponível do servidor; celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const resumo = page.getByRole('region', { name: 'Resumo a prazo' })
  await expect(resumo).toContainText('R$ 1.000,00')
  await expect(resumo).toContainText('R$ 310,00')
  await expect(resumo).toContainText('R$ 305,20')
  await expect(page.getByText('CPF 987.654.321-00 · (87) 99102-7754')).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('FI-01 · marcar as duas vencidas: total de hoje do banco R$ 318,76 (multa e juros do servidor)', async ({ page }, testInfo) => {
  const { simulacoes } = await abrir(page)
  await marcarAsVencidas(page, testInfo)
  await expect(page.getByTestId('total-marcadas')).toHaveText('R$ 318,76')
  await expect(page.getByText('2 parcelas marcadas')).toBeVisible()
  const ultima = simulacoes[simulacoes.length - 1] as { p_titulo_ids: string[]; p_valor_pago?: number }
  expect(ultima.p_titulo_ids).toHaveLength(2)
  expect(ultima.p_valor_pago).toBeUndefined()
  await tocar(page.getByRole('button', { name: /Dar baixa/ }), testInfo)
  // abre a H15 com as parcelas marcadas na URL
  await expect(page.getByRole('heading', { name: 'Dar baixa (marcador da H15)' })).toBeVisible()
  await expect(page.getByTestId('rota-baixa')).toHaveText(new RegExp(`^/host/financeiro/receber/${CLIENTE_ID}/baixa\\?p=.+,.+$`))
})

test('FI-02 · parcela da outra loja não marca e a ficha avisa', async ({ page }, testInfo) => {
  await abrir(page, { dav4517DaOutraLoja: true })
  await expect(page.getByText('Uma parcela é da loja LEM')).toBeVisible()
  if (testInfo.project.name === 'celular') {
    await expect(page.getByRole('option', { name: /Parcela 3 de 3 · DAV 004517/ })).toContainText('Outra loja')
    await tocar(page.getByRole('option', { name: /Parcela 3 de 3 · DAV 004517/ }), testInfo)
    await expect(page.getByText(/parcela marcada/)).toHaveCount(0)
  } else {
    await expect(page.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' })).toBeDisabled()
  }
})

test('FI-01 · filtros de parcelas com contagem; Quitadas não deixa marcar', async ({ page }, testInfo) => {
  await abrir(page)
  const filtros = page.getByRole('radiogroup', { name: 'Filtrar parcelas' })
  await expect(filtros.getByRole('radio', { name: /Em aberto/ })).toContainText('4')
  await expect(filtros.getByRole('radio', { name: /Vencidas/ })).toContainText('2')
  await expect(filtros.getByRole('radio', { name: /Quitadas/ })).toContainText('3')
  await tocar(filtros.getByRole('radio', { name: /Quitadas/ }), testInfo)
  const caixa = page.getByRole('checkbox', { name: 'Marcar parcela 1 de 3 da venda 004517' })
  await expect(caixa).toBeDisabled()
})

test('FI-01 · Produtos mostra os itens da compra', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'no celular os produtos ficam na aba Compras')
  await abrir(page)
  await tocar(page.getByRole('button', { name: 'Produtos da venda 004702' }).first(), testInfo)
  const janela = page.getByRole('dialog', { name: 'Produtos · DAV 004702' })
  await expect(janela).toContainText('Caixa c/50 Seda Zomo KS Brown')
  await expect(janela).toContainText('R$ 600,00')
})

test('FI-01 · teclado: ↓ e Espaço marcam, Enter abre a baixa (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page, { comLista: true })
  await page.getByRole('grid', { name: 'Parcelas' }).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('total-marcadas')).toHaveText('R$ 318,76')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('rota-baixa')).toContainText('/baixa?p=')
  await expect(page.getByRole('heading', { name: 'Dar baixa (marcador da H15)' })).toBeVisible()
})

test('FI-01 · teclado: Esc volta para a lista de contas a receber (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page, { comLista: true })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Lista de contas a receber' })).toBeVisible()
})

test('FI-01 · Limite e bloqueio: pede a senha do administrador e aceita limite abaixo do devido com aviso', async ({ page }, testInfo) => {
  await abrir(page)
  // Sem token o banco recusa com senha_administrador (P0001, status 400); com o token aceita e devolve o aviso.
  const gravacoes: { p_token?: string }[] = []
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/rpc/alterar_limite_prazo'),
    async (route) => {
      const req = route.request()
      const cors = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const corpo = req.postDataJSON() as { p_token?: string }
      gravacoes.push(corpo)
      if (!corpo.p_token)
        return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: 'Precisa da senha do administrador', hint: 'senha_administrador', details: 'clientes.limite_prazo' } })
      return route.fulfill({ status: 200, headers: cors, json: 'Limite abaixo do que o cliente já deve (R$ 694,80)' })
    },
  )
  await simularRpc(page, 'autorizadores', AUTORIZADORES_EXEMPLO)
  await simularRpc(page, 'autorizar', 'token-de-teste')

  await tocar(page.getByRole('button', { name: /^Limite/ }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Limite e bloqueio · Rafael Coelho Nunes' })
  await janela.getByLabel('Limite a prazo').fill('500,00')
  await expect(janela.getByText('Limite abaixo do que o cliente já deve')).toBeVisible()
  await tocar(janela.getByRole('button', { name: /Salvar/ }), testInfo)
  const senha = page.getByRole('dialog', { name: 'Senha do administrador' })
  await expect(senha).toBeVisible()
  await senha.getByLabel(/Senha/).first().fill('1234')
  await tocar(senha.getByRole('button', { name: /Autorizar/ }), testInfo)
  await expect(page.getByText('Limite salvo com aviso')).toBeVisible()
  await expect(page.getByText('Limite abaixo do que o cliente já deve (R$ 694,80)')).toBeVisible()
  expect(gravacoes).toHaveLength(2)
  expect(gravacoes[gravacoes.length - 1]).toMatchObject({ p_cliente_id: CLIENTE_ID, p_limite: 500, p_bloqueado: false, p_token: 'token-de-teste' })
})

test('FI-01 · Cobrar no WhatsApp: mensagem pronta com as vencidas e o valor de hoje, editável', async ({ page }, testInfo) => {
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
  const janela = page.getByRole('dialog', { name: 'Cobrar no WhatsApp · Rafael Coelho Nunes' })
  const texto = janela.getByLabel('Mensagem (pode editar antes de abrir)')
  await expect(texto).toHaveValue(/Parcela 3 de 3 do DAV 004517, venceu em 18\/10\/2026: R\$\s113,56 hoje/)
  await expect(texto).toHaveValue(/Total hoje, com multa e juros: R\$\s318,76/)
  await texto.fill('Olá, Rafael. Teste')
  await tocar(janela.getByRole('button', { name: /Abrir o WhatsApp/ }), testInfo)
  const aberto = await page.evaluate(() => (window as unknown as { abertos: string[] }).abertos)
  expect(aberto).toEqual(['https://wa.me/5587991027754?text=Ol%C3%A1%2C%20Rafael.%20Teste'])
})

test('FI-03 · Extrato: total em aberto hoje do servidor, PDF baixa o arquivo e WhatsApp abre o wa.me', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const w = window as unknown as { abertos: string[] }
    w.abertos = []
    window.open = ((url: string) => {
      w.abertos.push(String(url))
      return null
    }) as typeof window.open
  })
  await abrir(page)
  await tocar(page.getByRole('button', { name: /Extrato/ }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
  await expect(janela.getByTestId('extrato-total')).toHaveText('R$ 703,56')
  await expect(janela.getByText('Parcelas vencidas').locator('xpath=following-sibling::dd')).toHaveText('2')

  const [arquivo] = await Promise.all([page.waitForEvent('download'), tocar(janela.getByRole('button', { name: 'PDF' }), testInfo)])
  expect(arquivo.suggestedFilename()).toBe('extrato-rafael-coelho-nunes_2026-11-24.pdf')
  const caminho = await arquivo.path()
  const { readFileSync } = await import('node:fs')
  const bytes = readFileSync(caminho)
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(bytes.toString('latin1')).toContain('Rafael Coelho Nunes')

  await tocar(janela.getByRole('button', { name: /WhatsApp/ }), testInfo)
  const abertos = await page.evaluate(() => (window as unknown as { abertos: string[] }).abertos)
  expect(abertos).toHaveLength(1)
  expect(abertos[0].startsWith('https://wa.me/5587991027754?text=')).toBe(true)
  expect(decodeURIComponent(abertos[0].split('?text=')[1])).toContain('Segue o extrato do seu crediário')
})

test('FI-03 · Extrato: Imprimir põe as folhas A4 na página só enquanto imprime', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const w = window as unknown as { folhasAoImprimir: string | null }
    w.folhasAoImprimir = null
    window.print = () => {
      w.folhasAoImprimir = document.querySelector('.rl-impressao')?.textContent ?? ''
      window.dispatchEvent(new Event('afterprint'))
    }
  })
  await abrir(page)
  await tocar(page.getByRole('button', { name: /Extrato/ }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
  await tocar(janela.getByRole('button', { name: 'Imprimir' }), testInfo)
  await expect.poll(() => page.evaluate(() => (window as unknown as { folhasAoImprimir: string | null }).folhasAoImprimir)).not.toBeNull()
  const texto = await page.evaluate(() => (window as unknown as { folhasAoImprimir: string }).folhasAoImprimir)
  expect(texto).toContain('Extrato a prazo · Rafael Coelho Nunes')
  expect(texto).toContain('Vencida há 37 dias')
  expect(texto).toContain('703,56')
  await expect(page.locator('.rl-impressao')).toHaveCount(0)
})
