import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH22 } from './fonte'
import { AGORA_EXEMPLO, criarFonteMemoriaH22, dadosExemplo, type FonteMemoriaH22, type OpcoesMemoriaH22 } from './memoria'
import {
  CARTOES,
  chavePixValida,
  cpfValido,
  cnpjValido,
  formDe,
  formVazio,
  linhasDoCartao,
  montarConfig,
  normalizarChavePix,
  PENDENCIAS_TERCEIROS,
  quandoCurto,
  situacaoEsperada,
  validar,
} from './regras'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH22

async function abrir(o: OpcoesMemoriaH22 = {}) {
  definirSessaoTeste({ permissoes: ['host.acessar', 'integracoes.editar'] })
  fonte = criarFonteMemoriaH22(o)
  usarFonteH22(fonte)
  renderComRoteador(<Tela />, { url: '/host/integracoes' })
  await screen.findByRole('article', { name: 'PIX' })
}

const cartao = (nome: string) => screen.getByRole('article', { name: nome })
const chamadas = (nome: string) => fonte.chamadas.filter((c) => c.nome === nome)
const configurar = (nome: string) => fireEvent.click(within(cartao(nome)).getByRole('button', { name: `Configurar ${nome}` }))

afterEach(() => usarFonteH22())

describe('RT-05 · H22 Integrações', () => {
  it('RT-05 · rota /host/integracoes com integracoes.editar', () => {
    expect(rota).toMatchObject({ codigo: 'H22', app: 'host', caminho: 'integracoes', permissao: 'integracoes.editar' })
  })

  it('RT-05 · seis cartões com a situação de cada um e as opções gravadas', async () => {
    await abrir()
    expect(screen.getAllByRole('article')).toHaveLength(6)
    const f = cartao('Central do fornecedor')
    expect(within(f).getByText('Configurada')).toBeInTheDocument()
    expect(within(f).getByText('compras@smokehouse.com.br')).toBeInTheDocument()
    expect(within(f).getByText('Pedido automático no mínimo').nextSibling).toHaveTextContent('Ligado')
    expect(within(cartao('Central do cliente')).getAllByText('Ligado')).toHaveLength(2)
    const p = cartao('PIX')
    expect(within(p).getByText('CNPJ')).toBeInTheDocument()
    expect(within(p).getByText('Conta PIX')).toBeInTheDocument()
    const c = cartao('Envio para a contabilidade')
    expect(within(c).getByText('Falta configurar')).toBeInTheDocument()
    expect(within(c).getByText('5 de cada mês')).toBeInTheDocument()
    expect(within(c).getAllByText('a informar').length).toBeGreaterThan(0)
    const b = cartao('Backup na nuvem')
    expect(within(b).getByText('03:00')).toBeInTheDocument()
    expect(within(b).getByText('7')).toBeInTheDocument()
    expect(within(b).getByText('hoje 03:00')).toBeInTheDocument()
  })

  it('RT-05 · MD-e aguarda a integração fiscal e não configura', async () => {
    await abrir()
    const m = cartao('Notas fiscais (MD-e)')
    expect(within(m).getByText('Aguarda integração fiscal')).toBeInTheDocument()
    expect(within(m).getByText('Importação e manifestação das notas de compra')).toBeInTheDocument()
    expect(within(m).getByRole('button', { name: /Configurar/ })).toBeDisabled()
  })

  it('RT-05 · Configurar a contabilidade muda a situação do cartão para Configurada', async () => {
    await abrir()
    configurar('Envio para a contabilidade')
    const j = await screen.findByRole('dialog', { name: 'Envio para a contabilidade · Configurar' })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(within(j).getByText('Informe o e-mail do contador')).toBeInTheDocument()
    expect(chamadas('salvar')).toHaveLength(0)
    fireEvent.change(within(j).getByLabelText('E-mail do contador'), { target: { value: 'contador@exemplo.com.br' } })
    fireEvent.change(within(j).getByLabelText('Dia do envio'), { target: { value: '10' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Envio para a contabilidade: configurada')).toBeInTheDocument()
    expect(chamadas('salvar')[0].args).toEqual(['contabilidade', { email: 'contador@exemplo.com.br', dia: 10 }, null])
    const c = cartao('Envio para a contabilidade')
    expect(within(c).getByText('Configurada')).toBeInTheDocument()
    expect(within(c).getByText('contador@exemplo.com.br')).toBeInTheDocument()
    expect(within(c).getByText('10 de cada mês')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('RT-05 · Limpar pede confirmação: Não mantém, Sim grava {} e o cartão volta para Falta configurar', async () => {
    await abrir()
    configurar('Backup na nuvem')
    const j = await screen.findByRole('dialog', { name: 'Backup na nuvem · Configurar' })
    fireEvent.click(within(j).getByRole('button', { name: 'Limpar' }))
    const c = await screen.findByRole('dialog', { name: 'Limpar configuração' })
    expect(within(c).getByText('Limpar a configuração de Backup na nuvem?')).toBeInTheDocument()
    fireEvent.click(within(c).getByRole('button', { name: /Não/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Limpar configuração' })).toBeNull())
    expect(chamadas('salvar')).toHaveLength(0)
    expect(within(cartao('Backup na nuvem')).getByText('Configurada')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Backup na nuvem · Configurar' })).getByRole('button', { name: 'Limpar' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Limpar configuração' })).getByRole('button', { name: /Limpar/ }))
    await waitFor(() => expect(within(cartao('Backup na nuvem')).getByText('Falta configurar')).toBeInTheDocument())
    expect(chamadas('salvar')[0].args).toEqual(['backup_nuvem', {}, null])
  })

  it('RT-05 · PIX: chave conferida pelo tipo e conta escolhida entre as contas ativas (sem caixa)', async () => {
    await abrir()
    configurar('PIX')
    const j = await screen.findByRole('dialog', { name: 'PIX · Configurar' })
    const contas = within(within(j).getByLabelText('Conta que recebe')).getAllByRole('option').map((o) => o.textContent)
    expect(contas).toEqual(['Escolha a conta', 'Banco do Brasil', 'Conta PIX'])
    fireEvent.change(within(j).getByLabelText('Chave PIX'), { target: { value: '11222333000180' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(within(j).getByText('Chave PIX inválida para o tipo CNPJ')).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Tipo de chave'), { target: { value: 'email' } })
    fireEvent.change(within(j).getByLabelText('Chave PIX'), { target: { value: 'pix@smokehouse.com.br' } })
    fireEvent.change(within(j).getByLabelText('Conta que recebe'), { target: { value: 'conta-banco' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('PIX: configurada')).toBeInTheDocument()
    expect(chamadas('salvar')[0].args[1]).toEqual({ tipo_chave: 'email', chave: 'pix@smokehouse.com.br', conta_id: 'conta-banco' })
    expect(within(cartao('PIX')).getByText('E-mail')).toBeInTheDocument()
    expect(within(cartao('PIX')).getByText('Banco do Brasil')).toBeInTheDocument()
  })

  it('RT-05 · PIX grava a chave normalizada pelo tipo (e-mail em minúsculas, telefone E.164, CPF e chave aleatória)', async () => {
    const casos: [string, string, string][] = [
      ['email', '  Pix@SmokeHouse.COM.br ', 'pix@smokehouse.com.br'],
      ['telefone', '(87) 99999-1450', '+5587999991450'],
      ['cpf', '529.982.247-25', '52998224725'],
      ['aleatoria', '123E4567E89B12D3A456426614174000', '123e4567-e89b-12d3-a456-426614174000'],
    ]
    for (const [tipo, digitado, gravado] of casos) {
      await abrir()
      configurar('PIX')
      const j = await screen.findByRole('dialog', { name: 'PIX · Configurar' })
      fireEvent.change(within(j).getByLabelText('Tipo de chave'), { target: { value: tipo } })
      fireEvent.change(within(j).getByLabelText('Chave PIX'), { target: { value: digitado } })
      fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
      await screen.findByText('PIX: configurada')
      expect(chamadas('salvar')[0].args[1]).toMatchObject({ tipo_chave: tipo, chave: gravado, conta_id: 'conta-pix' })
      cleanup()
    }
  })

  it('RT-05 · backup na nuvem: horário e cópias com limites', async () => {
    await abrir()
    configurar('Backup na nuvem')
    const j = await screen.findByRole('dialog', { name: 'Backup na nuvem · Configurar' })
    fireEvent.change(within(j).getByLabelText('Horário'), { target: { value: '25:00' } })
    fireEvent.change(within(j).getByLabelText('Cópias guardadas'), { target: { value: '31' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(within(j).getByText('Horário no formato 03:00')).toBeInTheDocument()
    expect(within(j).getByText('De 1 a 30 cópias')).toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Horário'), { target: { value: '04:30' } })
    fireEvent.change(within(j).getByLabelText('Cópias guardadas'), { target: { value: '10' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Backup na nuvem: configurada')).toBeInTheDocument()
    expect(fonte.dados.integracoes.find((i) => i.tipo === 'backup_nuvem')?.configuracao).toEqual({ horario: '04:30', copias: 10 })
  })

  it('RT-05 · sem a permissão pede a senha do administrador e grava com o token', async () => {
    await abrir({ pedeSenha: true })
    configurar('Central do cliente')
    const j = await screen.findByRole('dialog', { name: 'Central do cliente · Configurar' })
    fireEvent.click(within(j).getByRole('switch', { name: 'Mostra as compras' }))
    fireEvent.click(within(j).getByRole('button', { name: 'Salvar' }))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Central do cliente: configurada')).toBeInTheDocument()
    expect(chamadas('salvar')).toHaveLength(2)
    expect(chamadas('salvar')[1].args[2]).toBe('tok-1')
    expect(fonte.dados.integracoes.find((i) => i.tipo === 'central_cliente')?.configuracao).toEqual({ mostra_compras: false, mostra_credito: true })
  })

  it('RT-05 · o que falta de terceiros: NFC-e, PIX, TEF, WhatsApp e backup, sem pedir segredo', async () => {
    await abrir()
    const s = screen.getByRole('region', { name: 'O que falta de terceiros' })
    for (const t of ['NFC-e (SEFAZ-PE e SEFAZ-BA)', 'PIX com QR Code', 'TEF e maquininha', 'WhatsApp', 'Backup na nuvem']) expect(within(s).getByText(t)).toBeInTheDocument()
    expect(within(s).getByText(/Certificado digital A1 de cada CNPJ e o CSC/)).toBeInTheDocument()
    expect(within(s).getByText(/Credenciais da API PIX/)).toBeInTheDocument()
    expect(within(s).getByText(/homologação do TEF/)).toBeInTheDocument()
    expect(within(s).getByRole('link', { name: 'Abrir Fiscal' })).toHaveAttribute('href', '/host/fiscal')
    // nada de campo de senha, certificado ou chave de API na tela nem nas janelas
    expect(document.querySelector('input[type="password"], input[type="file"]')).toBeNull()
    for (const nome of ['PIX', 'Central do fornecedor', 'Envio para a contabilidade', 'Backup na nuvem', 'Central do cliente']) {
      configurar(nome)
      const j = await screen.findByRole('dialog', { name: `${nome} · Configurar` })
      expect(j.querySelector('input[type="password"], input[type="file"]')).toBeNull()
      expect(j.textContent ?? '').not.toMatch(/senha da|certificado|segredo|token|api key|client.?secret/i)
      fireEvent.keyDown(j, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog', { name: `${nome} · Configurar` })).toBeNull())
    }
  })

  it('RT-05 · servidor fora: erro com Tentar de novo', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar', 'integracoes.editar'] })
    fonte = criarFonteMemoriaH22({ falhaCarregar: true })
    usarFonteH22(fonte)
    render(
      <MemoryRouter>
        <Tela />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Não foi possível carregar as integrações')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})

describe('RT-05 · H22 regras', () => {
  it('RT-05 · chaves PIX por tipo: valem e saem normalizadas', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('529.982.247-24')).toBe(false)
    expect(normalizarChavePix('cnpj', '11.222.333/0001-81')).toBe('11222333000181')
    expect(normalizarChavePix('cpf', '529.982.247-25')).toBe('52998224725')
    expect(normalizarChavePix('email', ' A@B.com ')).toBe('a@b.com')
    expect(normalizarChavePix('email', 'a@b')).toBeNull()
    // telefone: E.164 com +55, DDD e celular de 9 dígitos, venha como vier
    expect(normalizarChavePix('telefone', '87999991450')).toBe('+5587999991450')
    expect(normalizarChavePix('telefone', '(87) 99999-1450')).toBe('+5587999991450')
    expect(normalizarChavePix('telefone', '+55 (87) 99999-1450')).toBe('+5587999991450')
    expect(normalizarChavePix('telefone', '5587999991450')).toBe('+5587999991450')
    expect(normalizarChavePix('telefone', '55999991450')).toBe('+5555999991450') // DDD 55 (RS), sem código do país
    expect(normalizarChavePix('telefone', '(87) 3862-1450')).toBeNull() // fixo não é chave PIX
    expect(normalizarChavePix('telefone', '1234')).toBeNull()
    expect(normalizarChavePix('telefone', '07999991450')).toBeNull() // DDD não começa com 0
    // aleatória: 36 caracteres com hífens, minúsculas (aceita as 32 letras sem hífen)
    expect(normalizarChavePix('aleatoria', '123E4567-E89B-12D3-A456-426614174000')).toBe('123e4567-e89b-12d3-a456-426614174000')
    expect(normalizarChavePix('aleatoria', '123e4567e89b12d3a456426614174000')).toBe('123e4567-e89b-12d3-a456-426614174000')
    expect(normalizarChavePix('aleatoria', '123e4567-e89b-12d3-a456-4266141740')).toBeNull()
    expect(normalizarChavePix('aleatoria', 'abc')).toBeNull()
    expect(chavePixValida('cnpj', '11222333000180')).toBe(false)
    expect(chavePixValida('tipo-que-nao-existe', 'x')).toBe(false)
  })

  it('RT-05 · conta do PIX: só entre as ativas que não são caixa', () => {
    const contas = dadosExemplo().contas
    const f = { ...formVazio(), chave: '11222333000181' }
    expect(validar('pix', { ...f, conta_id: 'conta-pix' }, contas)).toEqual({})
    expect(validar('pix', { ...f, conta_id: 'conta-banco' }, contas)).toEqual({})
    for (const id of ['conta-caixa', 'conta-velha', 'conta-que-sumiu']) {
      expect(validar('pix', { ...f, conta_id: id }, contas)).toEqual({ conta_id: 'Escolha uma conta ativa que receba PIX' })
    }
    expect(validar('pix', { ...f, conta_id: '' }, contas)).toEqual({ conta_id: 'Escolha a conta que recebe o PIX' })
    // conta gravada que deixou de valer aparece como inválida no cartão
    const i = { tipo: 'pix' as const, situacao: 'configurada' as const, configuracao: { tipo_chave: 'cnpj', conta_id: 'conta-velha' } }
    expect(linhasDoCartao(i, contas, null, AGORA_EXEMPLO)[1]).toEqual({ rotulo: 'Conta', valor: 'Conta antiga (conta inválida)' })
  })

  it('RT-05 · situação que o banco dá: vazio não configurada; MD-e aguardando', () => {
    expect(situacaoEsperada('pix', {})).toBe('nao_configurada')
    expect(situacaoEsperada('pix', { chave: 'x' })).toBe('configurada')
    expect(situacaoEsperada('mde', { x: 1 })).toBe('aguardando')
  })

  it('RT-05 · a configuração gravada só tem opções (nunca segredo)', () => {
    const f = { ...formVazio(), email: ' a@b.com ', chave: ' 11222333000181 ', conta_id: 'c1', horario: '03:00', copias: '7', dia: '5' }
    const proibidos = /senha|segredo|secret|token|certificado|api|pfx/i
    for (const c of CARTOES) {
      const cfg = montarConfig(c.tipo, f)
      for (const k of Object.keys(cfg)) expect(k).not.toMatch(proibidos)
    }
    expect(montarConfig('central_fornecedor', f)).toEqual({ email_pedidos: 'a@b.com', pedido_automatico_minimo: false })
    expect(montarConfig('mde', f)).toEqual({})
    expect(formDe('backup_nuvem', { horario: '02:00', copias: 14 })).toMatchObject({ horario: '02:00', copias: '14' })
  })

  it('RT-05 · validação dos formulários', () => {
    const contas = dadosExemplo().contas
    expect(validar('central_fornecedor', formVazio(), contas)).toEqual({ email: 'Informe o e-mail que recebe os pedidos' })
    expect(validar('contabilidade', { ...formVazio(), email: 'x@y.com', dia: '29' }, contas)).toEqual({ dia: 'De 1 a 28' })
    expect(validar('central_cliente', formVazio(), contas)).toEqual({})
  })

  it('RT-05 · linhas do cartão e data da última cópia na hora do servidor', () => {
    const d = dadosExemplo()
    const pix = linhasDoCartao(d.integracoes[2], d.contas, null, AGORA_EXEMPLO)
    expect(pix).toEqual([
      { rotulo: 'Tipo de chave', valor: 'CNPJ' },
      { rotulo: 'Conta', valor: 'Conta PIX' },
    ])
    const bk = linhasDoCartao(d.integracoes[4], d.contas, null, AGORA_EXEMPLO)
    expect(bk[2]).toEqual({ rotulo: 'Última cópia', valor: 'nenhuma ainda', apagado: true })
    expect(quandoCurto('2026-11-29T03:00:00-03:00', AGORA_EXEMPLO)).toBe('ontem 03:00')
    expect(PENDENCIAS_TERCEIROS.map((p) => p.id)).toEqual(['nfce', 'pix', 'tef', 'whatsapp', 'backup'])
  })
})
