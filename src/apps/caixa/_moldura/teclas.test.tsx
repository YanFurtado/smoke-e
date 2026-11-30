import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import {
  ProvedorTeclas,
  RegistroDeTeclas,
  useCamadaDeTeclas,
  useTeclasDaTela,
  useTeclasDoRodape,
  type TeclaDaTela,
} from './teclas'

function tecla(key: string, extra: KeyboardEventInit = {}) {
  return new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })
}

describe('VE-01 · registro de teclas', () => {
  it('F1 a F11 nunca chegam ao navegador; F12 fica livre se ninguém declarar', () => {
    const r = new RegistroDeTeclas()
    for (let i = 1; i <= 11; i++) {
      const e = tecla(`F${i}`)
      r.tratar(e)
      expect(e.defaultPrevented, `F${i}`).toBe(true)
    }
    const f12 = tecla('F12')
    r.tratar(f12)
    expect(f12.defaultPrevented).toBe(false)
  })

  it('dispara a tecla da tela; desativada, segurada ou com Ctrl/Alt não dispara', () => {
    const r = new RegistroDeTeclas()
    const f3 = vi.fn()
    const f6 = vi.fn()
    r.registrarTela(() => [
      { tecla: 'F3', rotulo: 'Pagamento', acao: f3 },
      { tecla: 'F6', rotulo: 'Cancelar cupom', acao: f6, desativada: true },
    ])
    expect(r.tratar(tecla('F3'))).toBe(true)
    r.tratar(tecla('F3', { repeat: true }))
    r.tratar(tecla('F3', { ctrlKey: true }))
    r.tratar(tecla('F3', { altKey: true }))
    r.tratar(tecla('F6'))
    expect(f3).toHaveBeenCalledTimes(1)
    expect(f6).not.toHaveBeenCalled()
  })

  it('janela modal segura as teclas da tela; Esc vai para a janela de cima', () => {
    const r = new RegistroDeTeclas()
    const f1 = vi.fn()
    const escTela = vi.fn()
    r.registrarTela(() => [
      { tecla: 'F1', acao: f1 },
      { tecla: 'Escape', acao: escTela },
    ])
    const fecharA = vi.fn()
    const fecharB = vi.fn()
    const a = r.empilharCamada(() => ({ Escape: fecharA }), true)
    const b = r.empilharCamada(() => ({ Escape: fecharB }), true)

    const e = tecla('F1')
    r.tratar(e)
    expect(e.defaultPrevented).toBe(true)
    expect(f1).not.toHaveBeenCalled()

    r.tratar(tecla('Escape'))
    expect(fecharB).toHaveBeenCalledTimes(1)
    expect(fecharA).not.toHaveBeenCalled()
    r.removerCamada(b)
    r.tratar(tecla('Escape'))
    expect(fecharA).toHaveBeenCalledTimes(1)
    r.removerCamada(a)
    r.tratar(tecla('Escape'))
    expect(escTela).toHaveBeenCalledTimes(1)
    expect(r.acionar('F1')).toBe(true)
  })

  it('camada não modal só pega o que declarou; o resto desce para a tela', () => {
    const r = new RegistroDeTeclas()
    const f1 = vi.fn()
    const fecharLista = vi.fn()
    r.registrarTela(() => [{ tecla: 'F1', acao: f1 }])
    r.empilharCamada(() => ({ Escape: fecharLista }), false)
    r.tratar(tecla('F1'))
    r.tratar(tecla('Escape'))
    expect(f1).toHaveBeenCalledTimes(1)
    expect(fecharLista).toHaveBeenCalledTimes(1)
  })

  it('S e s são a mesma tecla; Esc sem dono chama a volta da moldura', () => {
    const r = new RegistroDeTeclas()
    const sim = vi.fn()
    const id = r.empilharCamada(() => ({ s: sim }), true)
    r.tratar(tecla('S'))
    r.tratar(tecla('s'))
    expect(sim).toHaveBeenCalledTimes(2)
    r.removerCamada(id)

    const voltar = vi.fn(() => true)
    r.escSemDono = voltar
    const esc = tecla('Escape')
    r.tratar(esc)
    expect(voltar).toHaveBeenCalledTimes(1)
    expect(esc.defaultPrevented).toBe(true)
  })

  it('rodapé mostra as teclas com rótulo na ordem declarada e acompanha a tela', () => {
    function Rodape() {
      const { teclas, acionar } = useTeclasDoRodape()
      return (
        <ul>
          {teclas.map((t) => (
            <li key={t.tecla}>
              <button onClick={() => acionar(t.tecla)} disabled={t.desativada}>
                {t.tecla} {t.rotulo}
              </button>
            </li>
          ))}
        </ul>
      )
    }
    const acaoF7 = vi.fn()
    function Tela() {
      const [vazia, setVazia] = useState(true)
      const teclas: TeclaDaTela[] = [
        { tecla: 'F1', rotulo: 'Cliente', acao: () => {} },
        { tecla: 'F7', rotulo: 'Nova venda', acao: acaoF7, desativada: vazia },
        { tecla: 'F9', acao: () => {} },
      ]
      useTeclasDaTela(teclas)
      return <button onClick={() => setVazia(false)}>lançar</button>
    }
    function Teste() {
      const [tela, setTela] = useState(true)
      return (
        <ProvedorTeclas>
          {tela && <Tela />}
          <button onClick={() => setTela(false)}>sair</button>
          <Rodape />
        </ProvedorTeclas>
      )
    }
    render(<Teste />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['F1 Cliente', 'F7 Nova venda'])
    expect(screen.getByRole('button', { name: 'F7 Nova venda' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'lançar' }))
    expect(screen.getByRole('button', { name: 'F7 Nova venda' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'F7 Nova venda' }))
    expect(acaoF7).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(tecla('F7'))
    })
    expect(acaoF7).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'sair' }))
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('a janela que abre por último fica por cima e sai ao fechar', () => {
    const fechar = vi.fn()
    function Janela({ nome, aoFechar }: { nome: string; aoFechar: () => void }) {
      useCamadaDeTeclas({ Escape: aoFechar })
      return <p>{nome}</p>
    }
    function Teste() {
      const [aberta, setAberta] = useState(false)
      return (
        <ProvedorTeclas>
          <Janela nome="A" aoFechar={fechar} />
          {aberta && <Janela nome="B" aoFechar={() => setAberta(false)} />}
          <button onClick={() => setAberta(true)}>abrir</button>
        </ProvedorTeclas>
      )
    }
    render(<Teste />)
    fireEvent.click(screen.getByRole('button', { name: 'abrir' }))
    expect(screen.getByText('B')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByText('B')).not.toBeInTheDocument()
    expect(fechar).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(fechar).toHaveBeenCalledTimes(1)
  })
})
