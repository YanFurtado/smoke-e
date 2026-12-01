import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH17 } from './fonte'
import { CONTAS_EXEMPLO, criarFonteMemoriaH17, type FonteMemoriaH17, type OpcoesMemoriaH17 } from './memoria'
import { ajustarAoTipo, formVazio, TIPOS, validar } from './regras'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH17

async function abrir(o: OpcoesMemoriaH17 = {}) {
  definirSessaoTeste({ permissoes: ['host.acessar', 'config.formas_pagamento'], agoraServidor: '2026-11-30T10:00:00-03:00' })
  fonte = criarFonteMemoriaH17(o)
  usarFonteH17(fonte)
  renderComRoteador(<Tela />, { url: '/host/formas-de-pagamento' })
  await screen.findByRole('grid', { name: 'Formas de pagamento' })
}

const linha = (nome: string) => screen.getAllByRole('row').find((r) => within(r).queryAllByText(nome, { exact: true }).length > 0)!
const janela = () => screen.getByRole('dialog', { name: /forma de pagamento/ })

afterEach(() => usarFonteH17())

describe('RT-03 · H17 Formas de pagamento', () => {
  it('RT-03 · rota /host/formas-de-pagamento com config.formas_pagamento', () => {
    expect(rota).toMatchObject({ codigo: 'H17', app: 'host', caminho: 'formas-de-pagamento', permissao: 'config.formas_pagamento' })
  })

  it('RT-03 · lista com tipo, nome, maquininha ou conta, taxa, recebe em, troco, parcelamento e Ativa', async () => {
    await abrir()
    const crp = linha('Crédito parcelado')
    expect(within(crp).getByText('Maquininha Terminal 01')).toBeInTheDocument()
    expect(within(crp).getByText('4,59%')).toBeInTheDocument()
    expect(within(crp).getByText('30 dias')).toBeInTheDocument()
    expect(within(crp).getByText('Até 3x')).toBeInTheDocument()
    expect(within(linha('Dinheiro')).getByText('Caixa da loja')).toBeInTheDocument()
    expect(within(linha('Dinheiro')).getByText('Sim')).toBeInTheDocument()
    expect(within(linha('Vale-presente')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })

  it('RT-03 · PRAZO e Crédito do cliente ficam fixas, fora da lista editável; sem boleto e carnê', async () => {
    await abrir()
    const fixas = screen.getByRole('table', { name: 'Formas fixas do sistema' })
    expect(within(fixas).getByText('PRAZO')).toBeInTheDocument()
    expect(within(fixas).getByText('Crédito do cliente')).toBeInTheDocument()
    expect(within(screen.getByRole('grid', { name: 'Formas de pagamento' })).queryByText('PRAZO')).toBeNull()
    expect(TIPOS.map((t) => t.rotulo)).toEqual(['Crédito', 'Débito', 'PIX', 'Dinheiro', 'Vale', 'Outro'])
  })

  it('RT-03 · tipo ajusta o resto: Crédito liga parcelamento e 30 dias; Dinheiro troco e caixa; Débito 1 dia', () => {
    const base = formVazio(CONTAS_EXEMPLO)
    expect(base).toMatchObject({ tipo: 'credito', parcelar: true, recebe: 30, troco: false })
    expect(ajustarAoTipo(base, 'dinheiro', CONTAS_EXEMPLO)).toMatchObject({ troco: true, recebe: 0, parcelar: false, destino: 'conta:ct-caixa' })
    expect(ajustarAoTipo(base, 'debito', CONTAS_EXEMPLO)).toMatchObject({ recebe: 1, parcelar: false })
    expect(ajustarAoTipo(base, 'pix', CONTAS_EXEMPLO)).toMatchObject({ recebe: 0, destino: 'conta:ct-pix' })
  })

  it('RT-03 · validações: nome, maquininha ou conta em Crédito/Débito/PIX, taxa 0-30%, nome + conta sem repetir', async () => {
    await abrir()
    const f = { ...formVazio(CONTAS_EXEMPLO), taxa: '30,5' }
    expect(validar(f, [], null)).toEqual({
      nome: 'Informe o nome no caixa',
      destino: 'Crédito, Débito e PIX pedem a maquininha ou a conta',
      taxa: 'Taxa numérica entre 0 e 30%',
    })
    const formas = await fonte.formas('loja-pnz')
    expect(validar({ ...f, taxa: '1', nome: 'dinheiro', destino: 'conta:ct-caixa' }, formas, null).nome).toBe('Já existe forma com esse nome e conta')
    expect(validar({ ...f, taxa: '1', nome: 'Dinheiro', destino: 'conta:ct-banco' }, formas, null)).toEqual({})
    expect(validar({ ...f, taxa: 'abc', nome: 'X', destino: 'maq:M1' }, formas, null).taxa).toBe('Taxa numérica entre 0 e 30%')
  })

  it('RT-03 · Adicionar: grava pela RPC e a forma entra com "Nova"', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    const j = janela()
    fireEvent.change(within(j).getByLabelText('Nome no caixa'), { target: { value: 'Crédito Terminal 02' } })
    fireEvent.change(within(j).getByLabelText('Maquininha ou conta'), { target: { value: 'maq:Maquininha Terminal 01' } })
    fireEvent.change(within(j).getByLabelText('Taxa'), { target: { value: '3,49' } })
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(await screen.findByText('Crédito Terminal 02 adicionada')).toBeInTheDocument()
    expect(fonte.chamadas[0]).toMatchObject({
      id: null,
      dados: { tipo: 'credito', nome: 'Crédito Terminal 02', maquininha: 'Maquininha Terminal 01', conta_id: null, taxa_pct: 3.49, recebe_em_dias: 30, permite_parcelar: true, max_parcelas: 3, ativa: true },
    })
    expect(within(linha('Crédito Terminal 02')).getByText('Nova')).toBeInTheDocument()
  })

  it('RT-03 · editar com duplo clique e recusa do banco no campo', async () => {
    await abrir()
    fireEvent.doubleClick(linha('Débito'))
    const j = screen.getByRole('dialog', { name: 'Editar forma de pagamento · Débito' })
    fonte.salvar = async () => {
      throw Object.assign(new (await import('@/lib/rpc')).ErroRpc('taxa_invalida', 'Taxa entre 0 e 30%'))
    }
    fireEvent.click(within(j).getByRole('button', { name: /Salvar/ }))
    expect(await within(j).findByText('Taxa entre 0 e 30%')).toBeInTheDocument()
  })

  it('RT-03 · Ativa mostra/esconde no caixa (só o campo ativa vai para a RPC)', async () => {
    await abrir()
    fireEvent.click(within(linha('PIX')).getByRole('switch'))
    expect(await screen.findByText('PIX não aparece mais no caixa')).toBeInTheDocument()
    expect(fonte.chamadas[0]).toMatchObject({ id: 'fp-pix', dados: { ativa: false } })
    expect(fonte.estado.formas.find((f) => f.id === 'fp-pix')!.ativa).toBe(false)
  })

  it('RT-03 · sem a permissão pede a senha do administrador e grava com o token', async () => {
    await abrir({ pedeSenha: true })
    fireEvent.click(within(linha('PIX')).getByRole('switch'))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    await screen.findByText('PIX não aparece mais no caixa')
    await waitFor(() => expect(fonte.chamadas.at(-1)?.token).toMatch(/^tok-/))
  })
})
