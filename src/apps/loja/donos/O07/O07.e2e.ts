// O07 · Agenda dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos);
// agendar e excluir também (o banco da VPS nunca recebe escrita).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/agenda'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'segunda-feira, 30 de novembro' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'segunda-feira, 30 de novembro' })).toContainText('Pagamento de comissões')
}

test('O07 · captura da agenda', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O07', testInfo)
})

test('O07 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O07 · o mês de hoje, o dia de hoje marcado e os compromissos do dia vêm do banco', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  await expect(page.getByRole('heading', { level: 2, name: 'novembro de 2026' })).toBeVisible()
  const hoje = page.getByRole('button', { name: /segunda-feira, 30 de novembro, 2 compromissos/ })
  await expect(hoje).toHaveAttribute('aria-current', 'date')
  await expect(hoje).toHaveAttribute('aria-pressed', 'true')
  const lista = page.getByRole('list', { name: 'segunda-feira, 30 de novembro' })
  await expect(lista).toContainText('08:30')
  await expect(lista).toContainText('Reunião de equipe')
  await expect(lista).toContainText('17:00')
  await expect(lista).toContainText('Duas lojas · Donos')
})

test('O07 · escolher outro dia e mudar de mês', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  await prepararDonos(page)
  await abrir(page)
  const dia14 = page.getByRole('button', { name: /sábado, 14 de novembro/ })
  if (toque) await dia14.tap()
  else await dia14.click()
  await expect(page.getByRole('heading', { level: 2, name: 'sábado, 14 de novembro' })).toBeVisible()
  await expect(page.getByText('Folga · Carla').last()).toBeVisible()
  await expect(page.getByText('Dia todo')).toBeVisible()
  const proximo = page.getByRole('button', { name: 'Próximo mês' })
  if (toque) await proximo.tap()
  else await proximo.click()
  await expect(page.getByRole('heading', { level: 2, name: 'dezembro de 2026' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'terça-feira, 1 de dezembro' })).toBeVisible()
  const hojeBotao = page.getByRole('button', { name: 'Hoje', exact: true })
  if (toque) await hojeBotao.tap()
  else await hojeBotao.click()
  await expect(page.getByRole('heading', { level: 2, name: 'segunda-feira, 30 de novembro' })).toBeVisible()
})

test('O07 · filtro de loja: PNZ não mostra o que é só da LEM', async ({ page }) => {
  const { agenda } = (await prepararDonos(page)) as { agenda: unknown[] }
  await abrir(page, `${CAMINHO}?loja=pnz`)
  await page.getByRole('button', { name: /quarta-feira, 18 de novembro, sem compromissos/ }).click()
  await expect(page.getByText('Nenhum compromisso neste dia.')).toBeVisible()
  expect(agenda).toContainEqual({ p_de: '2026-11-01', p_ate: '2026-12-05', p_loja: 'PNZ' })
})

test('O07 · agendar grava pela RPC e mostra o compromisso no dia', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { salvarEvento } = (await prepararDonos(page)) as { salvarEvento: unknown[] }
  await abrir(page)
  const form = page.getByRole('form', { name: 'Novo compromisso' })
  await form.getByLabel('Título').fill('Fotos da vitrine de Natal')
  await form.getByLabel('Data').fill('2026-12-03')
  await form.getByLabel('Horário (opcional)').fill('14:30')
  await form.getByLabel('Tipo').selectOption('campanha')
  await form.getByLabel('Loja').selectOption('LEM')
  await form.getByLabel('Responsável').fill('Bia')
  const agendar = form.getByRole('button', { name: 'Agendar' })
  if (toque) await agendar.tap()
  else await agendar.click()
  await expect(form.getByText('Compromisso agendado para 03/12: Fotos da vitrine de Natal')).toBeVisible()
  expect(salvarEvento).toEqual([
    { p_id: null, p_dados: { titulo: 'Fotos da vitrine de Natal', tipo: 'campanha', data: '2026-12-03', hora: '14:30', loja: 'LEM', responsavel: 'Bia' } },
  ])
  await expect(page.getByRole('heading', { level: 2, name: 'quinta-feira, 3 de dezembro' })).toBeVisible()
  const lista = page.getByRole('list', { name: 'quinta-feira, 3 de dezembro' })
  await expect(lista).toContainText('14:30')
  await expect(lista).toContainText('Fotos da vitrine de Natal')
  await expect(lista).toContainText('Loja LEM · Bia')
})

test('O07 · título em branco não grava', async ({ page }) => {
  const { salvarEvento } = (await prepararDonos(page)) as { salvarEvento: unknown[] }
  await abrir(page)
  const form = page.getByRole('form', { name: 'Novo compromisso' })
  await form.getByRole('button', { name: 'Agendar' }).click()
  await expect(form.getByRole('alert')).toContainText('Informe o título')
  expect(salvarEvento).toEqual([])
})

test('O07 · excluir pergunta antes e só apaga no "Sim, excluir"', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { excluirEvento } = (await prepararDonos(page)) as { excluirEvento: unknown[] }
  await abrir(page)
  const x = page.getByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' })
  if (toque) await x.tap()
  else await x.click()
  const j = page.getByRole('dialog', { name: 'Excluir compromisso' })
  await expect(j).toContainText('Excluir este compromisso?')
  const voltar = j.getByRole('button', { name: /Voltar/ })
  if (toque) await voltar.tap()
  else await voltar.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(excluirEvento).toEqual([])
  if (toque) await x.tap()
  else await x.click()
  const sim = page.getByRole('dialog', { name: 'Excluir compromisso' }).getByRole('button', { name: /Sim, excluir/ })
  if (toque) await sim.tap()
  else await sim.click()
  await expect(page.getByText('Compromisso excluído: Pagamento de comissões')).toBeVisible()
  expect(excluirEvento).toEqual([{ p_id: 'ag-12' }])
  await expect(page.getByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' })).toHaveCount(0)
})

test('O07 · Esc fecha a pergunta de exclusão sem apagar (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const { excluirEvento } = (await prepararDonos(page)) as { excluirEvento: unknown[] }
  await abrir(page)
  await page.getByRole('button', { name: 'Excluir compromisso: Pagamento de comissões' }).click()
  await expect(page.getByRole('dialog', { name: 'Excluir compromisso' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(excluirEvento).toEqual([])
})

test('O07 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(CAMINHO)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
