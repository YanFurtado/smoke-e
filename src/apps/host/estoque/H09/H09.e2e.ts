// ES-03 · H09 Entrada e saída manual no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Abre pela vitrine (sessão falsa). RPCs simuladas aqui; nada é gravado no banco da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { PRODUTO_EXEMPLO } from '../H08/exemplo'

const VITRINE = '/src/apps/host/estoque/H09/vitrine/index.html'
const naVitrine = (rota: string, extra = '') => `${VITRINE}?url=${encodeURIComponent(rota)}${extra}`
const URL_ENTRADA = `/host/estoque/movimento?tipo=entrada&local=fundo&produto=${PRODUTO_EXEMPLO.id}`

async function simularBanco(page: Page) {
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'produto_detalhe', PRODUTO_EXEMPLO)
  await simularRpc(page, 'buscar_produtos', [
    { ...PRODUTO_EXEMPLO, disponivel: 22, exato: false, minimo_frente: 10, categoria: 'Isqueiros', marca: 'Clipper' },
  ])
  await simularRpc(page, 'autorizadores', [{ id: 'u-ger', nome: 'Carla', perfil: 'Gerente' }])
}

async function tocarOuClicar(page: Page, alvo: ReturnType<Page['getByRole']>, toque: boolean) {
  if (toque) await alvo.tap()
  else await alvo.click()
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularBanco(page)
})

test('ES-03 · captura do H09 (entrada no Fundo de loja)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.goto(naVitrine(URL_ENTRADA))
  await expect(page.getByTestId('h09-produto')).toHaveText('Isqueiro Clipper Largo Estampado')
  await page.getByLabel('Quantidade', { exact: true }).fill('12')
  await page.getByLabel('Motivo', { exact: true }).selectOption('compra_sem_nota')
  await page.getByLabel('Custo unitário (opcional)', { exact: true }).fill('8,10')
  const larguras = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(larguras.doc).toBeLessThanOrEqual(larguras.janela)
  await capturarTela(page, 'H09', testInfo)
})

test('ES-03 · entrada: confirma com o nome do estoque e lança pela RPC', async ({ page }, testInfo) => {
  const chamadas = await simularRpc(page, 'estoque_entrada', 'mov-1')
  const toque = !!testInfo.project.use.hasTouch
  await page.goto(naVitrine(URL_ENTRADA))
  await expect(page.getByTestId('h09-produto')).toBeVisible()
  await page.getByLabel('Quantidade', { exact: true }).fill('12')
  await page.getByLabel('Motivo', { exact: true }).selectOption('compra_sem_nota')
  await expect(page.getByTestId('h09-antes-depois')).toContainText('60')
  await tocarOuClicar(page, page.getByRole('button', { name: 'Lançar entrada' }).filter({ visible: true }).first(), toque)
  const janela = page.getByRole('dialog', { name: 'Confirmar entrada' })
  await expect(janela.getByText('Lançar entrada no Fundo de loja?')).toBeVisible()
  if (toque) await janela.getByRole('button', { name: /Lançar/ }).tap()
  else await page.keyboard.press('s')
  await expect(page.getByText(/Entrada lançada no Fundo de loja: 48 →/)).toBeVisible()
  expect(chamadas[0]).toMatchObject({ p_loja_id: 'loja-pnz', p_produto_id: PRODUTO_EXEMPLO.id, p_local: 'fundo', p_quantidade: 12, p_motivo: 'compra_sem_nota' })
})

test('ES-03 · Voltar na confirmação mantém o formulário (teclado)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await page.goto(naVitrine(URL_ENTRADA))
  await expect(page.getByTestId('h09-produto')).toBeVisible()
  await page.getByLabel('Quantidade', { exact: true }).fill('3')
  await page.getByLabel('Motivo', { exact: true }).selectOption('ajuste_inventario')
  await page.getByLabel('Quantidade', { exact: true }).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Confirmar entrada' })).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByLabel('Quantidade', { exact: true })).toHaveValue('3')
})

test('ES-03 · saída sem permissão pede a senha do supervisor e repete com o token', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  let tentativa = 0
  const saidas = await simularRpc(page, 'estoque_saida', () => (tentativa++ === 0 ? null : 'mov-2'))
  // primeira chamada: recusa com senha_supervisor (P0001 com hint)
  await page.route(
    (u) => u.pathname.endsWith('/rest/v1/rpc/estoque_saida'),
    async (route) => {
      if (route.request().method() === 'OPTIONS' || tentativa > 0) return route.fallback()
      tentativa++
      return route.fulfill({
        status: 400,
        headers: { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*' },
        json: { code: 'P0001', message: 'Senha do supervisor', hint: 'senha_supervisor', details: 'estoque.saida' },
      })
    },
  )
  const tokens = await simularRpc(page, 'autorizar', 'token-1')
  await page.goto(naVitrine(`/host/estoque/movimento?tipo=saida&local=frente&produto=${PRODUTO_EXEMPLO.id}`, '&permissoes=host.acessar,estoque.ver'))
  await expect(page.getByTestId('h09-produto')).toBeVisible()
  await page.getByLabel('Quantidade', { exact: true }).fill('2')
  await page.getByLabel('Motivo', { exact: true }).selectOption('uso_interno')
  await tocarOuClicar(page, page.getByRole('button', { name: 'Lançar saída' }).filter({ visible: true }).first(), toque)
  await tocarOuClicar(page, page.getByRole('dialog', { name: 'Confirmar saída' }).getByRole('button', { name: /Lançar/ }), toque)
  const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
  await expect(senha).toBeVisible()
  await senha.getByLabel(/Senha/).fill('1234')
  await tocarOuClicar(page, senha.getByRole('button', { name: /Autorizar/ }), toque)
  await expect(page.getByText(/Saída lançada na Frente de loja: 22 →/)).toBeVisible()
  expect(tokens[0]).toMatchObject({ p_acao: 'estoque.saida', p_autorizador_id: 'u-ger', p_senha: '1234' })
  expect(saidas.at(-1)).toMatchObject({ p_token: 'token-1', p_quantidade: 2 })
})
