// FS-08 · N06 Cancelar NFC-e no navegador (390, 1180, 1440), aberta como o caixa abre: pelas Notas emitidas (N04),
// na vitrine do caixa (moldura de verdade, sessão falsa: Arthur, operador sem fiscal.cancelar_nfce, no Terminal 01).
// A leitura das notas, a senha do supervisor e a função fiscal-cancelar são respondidas aqui.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { detalheRest, notasRest, tributosRest } from '../N04/exemplo'
import { AGORA_DENTRO_DO_PRAZO, AGORA_FORA_DO_PRAZO, MOTIVO, NFCE_ID } from './exemplo'

const VITRINE = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent('/caixa/nfce/notas')}`
const TOKEN = '11111111-1111-4111-8111-111111111111'
const infoTerminal = (agora: string) => ({
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T08:00:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 },
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora,
})

function responder(route: Route, corpo: unknown, status = 200) {
  const h = route.request().headers()
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': h['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

/** Abre as Notas emitidas e a N06 da NFC-e 4.823, como o operador: ⋯ > Cancelar NFC-e (computador e tablet) ou toque na nota > Cancelar (celular). */
async function abrir(page: Page, testInfo: { project: { name: string } }, opcoes: { agora?: string; cancelar?: { status: number; corpo: unknown }; consultar?: { status: number; corpo: unknown } } = {}) {
  const agora = opcoes.agora ?? AGORA_DENTRO_DO_PRAZO
  await fixarHora(page, agora, { parado: true })
  await simularRpc(page, 'terminal_info', infoTerminal(agora))
  // O prazo da nota, como fiscal_preparar_evento ('consulta') devolve: até 18:12:51 (emissão 17:42:51 + 30 min) e a hora do servidor.
  await simularRpc(page, 'fiscal_preparar_evento', { evento_id: null, nfce_id: NFCE_ID, cancelamento_prazo_min: 30, cancelamento_prazo_base: 'emissao', cancelavel_ate: '2026-11-24T18:12:51-03:00', agora })
  await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  await page.route(/\/rest\/v1\/nfce\?/, (r) => responder(r, /[?&]id=eq\./.test(r.request().url()) ? detalheRest() : notasRest()))
  await page.route(/\/rest\/v1\/nfce_itens_tributos\?/, (r) => responder(r, tributosRest()))
  const chamadas: unknown[] = []
  await page.route(/\/functions\/v1\/fiscal-cancelar/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    chamadas.push(r.request().postDataJSON())
    return responder(r, opcoes.cancelar?.corpo ?? { nfce_id: NFCE_ID, cancelada: true, tipo_evento: '110111', cstat: '135', motivo: 'Evento registrado e vinculado a NFC-e', protocolo: '126260019999999' }, opcoes.cancelar?.status ?? 200)
  })
  await page.route(/\/functions\/v1\/fiscal-consultar/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    return responder(r, opcoes.consultar?.corpo ?? { nfce_id: NFCE_ID, situacao: 'autorizada', cstat: '100' }, opcoes.consultar?.status ?? 200)
  })
  await page.goto(VITRINE)
  await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible()
  const lista = page.getByRole('region', { name: 'Lista de notas' })
  await expect(lista.getByText('Mariana Albuquerque').first()).toBeVisible({ timeout: 15_000 })
  if (testInfo.project.name === 'celular') {
    await lista.getByText('Mariana Albuquerque').tap()
    await page.getByRole('dialog').getByRole('button', { name: /Cancelar/ }).tap()
  } else {
    await page.getByRole('button', { name: 'Ações da NFC-e 4.823' }).click()
    await page.getByRole('menuitem', { name: /Cancelar NFC-e/ }).click()
  }
  await expect(page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })).toBeVisible()
  return chamadas
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

async function preencher(page: Page, senha = '4321') {
  const janela = page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })
  await janela.getByLabel('Motivo do cancelamento').fill(MOTIVO)
  await expect(janela.getByText('Carla · Supervisor de caixa')).toBeAttached()
  await janela.getByLabel('Senha').fill(senha)
  return janela
}

async function tocarOuClicar(page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }, nome: RegExp | string) {
  const b = page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' }).getByRole('button', { name: nome })
  if (testInfo.project.use.hasTouch) await b.tap()
  else await b.click()
}

test.describe('N06 · Cancelar NFC-e', () => {
  test('FS-08 · captura da N06', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, testInfo)
    const janela = await preencher(page)
    await expect(page.getByTestId('n06-prazo')).toContainText('0 h 13 min')
    await expect(page.getByTestId('n06-contagem')).toHaveText(`${MOTIVO.length} caracteres · mínimo 15`)
    await semRolagemLateral(page)
    await janela.getByLabel('Senha').blur()
    await capturarTela(page, 'N06', testInfo, { paginaInteira: false })
  })

  test('FS-08 · motivo curto não envia; com 15 caracteres e a senha do supervisor manda o token à função', async ({ page }, testInfo) => {
    const chamadas = await abrir(page, testInfo)
    const autorizar = await simularRpc(page, 'autorizar', TOKEN)
    const janela = page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })
    await janela.getByLabel('Motivo do cancelamento').fill('desistiu')
    await janela.getByLabel('Senha').fill('4321')
    await tocarOuClicar(page, testInfo, /Cancelar NFC-e/)
    await expect(janela.getByText('Pelo menos 15 caracteres')).toBeVisible()
    expect(chamadas).toHaveLength(0)
    expect(autorizar).toHaveLength(0)

    await janela.getByLabel('Motivo do cancelamento').fill(MOTIVO)
    await tocarOuClicar(page, testInfo, /Cancelar NFC-e/)
    await expect(page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })).toBeHidden()
    await expect(page.getByText(/NFC-e 4.823 cancelada na SEFAZ. A venda não foi estornada: cancele a venda em DAVs emitidos./)).toBeVisible()
    expect(autorizar).toEqual([{ p_acao: 'fiscal.cancelar_nfce', p_autorizador_id: 'u-carla', p_senha: '4321', p_motivo: `Cancelar NFC-e 4823 · ${MOTIVO}` }])
    expect(chamadas).toEqual([{ nfce_id: NFCE_ID, justificativa: MOTIVO, token_autorizacao: TOKEN }])
    await semRolagemLateral(page)
  })

  test('FS-08 · senha do supervisor errada: avisa e não chama a função fiscal-cancelar', async ({ page }, testInfo) => {
    const chamadas = await abrir(page, testInfo)
    await simularRpc(page, 'autorizar', { code: 'P0001', message: 'Senha incorreta', details: 'senha_incorreta', hint: 'senha_incorreta' }, { status: 400 })
    const janela = await preencher(page, '0000')
    await tocarOuClicar(page, testInfo, /Cancelar NFC-e/)
    await expect(janela.getByText('Senha incorreta')).toBeVisible()
    await expect(janela.getByLabel('Senha')).toHaveValue('')
    expect(chamadas).toHaveLength(0)
    await semRolagemLateral(page)
  })

  test('FS-08 · o banco recusa o cancelamento: mostra o texto e a janela continua aberta', async ({ page }, testInfo) => {
    await abrir(page, testInfo, { cancelar: { status: 422, corpo: { erro: 'Só NFC-e autorizada pode ser cancelada' } } })
    await simularRpc(page, 'autorizar', TOKEN)
    const janela = await preencher(page)
    await tocarOuClicar(page, testInfo, /Cancelar NFC-e/)
    await expect(janela.getByText('Só NFC-e autorizada pode ser cancelada')).toBeVisible()
    await expect(janela).toBeVisible()
  })

  test('FS-08 · sem resposta da SEFAZ (504): manda consultar; a consulta diz cancelada e a N04 avisa que a venda não foi estornada', async ({ page }, testInfo) => {
    await abrir(page, testInfo, {
      cancelar: { status: 504, corpo: { erro: 'nfe-service sem resposta (tempo esgotado)', codigo: 'sem_resposta' } },
      consultar: { status: 200, corpo: { nfce_id: NFCE_ID, situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento de NF-e homologado' } },
    })
    await simularRpc(page, 'autorizar', TOKEN)
    const janela = await preencher(page)
    await tocarOuClicar(page, testInfo, /Cancelar NFC-e/)
    await expect(janela.getByText(/consulte a SEFAZ antes de tentar de novo/)).toBeVisible()
    await janela.getByRole('button', { name: 'Consultar na SEFAZ' }).scrollIntoViewIfNeeded()
    await semRolagemLateral(page)
    await capturarTela(page, 'N06-sem-resposta', testInfo, { paginaInteira: false })
    await tocarOuClicar(page, testInfo, 'Consultar na SEFAZ')
    await expect(page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })).toBeHidden()
    await expect(page.getByText(/A venda não foi estornada/)).toBeVisible()
  })

  test('FS-08 · prazo encerrado pela hora do servidor: avisa e não deixa cancelar', async ({ page }, testInfo) => {
    const chamadas = await abrir(page, testInfo, { agora: AGORA_FORA_DO_PRAZO })
    const janela = page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })
    await expect(janela.getByText('Prazo de cancelamento encerrado')).toBeVisible()
    await expect(page.getByTestId('n06-prazo')).toContainText('encerrado')
    await expect(janela.getByRole('button', { name: /Cancelar NFC-e/ })).toBeDisabled()
    expect(chamadas).toHaveLength(0)
    await semRolagemLateral(page)
    await capturarTela(page, 'N06-prazo-encerrado', testInfo, { paginaInteira: false })
  })

  test('FS-08 · Esc volta às Notas emitidas sem cancelar', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    const chamadas = await abrir(page, testInfo)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible()
    expect(chamadas).toHaveLength(0)
  })

  test('FS-08 · Enter no motivo vai para a senha e Enter na senha cancela', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    const chamadas = await abrir(page, testInfo)
    await simularRpc(page, 'autorizar', TOKEN)
    const janela = page.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })
    await expect(janela.getByLabel('Motivo do cancelamento')).toBeFocused()
    await janela.getByLabel('Motivo do cancelamento').fill(MOTIVO)
    await expect(janela.getByText('Carla · Supervisor de caixa')).toBeAttached()
    await page.keyboard.press('Enter')
    await expect(janela.getByLabel('Senha')).toBeFocused()
    await page.keyboard.type('4321')
    await page.keyboard.press('Enter')
    await expect(janela).toBeHidden()
    expect(chamadas).toHaveLength(1)
  })
})
