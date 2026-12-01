import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { useTeclas } from '@/ui'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { MenuPrincipal, type AcaoMenu } from '.'
import rota from './rota'

const rpc = vi.hoisted(() => ({ autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

const DOZE = [
  'Suprimento',
  'Sangria',
  'Troca',
  'Devolução',
  'Identifica cliente',
  'Crédito do cliente',
  'Observação no cupom',
  'Nova venda',
  'Trocar de venda',
  'Alterar valor do item',
  'Cancelar cupom',
  'Configurações',
]

function sessao(permissoes: string[] = ['caixa.vender']) {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes })
}

function Venda({ aoEscolher, desativadas, escDaVenda }: { aoEscolher: (a: AcaoMenu, e?: { token: string | null }) => void; desativadas?: AcaoMenu[]; escDaVenda: () => void }) {
  const [aberto, setAberto] = useState(true)
  useTeclas({ Esc: escDaVenda, F7: escDaVenda })
  return (
    <>
      <input aria-label="Buscar produto" />
      <MenuPrincipal aberta={aberto} aoFechar={() => setAberto(false)} aoEscolher={aoEscolher} desativadas={desativadas} />
    </>
  )
}

function montar(desativadas?: AcaoMenu[]) {
  const fns = { aoEscolher: vi.fn(), escDaVenda: vi.fn() }
  const r = renderComRoteador(<Venda {...fns} desativadas={desativadas} />, { url: '/caixa' })
  const menu = () => screen.getByRole('menu', { name: 'Menu principal' })
  const item = (nome: string) => within(menu()).getByRole('menuitem', { name: new RegExp(`^${nome}`) })
  return { ...r, ...fns, menu, item }
}

describe('D11 · Menu principal', () => {
  beforeEach(() => {
    sessao()
    rpc.autorizadores.mockReset()
    rpc.autorizar.mockReset()
  })
  afterEach(() => reiniciarSessaoTeste())

  it('rota de desenvolvimento: D11 em /caixa/menu', () => {
    expect(rota).toMatchObject({ codigo: 'D11', app: 'caixa', caminho: 'menu', permissao: 'caixa.vender' })
  })

  it('VE-07 · menu com os 12 itens da especificação, nessa ordem; título com F11 e Esc', () => {
    const t = montar()
    expect(screen.getByRole('dialog', { name: 'Menu principal' })).toBeInTheDocument()
    expect(within(t.menu()).getAllByRole('menuitem').map((b) => b.textContent?.replace(/F\d+$|Senha do supervisor$/, '').trim())).toEqual(DOZE)
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveTextContent('Esc')
    // fora do menu: nada de Supervisor, Consulta preço, Receber do cliente, abrir gaveta
    expect(t.menu()).not.toHaveTextContent(/Supervisor$|Consulta pre|Receber|gaveta/)
  })

  it('VE-07 · ↑ ↓ Home End movem e Enter escolhe; o primeiro já vem com o foco', () => {
    const t = montar()
    expect(t.item('Suprimento')).toHaveFocus()
    fireEvent.keyDown(t.item('Suprimento'), { key: 'ArrowDown' })
    expect(t.item('Sangria')).toHaveFocus()
    expect(t.item('Sangria')).toHaveClass('selecionado')
    fireEvent.keyDown(t.item('Sangria'), { key: 'End' })
    expect(t.item('Configurações')).toHaveFocus()
    fireEvent.keyDown(t.item('Configurações'), { key: 'ArrowDown' })
    expect(t.item('Suprimento')).toHaveFocus() // volta ao começo
    fireEvent.keyDown(t.item('Suprimento'), { key: 'ArrowUp' })
    expect(t.item('Configurações')).toHaveFocus()
    fireEvent.keyDown(t.item('Configurações'), { key: 'Home' })
    fireEvent.keyDown(t.item('Suprimento'), { key: 'ArrowDown' })
    fireEvent.click(document.activeElement as HTMLElement) // Enter no botão em foco = clique
    expect(t.aoEscolher).toHaveBeenCalledWith('sangria')
  })

  it('VE-07 · as teclas mostradas escolhem com o menu aberto; o F7 da venda não dispara', () => {
    const t = montar()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F7' })
    expect(t.aoEscolher).toHaveBeenCalledWith('nova_venda')
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F10' })
    expect(t.aoEscolher).toHaveBeenLastCalledWith('alterar_valor')
    expect(t.escDaVenda).not.toHaveBeenCalled()
  })

  it('VE-01 · Esc fecha e volta (sem disparar o Esc da venda); F11 também fecha', () => {
    const t = montar()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(t.escDaVenda).not.toHaveBeenCalled()
    t.unmount()
    montar()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F11' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('item desativado aparece apagado, não responde e as setas pulam', () => {
    const t = montar(['cancelar_cupom', 'trocar_venda'])
    expect(t.item('Cancelar cupom')).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(t.item('Cancelar cupom'))
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F6' })
    expect(t.aoEscolher).not.toHaveBeenCalled()
    act(() => t.item('Nova venda').focus())
    fireEvent.keyDown(t.item('Nova venda'), { key: 'ArrowDown' })
    expect(t.item('Alterar valor do item')).toHaveFocus()
  })

  it('VE-07 · Configurações pede a senha do supervisor e devolve o token', async () => {
    rpc.autorizadores.mockResolvedValue([{ id: 'u-carla', nome: 'Carla Menezes', perfil: 'Supervisor de caixa' }])
    rpc.autorizar.mockRejectedValueOnce(Object.assign(new (await import('@/lib/rpc')).ErroRpc('senha_incorreta', 'Senha incorreta')))
    rpc.autorizar.mockResolvedValueOnce('token-123')
    const t = montar()
    expect(t.item('Configurações')).toHaveTextContent('Senha do supervisor')
    fireEvent.click(t.item('Configurações'))
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(rpc.autorizadores).toHaveBeenCalledWith({ p_acao: 'caixa.configuracoes', p_loja_id: LOJA_PNZ.id })
    await within(senha).findByText('Carla Menezes')
    const campo = within(senha).getByLabelText(/Senha/)
    fireEvent.change(campo, { target: { value: '0000' } })
    fireEvent.submit(campo.closest('form')!)
    expect(await within(senha).findByText('Senha incorreta')).toBeInTheDocument()
    expect(t.aoEscolher).not.toHaveBeenCalled()
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.submit(within(senha).getByLabelText(/Senha/).closest('form')!)
    await waitFor(() => expect(t.aoEscolher).toHaveBeenCalledWith('configuracoes', { token: 'token-123' }))
    expect(rpc.autorizar).toHaveBeenLastCalledWith({ p_acao: 'caixa.configuracoes', p_autorizador_id: 'u-carla', p_senha: '1234', p_motivo: 'Configurações do caixa' })
  })

  it('Configurações: Esc na senha volta ao menu', async () => {
    rpc.autorizadores.mockResolvedValue([])
    const t = montar()
    fireEvent.click(t.item('Configurações'))
    await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Menu principal' })).toBeInTheDocument()
  })

  it('Configurações: quem tem caixa.configuracoes passa direto, sem senha', () => {
    sessao(['caixa.vender', 'caixa.configuracoes'])
    const t = montar()
    expect(t.item('Configurações')).not.toHaveTextContent('Senha do supervisor')
    fireEvent.click(t.item('Configurações'))
    expect(t.aoEscolher).toHaveBeenCalledWith('configuracoes', { token: null })
    expect(rpc.autorizar).not.toHaveBeenCalled()
  })
})
