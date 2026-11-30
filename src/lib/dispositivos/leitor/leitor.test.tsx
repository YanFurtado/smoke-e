import { act, fireEvent, render, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DetectorLeitor } from './detector'
import { focarComTextoSelecionado, useLeitorCodigo, type LeituraCodigo } from './use-leitor-codigo'

/** Relógio controlado: cada tecla anda `passo` ms. */
function relogio(inicio = 1000) {
  let t = inicio
  return {
    agora: () => t,
    andar: (ms: number) => {
      t += ms
    },
  }
}

describe('DV-03 · detector do leitor USB', () => {
  it('rajada rápida terminada em Enter é leitura', () => {
    const d = new DetectorLeitor()
    let t = 0
    let lido: string | null = null
    for (const ch of '7891234567895') lido = d.tecla(ch, (t += 8))
    expect(lido).toBeNull()
    expect(d.tecla('Enter', (t += 8))).toBe('7891234567895')
  })

  it('digitação humana (devagar) não é leitura', () => {
    const d = new DetectorLeitor()
    let t = 0
    for (const ch of '7891234567895') d.tecla(ch, (t += 150))
    expect(d.tecla('Enter', (t += 150))).toBeNull()
  })

  it('código curto não é leitura; EAN-8 é', () => {
    const d = new DetectorLeitor()
    let t = 0
    for (const ch of '12345') d.tecla(ch, (t += 5))
    expect(d.tecla('Enter', (t += 5))).toBeNull()
    for (const ch of '96385074') d.tecla(ch, (t += 5))
    expect(d.tecla('Enter', (t += 5))).toBe('96385074')
  })

  it('pausa no meio recomeça a rajada; Shift não quebra; tecla especial e atalho quebram', () => {
    const d = new DetectorLeitor()
    let t = 0
    for (const ch of 'abc') d.tecla(ch, (t += 5))
    t += 500 // pausa
    for (const ch of '123456') d.tecla(ch, (t += 5))
    expect(d.tecla('Enter', (t += 5))).toBe('123456')

    for (const ch of 'AB') {
      d.tecla('Shift', (t += 5))
      d.tecla(ch, (t += 5))
    }
    for (const ch of '1234') d.tecla(ch, (t += 5))
    expect(d.tecla('Enter', (t += 5))).toBe('AB1234')

    for (const ch of '123') d.tecla(ch, (t += 5))
    d.tecla('ArrowDown', (t += 5))
    for (const ch of '456') d.tecla(ch, (t += 5))
    expect(d.tecla('Enter', (t += 5))).toBeNull()

    for (const ch of '123456') d.tecla(ch, (t += 5), ch === '4')
    expect(d.tecla('Enter', (t += 5))).toBeNull()
  })

  it('aceita Tab como terminador quando configurado', () => {
    const d = new DetectorLeitor({ terminadores: ['Tab'] })
    let t = 0
    for (const ch of '123456') d.tecla(ch, (t += 5))
    expect(d.tecla('Tab', (t += 5))).toBe('123456')
  })
})

describe('DV-03 · useLeitorCodigo', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** Simula o leitor: teclas no elemento em foco, como o navegador faria, uma a cada 8 ms. */
  function bipar(codigo: string, r: ReturnType<typeof relogio>, alvo: Element = document.activeElement ?? document.body) {
    for (const ch of codigo) {
      r.andar(8)
      const e = fireEvent.keyDown(alvo, { key: ch })
      // o navegador põe o caractere no campo (substituindo a seleção, se houver)
      if (e && (alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement)) {
        const ini = alvo.selectionStart ?? alvo.value.length
        const fim = alvo.selectionEnd ?? alvo.value.length
        alvo.value = alvo.value.slice(0, ini) + ch + alvo.value.slice(fim)
        alvo.setSelectionRange(ini + 1, ini + 1)
      }
    }
    r.andar(8)
    return fireEvent.keyDown(alvo, { key: 'Enter' })
  }

  it('lança pelo código fora de campo de texto e segura o Enter', () => {
    const r = relogio()
    const aoLer = vi.fn()
    renderHook(() => useLeitorCodigo(aoLer, { relogio: r.agora }))
    const naoCancelado = bipar('7891234567895', r, document.body)
    expect(aoLer).toHaveBeenCalledWith({ codigo: '7891234567895', campo: null, restoNoCampo: '' })
    expect(naoCancelado).toBe(false) // preventDefault: o Enter não vai para o resto da tela
  })

  it('depois do erro (texto selecionado na busca), a leitura seguinte substitui o texto e a busca fica limpa', () => {
    const r = relogio()
    const lidos: LeituraCodigo[] = []
    const enterDaBusca = vi.fn()

    function Busca() {
      const [texto, setTexto] = useState('seda zomo')
      useLeitorCodigo((l) => lidos.push(l), { relogio: r.agora })
      return (
        <input
          aria-label="busca"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && enterDaBusca()}
        />
      )
    }
    const { getByLabelText } = render(<Busca />)
    const campo = getByLabelText('busca') as HTMLInputElement

    act(() => focarComTextoSelecionado(campo)) // o que a tela faz no Esc depois da mensagem de erro
    expect(campo.selectionStart).toBe(0)
    expect(campo.selectionEnd).toBe('seda zomo'.length)

    act(() => {
      bipar('7891234567895', r, campo)
    })
    expect(lidos).toHaveLength(1)
    expect(lidos[0].codigo).toBe('7891234567895')
    expect(lidos[0].campo).toBe(campo)
    expect(lidos[0].restoNoCampo).toBe('') // o texto antigo foi substituído pela leitura
    expect(campo.value).toBe('') // e o código saiu do campo
    expect(enterDaBusca).not.toHaveBeenCalled() // a busca não lança de novo
  })

  it('sem seleção, o que estava digitado volta em restoNoCampo (ex.: "2*")', () => {
    const r = relogio()
    const aoLer = vi.fn()
    renderHook(() => useLeitorCodigo(aoLer, { relogio: r.agora }))
    const campo = document.createElement('input')
    document.body.appendChild(campo)
    campo.value = '2*'
    campo.focus()
    campo.setSelectionRange(2, 2)
    r.andar(1000)
    bipar('7891234567895', r, campo)
    expect(aoLer).toHaveBeenCalledWith({ codigo: '7891234567895', campo, restoNoCampo: '2*' })
    expect(campo.value).toBe('2*')
  })

  it('desligado não intercepta; ignorar deixa o campo cuidar do Enter', () => {
    const r = relogio()
    const aoLer = vi.fn()
    const { rerender } = renderHook(({ ativo }) => useLeitorCodigo(aoLer, { relogio: r.agora, ativo }), {
      initialProps: { ativo: false },
    })
    expect(bipar('7891234567895', r, document.body)).toBe(true)
    expect(aoLer).not.toHaveBeenCalled()

    rerender({ ativo: true })
    const ignorado = renderHook(() =>
      useLeitorCodigo(vi.fn(), { relogio: r.agora, ignorar: (el) => el?.id === 'proprio' }),
    )
    ignorado.unmount()
    expect(bipar('7891234567895', r, document.body)).toBe(false)
    expect(aoLer).toHaveBeenCalledTimes(1)
  })

  it('ignorar: a leitura num campo marcado segue para o Enter do campo', () => {
    const r = relogio()
    const aoLer = vi.fn()
    renderHook(() => useLeitorCodigo(aoLer, { relogio: r.agora, ignorar: (el) => el?.id === 'proprio' }))
    const campo = document.createElement('input')
    campo.id = 'proprio'
    document.body.appendChild(campo)
    campo.focus()
    expect(bipar('7891234567895', r, campo)).toBe(true)
    expect(aoLer).not.toHaveBeenCalled()
    expect(campo.value).toBe('7891234567895')
  })
})
