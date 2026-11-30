/**
 * QA-01 · base de testes de ponta a ponta. Roda nos três projetos (celular, tablet, computador)
 * e confere os próprios utilitários: dois terminais, captura, relógio e barreira de escrita no banco.
 */
import { readFileSync } from 'node:fs'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../utilitarios/teste'

// Host que nunca resolve: se a interceptação falhar, o fetch falha em vez de ir a algum lugar.
const SUPABASE_FALSO = 'http://supabase.invalid'

test('QA-01 · / redireciona para /loja', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/loja$/)
})

test('QA-01 · dois terminais abrem com sessões separadas e a largura do projeto', async ({ doisTerminais }, testInfo) => {
  const [t1, t2] = doisTerminais
  expect([t1.numero, t2.numero]).toEqual(['01', '02'])

  await t1.pagina.goto('/caixa')
  await t2.pagina.goto('/caixa')
  await t1.pagina.evaluate(() => localStorage.setItem('qa01', 'terminal 01'))

  expect(await t2.pagina.evaluate(() => localStorage.getItem('qa01'))).toBeNull()
  expect(await t1.pagina.evaluate(() => localStorage.getItem('qa01'))).toBe('terminal 01')
  expect(t1.pagina.viewportSize()).toEqual(testInfo.project.use.viewport)
  expect(t2.pagina.viewportSize()).toEqual(testInfo.project.use.viewport)
})

test('QA-01 · captura sai com a largura do projeto', { tag: '@captura' }, async ({ page }, testInfo) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await page.goto('/loja')
  // pasta própria: o teste do utilitário não grava em tests/capturas
  const arquivo = await capturarTela(page, 'QA-01', testInfo, { pasta: testInfo.outputPath('capturas') })
  const png = readFileSync(arquivo)
  const largura = png.readUInt32BE(16) // cabeçalho IHDR do PNG
  expect(arquivo).toMatch(new RegExp(`QA-01[\\\\/]${testInfo.project.use.viewport?.width}\\.png$`))
  expect(largura).toBe(testInfo.project.use.viewport?.width)
})

test('QA-01 · relógio do navegador e do servidor passam juntos da meia-noite', async ({ page }) => {
  await fixarHora(page, '2026-12-01T23:59:50-03:00')
  await page.goto('/loja')
  const hoje = () => page.evaluate(() => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Recife' }))
  expect(await hoje()).toBe('01/12/2026')

  await page.clock.fastForward('00:15')
  expect(await hoje()).toBe('02/12/2026')

  const servidor = await page.evaluate(async (url) => {
    const r = await fetch(`${url}/rest/v1/rpc/agora`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    return (await r.json()) as string
  }, SUPABASE_FALSO)
  expect(new Date(servidor).toLocaleDateString('pt-BR', { timeZone: 'America/Recife' })).toBe('02/12/2026')
})

test('QA-01 · escrita no banco é barrada e RPC simulada responde', async ({ page, escritasBarradas }) => {
  const chamadas = await simularRpc(page, 'disponivel_frente', (corpo) => ({ pedido: corpo, disponivel: 7 }))
  await page.goto('/loja')

  const resultado = await page.evaluate(async (url) => {
    const json = { 'content-type': 'application/json' }
    const simulada = await fetch(`${url}/rest/v1/rpc/disponivel_frente`, { method: 'POST', headers: json, body: '{"produto":12}' })
    let barrada = 'passou'
    try {
      await fetch(`${url}/rest/v1/rpc/finalizar_venda`, { method: 'POST', headers: json, body: '{}' })
    } catch {
      barrada = 'barrada'
    }
    return { simulada: await simulada.json(), barrada }
  }, SUPABASE_FALSO)

  expect(resultado.simulada).toEqual({ pedido: { produto: 12 }, disponivel: 7 })
  expect(chamadas).toEqual([{ produto: 12 }])
  expect(resultado.barrada).toBe('barrada')
  expect(escritasBarradas).toEqual(['POST /rest/v1/rpc/finalizar_venda'])
  escritasBarradas.length = 0 // barreira conferida: o teste não deve falhar no fim
})
