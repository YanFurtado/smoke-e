import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, useAutorizacao, type FonteAutorizacao, type UsoAutorizacao } from './autorizacao'

function fonteFalsa(senhaCerta = '1234') {
  const tokens: string[] = []
  const f: FonteAutorizacao & { chamadas: string[] } = {
    chamadas: [],
    autorizadores: vi.fn(async () => [{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }]),
    autorizar: vi.fn(async (acao: string, _id: string, senha: string) => {
      f.chamadas.push(acao)
      if (senha !== senhaCerta) throw new ErroRpc('senha_incorreta', 'Senha incorreta')
      const t = `tok-${tokens.length + 1}`
      tokens.push(t)
      return t
    }),
  }
  return f
}

let uso: UsoAutorizacao
function Teste({ fonte }: { fonte: FonteAutorizacao }) {
  uso = useAutorizacao({ fonte })
  return <>{uso.janela}</>
}

/** RPC falsa: sem token pede senha; com token grava. */
function rpcQuePedeSenha(codigo = 'senha_supervisor', detalhe = 'venda.cancelar_finalizada') {
  return vi.fn(async (token: string | null) => {
    if (!token) throw new ErroRpc(codigo, 'Esta função pede a senha do supervisor', detalhe)
    return `gravado com ${token}`
  })
}

describe('RT-04 · sessão · useAutorizacao (senha de quem tem a permissão)', () => {
  it('RT-04 · quem tem a permissão passa direto, sem janela', async () => {
    const f = fonteFalsa()
    render(<Teste fonte={f} />)
    const gravar = vi.fn(async (t: string | null) => `ok ${t}`)
    await expect(uso.executar('caixa.sangria', 'Sangria', gravar)).resolves.toBe('ok null')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(f.autorizar).not.toHaveBeenCalled()
  })

  it('RT-04 · sem a permissão: senha errada fica na janela, certa repete a gravação com o token', async () => {
    const f = fonteFalsa()
    render(<Teste fonte={f} />)
    const gravar = rpcQuePedeSenha()
    let resultado: Promise<string>
    act(() => {
      resultado = uso.executar('x.y', 'Cancelar o DAV 120', gravar)
    })
    const j = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(j).getByText('Cancelar o DAV 120')).toBeInTheDocument()
    expect(f.autorizadores).toHaveBeenCalledWith('venda.cancelar_finalizada', undefined)
    fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: '0' } })
    fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
    expect(await within(j).findByText('Senha incorreta')).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
    await expect(resultado!).resolves.toBe('gravado com tok-1')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('RT-04 · senha do administrador muda o título', async () => {
    render(<Teste fonte={fonteFalsa()} />)
    act(() => {
      void uso.executar('a.b', 'Desfazer baixa', rpcQuePedeSenha('senha_administrador', 'financeiro.desfazer_baixa')).catch(() => null)
    })
    expect(await screen.findByRole('dialog', { name: 'Senha do administrador' })).toBeInTheDocument()
  })

  it('RT-04 · Esc rejeita com "cancelado" e não grava', async () => {
    render(<Teste fonte={fonteFalsa()} />)
    const gravar = rpcQuePedeSenha()
    let erro: unknown
    act(() => {
      void uso.executar('a.b', 'Motivo', gravar).catch((e) => (erro = e))
    })
    const j = await screen.findByRole('dialog')
    fireEvent.keyDown(j, { key: 'Escape' })
    await waitFor(() => expect(autorizacaoCancelada(erro)).toBe(true))
    expect(gravar).toHaveBeenCalledTimes(1)
  })

  it('RT-04 · lote: uma senha, um token novo por RPC, esquecida no fim', async () => {
    const f = fonteFalsa()
    render(<Teste fonte={f} />)
    const g1 = rpcQuePedeSenha()
    const g2 = rpcQuePedeSenha()
    let fim: Promise<unknown>
    act(() => {
      fim = uso.lote(async () => [await uso.executar('a.b', 'Um', g1), await uso.executar('a.b', 'Dois', g2)])
    })
    const j = await screen.findByRole('dialog')
    fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
    await expect(fim!).resolves.toEqual(['gravado com tok-1', 'gravado com tok-2'])
    expect(g2).toHaveBeenCalledTimes(1)
    // fora do lote, volta a tentar sem token
    const g3 = vi.fn(async (t: string | null) => t)
    await expect(uso.executar('a.b', 'Três', g3)).resolves.toBeNull()
  })

  it('RT-04 · fora de lote, dois executar seguidos pedem a senha duas vezes (a senha não fica guardada)', async () => {
    const f = fonteFalsa()
    render(<Teste fonte={f} />)
    const digitar = async () => {
      const j = await screen.findByRole('dialog')
      fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
      fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    const g1 = rpcQuePedeSenha()
    const g2 = rpcQuePedeSenha()
    let r1: Promise<string>
    act(() => {
      r1 = uso.executar('a.b', 'Um', g1)
    })
    await digitar()
    await expect(r1!).resolves.toBe('gravado com tok-1')
    let r2: Promise<string>
    act(() => {
      r2 = uso.executar('a.b', 'Dois', g2)
    })
    // a segunda não reaproveita a senha: abre a janela de novo e só grava com o token novo
    await digitar()
    await expect(r2!).resolves.toBe('gravado com tok-2')
    expect(f.autorizar).toHaveBeenCalledTimes(2)
    expect(g2).toHaveBeenCalledTimes(2)
  })

  it('RT-04 · lote: o token das RPCs seguintes sai com a permissão do detail da recusa, não com a do chamador', async () => {
    const f = fonteFalsa()
    render(<Teste fonte={f} />)
    let fim: Promise<unknown>
    act(() => {
      fim = uso.lote(async () => [
        await uso.executar('x.y', 'Um', rpcQuePedeSenha('senha_supervisor', 'venda.cancelar_finalizada')),
        await uso.executar('x.y', 'Dois', rpcQuePedeSenha('senha_supervisor', 'venda.cancelar_finalizada')),
      ])
    })
    const j = await screen.findByRole('dialog')
    fireEvent.change(within(j).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Autorizar/ }))
    await fim!
    expect(f.chamadas).toEqual(['venda.cancelar_finalizada', 'venda.cancelar_finalizada'])
  })

  it('RT-04 · erro que não é de senha sobe sem janela', async () => {
    render(<Teste fonte={fonteFalsa()} />)
    await expect(uso.executar('a.b', 'M', async () => { throw new ErroRpc('caixa_fechado', 'Caixa fechado') })).rejects.toMatchObject({ codigo: 'caixa_fechado' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
