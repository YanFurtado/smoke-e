import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Janela } from './componentes/Janela'
import { ProvedorConfirmar, useConfirmar } from './confirmar'
import { ProvedorTeclas, useTeclasDaTela } from './teclas'

function Tela({ aoF1 = () => {} }: { aoF1?: () => void }) {
  const [aberta, setAberta] = useState(false)
  const [resposta, setResposta] = useState('nenhuma')
  const confirmar = useConfirmar()
  useTeclasDaTela([{ tecla: 'F1', rotulo: 'Cliente', acao: aoF1 }])
  return (
    <>
      <input aria-label="Buscar produto" autoFocus />
      <button onClick={() => setAberta(true)}>abrir janela</button>
      <button
        onClick={async () => setResposta((await confirmar({ pergunta: 'Cancelar o cupom?' })) ? 'sim' : 'não')}
      >
        perguntar
      </button>
      <p>resposta: {resposta}</p>
      {aberta && (
        <Janela titulo="Observação no cupom" aoFechar={() => setAberta(false)} rodape={<button>Salvar</button>}>
          <textarea aria-label="Observação" />
        </Janela>
      )}
    </>
  )
}

function montar(aoF1?: () => void) {
  return render(
    <ProvedorTeclas>
      <ProvedorConfirmar>
        <Tela aoF1={aoF1} />
      </ProvedorConfirmar>
    </ProvedorTeclas>,
  )
}

const teclar = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key })

describe('VE-01 · Esc fecha a janela e volta à anterior', () => {
  it('Esc fecha a janela e o foco volta para o campo de antes', () => {
    montar()
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    busca.focus()
    fireEvent.click(screen.getByRole('button', { name: 'abrir janela' }))
    const janela = screen.getByRole('dialog', { name: 'Observação no cupom' })
    expect(janela).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('textbox', { name: 'Observação' })).toHaveFocus()
    expect(screen.getByText('Esc')).toBeInTheDocument()

    teclar('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(busca).toHaveFocus()
  })

  it('com a janela aberta, as teclas da tela não disparam; Tab fica dentro da janela', () => {
    const f1 = vi.fn()
    montar(f1)
    fireEvent.click(screen.getByRole('button', { name: 'abrir janela' }))
    teclar('F1')
    expect(f1).not.toHaveBeenCalled()

    const fechar = screen.getByRole('button', { name: 'Fechar' })
    const salvar = screen.getByRole('button', { name: 'Salvar' })
    salvar.focus()
    teclar('Tab')
    expect(fechar).toHaveFocus()

    teclar('Escape')
    teclar('F1')
    expect(f1).toHaveBeenCalledTimes(1)
  })

  it('o botão Fechar da janela também volta', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'abrir janela' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('VE-01 · Sim/Não aceita S/Enter e N/Esc', () => {
  async function perguntarEResponder(key: string) {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'perguntar' }))
    expect(screen.getByRole('dialog', { name: 'Confirmar' })).toBeInTheDocument()
    expect(screen.getByText('Cancelar o cupom?')).toBeInTheDocument()
    await act(async () => {
      teclar(key)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    return screen.getByText(/^resposta:/).textContent
  }

  it.each([
    ['s', 'resposta: sim'],
    ['S', 'resposta: sim'],
    ['Enter', 'resposta: sim'],
    ['n', 'resposta: não'],
    ['N', 'resposta: não'],
    ['Escape', 'resposta: não'],
  ])('%s responde %s', async (key, esperado) => {
    expect(await perguntarEResponder(key)).toBe(esperado)
  })

  it('Enter confirma mesmo com o foco no botão Não', async () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'perguntar' }))
    screen.getByRole('button', { name: /Não/ }).focus()
    await act(async () => {
      teclar('Enter')
    })
    expect(screen.getByText('resposta: sim')).toBeInTheDocument()
  })

  it('mostra as teclas S e N nos botões e Esc no título', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'perguntar' }))
    const dialogo = screen.getByRole('dialog', { name: 'Confirmar' })
    expect(dialogo).toHaveTextContent('Esc')
    const sim = screen.getByRole('button', { name: 'Sim' })
    const nao = screen.getByRole('button', { name: 'Não' })
    expect(sim).toHaveFocus()
    expect(sim).toHaveTextContent('SimS')
    expect(sim).toHaveAttribute('aria-keyshortcuts', 'S')
    expect(nao).toHaveTextContent('NãoN')
    expect(nao).toHaveAttribute('aria-keyshortcuts', 'N')
  })
})
