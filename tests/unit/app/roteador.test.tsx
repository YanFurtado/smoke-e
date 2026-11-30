import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { listarTelas } from '@/app/roteador'
import { renderApp } from '../utilitarios/render'

// Contrato da Onda 0 (src/README.md): cada tela registra a própria rota em rota.tsx e o roteador acha por glob.
// Estes testes pegam, na junção, duas telas brigando pelo mesmo código ou caminho.

const APPS = ['caixa', 'host', 'loja']

describe('roteador do app', () => {
  // Em desenvolvimento a raiz mostra o índice das telas; no build de produção redireciona para /loja.
  test('QA-01 · / mostra o índice em desenvolvimento', async () => {
    const { rotaAtual } = renderApp('/')
    await waitFor(() => expect(rotaAtual()).toBe('/'))
    expect(await screen.findByText(/telas em montagem/i)).toBeInTheDocument()
  })

  test('QA-01 · toda tela registra código, app, caminho e título válidos', () => {
    for (const t of listarTelas()) {
      const quem = `${t.codigo || '(sem código)'} em /${t.app}/${t.caminho}`
      expect(t.codigo, quem).toMatch(/^[A-Za-z0-9-]+$/)
      expect(APPS, quem).toContain(t.app)
      expect(t.caminho.startsWith('/'), `${quem}: caminho começa com barra`).toBe(false)
      expect(t.titulo.trim(), quem).not.toBe('')
      expect(t.Componente, quem).toBeTruthy()
    }
  })

  test('QA-01 · duas telas não usam o mesmo código', () => {
    const codigos = listarTelas().map((t) => t.codigo)
    const repetidos = codigos.filter((c, i) => codigos.indexOf(c) !== i)
    expect(repetidos).toEqual([])
  })

  test('QA-01 · duas telas do mesmo app não disputam o mesmo caminho', () => {
    const caminhos = listarTelas().map((t) => `/${t.app}/${t.caminho}`)
    const repetidos = caminhos.filter((c, i) => caminhos.indexOf(c) !== i)
    expect(repetidos).toEqual([])
  })
})
