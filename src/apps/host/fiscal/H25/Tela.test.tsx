import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import * as dados from './dados'
import * as stub from './stub-rpc'
import { lerConfig } from './regras'
import { CONFIG_COMPLETA, CONFIG_SEM_SEGREDOS, MAIS_ANTIGA, ULTIMA_INUT, VERSAO_TABELAS } from './exemplo'
import Tela from './Tela'

vi.mock('./dados', () => ({
  carregarConfig: vi.fn(),
  hojeNoServidor: vi.fn(),
  contingenciaMaisAntiga: vi.fn(),
  ultimaInutilizacao: vi.fn(),
  salvarConfig: vi.fn(),
  enviarCsc: vi.fn(),
  enviarCertificado: vi.fn(),
  atualizarTabelas: vi.fn(),
  inutilizar: vi.fn(),
}))
vi.mock('./stub-rpc', () => ({ versaoTabelas: vi.fn() }))

const m = vi.mocked(dados)
const ms = vi.mocked(stub)

function abrir() {
  return renderComRoteador(<Tela />, { url: '/host/fiscal', caminho: '/host/fiscal' })
}

beforeEach(() => {
  definirSessaoTeste({ perfil: 'administrador', permissoes: ['host.acessar', 'fiscal.configurar', 'fiscal.inutilizar'], lojas: [LOJA_PNZ, LOJA_LEM] })
  m.carregarConfig.mockImplementation(async (id: string) => lerConfig(id, CONFIG_COMPLETA))
  m.hojeNoServidor.mockResolvedValue('2026-11-30')
  m.contingenciaMaisAntiga.mockResolvedValue({ maisAntiga: MAIS_ANTIGA })
  m.ultimaInutilizacao.mockResolvedValue(ULTIMA_INUT)
  m.salvarConfig.mockResolvedValue()
  m.enviarCsc.mockResolvedValue()
  ms.versaoTabelas.mockResolvedValue(VERSAO_TABELAS)
})
afterEach(() => vi.clearAllMocks())

const secao = (nome: string) => screen.getByRole('region', { name: nome })

describe('H25 · Fiscal', () => {
  test('FS-01 · mostra certificado (titular, validade, dias pela data do servidor), CSC cadastrado sem o código e séries por terminal', async () => {
    abrir()
    const cert = await screen.findByRole('region', { name: 'Certificado A1' })
    expect(cert).toHaveTextContent('SMOKE HOUSE TABACARIA LTDA')
    expect(cert).toHaveTextContent('12/03/2027')
    await waitFor(() => expect(cert).toHaveTextContent('102'))
    expect(within(cert).getByText('Válido')).toBeInTheDocument()
    const csc = secao('CSC da loja')
    expect(within(csc).getByLabelText('Id do CSC')).toHaveValue('000001')
    expect(within(csc).getByLabelText('Código (CSC)')).toHaveValue('')
    expect(within(csc).getByLabelText('Código (CSC)')).toHaveAttribute('type', 'password')
    const series = secao('Séries da NFC-e por terminal')
    expect(series).toHaveTextContent('Terminal 01')
    expect(series).toHaveTextContent('000.001.248')
    expect(series).toHaveTextContent('000.000.873')
    expect(screen.queryByText(/Aguardando certificado/)).toBeNull()
  })

  test('FS-01 · sem certificado e sem CSC: "Aguardando certificado e CSC"', async () => {
    m.carregarConfig.mockResolvedValue(lerConfig('loja-pnz', CONFIG_SEM_SEGREDOS))
    abrir()
    expect(await screen.findByText('Aguardando certificado e CSC')).toBeInTheDocument()
    expect(within(secao('Certificado A1')).getByRole('button', { name: /Enviar certificado/ })).toBeInTheDocument()
  })

  test('FS-01 · produção travada até o contador liberar; salvar manda ambiente e opção IBS/CBS sem CSC', async () => {
    abrir()
    await screen.findByRole('region', { name: 'Ambiente da SEFAZ' })
    expect(screen.getByRole('radio', { name: 'Produção' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Por fora, no regime regular' }))
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar alterações/ })[0])
    await waitFor(() => expect(m.salvarConfig).toHaveBeenCalledWith('loja-pnz', { ambiente: 2, ibscbs_opcao: 'por_fora' }))
    expect(m.enviarCsc).not.toHaveBeenCalled()
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
  })

  test('FS-01 · CSC novo vai pela função fiscal-segredos (nunca pela RPC) e o campo volta vazio', async () => {
    abrir()
    const csc = await screen.findByRole('region', { name: 'CSC da loja' })
    fireEvent.change(within(csc).getByLabelText('Id do CSC'), { target: { value: '2' } })
    fireEvent.change(within(csc).getByLabelText('Código (CSC)'), { target: { value: 'ABCDEF0123456789ABCD' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar alterações/ })[0])
    await waitFor(() => expect(m.enviarCsc).toHaveBeenCalledWith('loja-pnz', '000002', 'ABCDEF0123456789ABCD'))
    expect(m.salvarConfig).not.toHaveBeenCalled()
    await waitFor(() => expect(within(secao('CSC da loja')).getByLabelText('Código (CSC)')).toHaveValue(''))
  })

  test('FS-01 · CSC inválido não sai da tela', async () => {
    abrir()
    const csc = await screen.findByRole('region', { name: 'CSC da loja' })
    fireEvent.change(within(csc).getByLabelText('Código (CSC)'), { target: { value: 'curto' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Salvar alterações/ })[0])
    expect(await screen.findByText('Código com 16 a 36 letras e números')).toBeInTheDocument()
    expect(m.enviarCsc).not.toHaveBeenCalled()
  })

  test('FS-01 · certificado: escolhe o .pfx, digita a senha e envia; arquivo errado é recusado na tela', async () => {
    m.enviarCertificado.mockResolvedValue({ titular: 'X', validade: '2027-03-12' })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: /Trocar certificado/ }))
    const janela = await screen.findByRole('dialog')
    const arquivo = within(janela).getByLabelText('Arquivo do certificado')
    fireEvent.change(arquivo, { target: { files: [new File(['x'], 'nota.pdf')] } })
    fireEvent.change(within(janela).getByLabelText('Senha do certificado'), { target: { value: '123456' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Enviar/ }))
    expect(await within(janela).findByRole('alert')).toHaveTextContent('.pfx')
    const pfx = new File([new Uint8Array([1, 2, 3])], 'a1.pfx')
    fireEvent.change(arquivo, { target: { files: [pfx] } })
    fireEvent.click(within(janela).getByRole('button', { name: /Enviar/ }))
    await waitFor(() => expect(m.enviarCertificado).toHaveBeenCalledWith('loja-pnz', pfx, '123456'))
    expect(await screen.findByText('Certificado enviado')).toBeInTheDocument()
  })

  test('FS-02 · a aba LEM carrega a configuração da outra loja', async () => {
    abrir()
    await screen.findByRole('region', { name: 'Certificado A1' })
    fireEvent.click(screen.getByRole('tab', { name: /Loja LEM/ }))
    await waitFor(() => expect(m.carregarConfig).toHaveBeenLastCalledWith('loja-lem'))
  })

  test('FS-02 · inutilização confere a faixa e manda para a função', async () => {
    m.inutilizar.mockResolvedValue({ inutilizada: true, motivo: 'Inutilização homologada' })
    abrir()
    const inut = await screen.findByRole('region', { name: 'Inutilização de numeração' })
    expect(inut).toHaveTextContent('Última: série 2, nº 851 · 12/11/2026')
    fireEvent.change(within(inut).getByLabelText('Série'), { target: { value: '1' } })
    fireEvent.change(within(inut).getByLabelText('Do número'), { target: { value: '1.190' } })
    fireEvent.change(within(inut).getByLabelText('Até o número'), { target: { value: '1.190' } })
    fireEvent.change(within(inut).getByLabelText('Justificativa'), { target: { value: 'Número pulado por rejeição da SEFAZ' } })
    fireEvent.click(within(inut).getByRole('button', { name: 'Inutilizar' }))
    await waitFor(() =>
      expect(m.inutilizar).toHaveBeenCalledWith('loja-pnz', { serie: 1, numero_inicial: 1190, numero_final: 1190, justificativa: 'Número pulado por rejeição da SEFAZ' }),
    )
  })

  test('FS-04 · regras P5 aparecem como provisórias', async () => {
    abrir()
    const p5 = await screen.findByRole('region', { name: 'Tributação dos produtos' })
    expect(p5).toHaveTextContent('Aguardando o contador')
    expect(p5).toHaveTextContent('NCM 2402 · CSOSN 500 · CFOP 5405 · CEST obrigatório')
    expect(p5).toHaveTextContent('CSOSN 102 · CFOP 5102')
  })

  test('FS-07 · versão da tabela de cClassTrib e contingência pendente', async () => {
    abrir()
    expect(await screen.findByText('Versão da tabela V0074 · 26/11/2026')).toBeInTheDocument()
    const cont = secao('Contingência')
    expect(cont).toHaveTextContent('3 pendentes')
    await waitFor(() => expect(cont).toHaveTextContent('24/11 08:14'))
    expect(cont).toHaveTextContent('25/11 08:14')
  })
})
