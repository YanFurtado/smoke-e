import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { usarFonteH18 } from './fonte'
import { criarFonteMemoriaH18, dadosExemplo, type FonteMemoriaH18, type OpcoesMemoriaH18 } from './memoria'
import { cnpjValido, formDe, mudancasConfig, qtdMudancas, validar } from './regras'
import rota from './rota'
import Tela from './Tela'

let fonte: FonteMemoriaH18

async function abrir(o: OpcoesMemoriaH18 = {}) {
  definirSessaoTeste({ permissoes: ['host.acessar', 'config.editar'] })
  fonte = criarFonteMemoriaH18(o)
  usarFonteH18(fonte)
  renderComRoteador(<Tela />, { url: '/host/configuracoes' })
  await waitFor(() => expect(screen.getByLabelText('Razão social')).toHaveValue('Smoke House Tabacaria Ltda'))
}

const salvar = () => fireEvent.click(screen.getAllByRole('button', { name: 'Salvar alterações' })[0])
const secao = (nome: string) => screen.getByRole('region', { name: nome })
const chamadas = (nome: string) => fonte.chamadas.filter((c) => c.nome === nome)

// jsdom não baixa arquivo: registra o nome do download e o conteúdo do Blob.
const lerTexto = (b: Blob) =>
  new Promise<string>((ok) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.readAsText(b)
  })
let baixados: string[] = []
let blobs: Blob[] = []
beforeEach(() => {
  baixados = []
  blobs = []
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => (blobs.push(b as Blob), 'blob:teste'))
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    baixados.push(this.download)
  })
})
afterEach(() => {
  usarFonteH18()
  vi.restoreAllMocks()
})

describe('RT-02 · H18 Configurações', () => {
  it('RT-02 · rota /host/configuracoes com config.editar', () => {
    expect(rota).toMatchObject({ codigo: 'H18', app: 'host', caminho: 'configuracoes', permissao: 'config.editar' })
  })

  it('RT-02 · Empresa, Regras do caixa (com P1 desligado), Equipamentos e Cópia de segurança', async () => {
    await abrir()
    for (const s of ['Empresa', 'Regras do caixa', 'Equipamentos', 'Cópia de segurança']) expect(secao(s)).toBeInTheDocument()
    const r = secao('Regras do caixa')
    for (const c of ['Fechamento cego', 'Cancelar item pede senha', 'Cancelar cupom pede senha', 'Importar o DAV no NFC-e ao finalizar', 'Venda a prazo']) {
      expect(within(r).getByRole('switch', { name: new RegExp(c) })).toBeInTheDocument()
    }
    expect(within(r).getByRole('switch', { name: 'Importar o DAV no NFC-e ao finalizar' })).toHaveAttribute('aria-checked', 'false')
    for (const c of ['Fundo de troco sugerido', 'Desconto máximo sem senha', 'Vencimento padrão', 'Multa por atraso', 'Juros de atraso ao mês']) {
      expect(within(r).getByLabelText(c)).toBeInTheDocument()
    }
    expect(within(r).getByRole('radio', { name: 'Até 3x' })).toBeChecked()
    expect(within(r).getByText(/Configurações do caixa \(Menu do DAV, com senha do supervisor\) continuam/)).toBeInTheDocument()
    expect(within(secao('Cópia de segurança')).getByText('20/11/2026 18:02 · Lucas')).toBeInTheDocument()
  })

  it('RT-02 · um só Salvar alterações: começa desligado e grava Empresa e Regras, cada uma só com o que mudou', async () => {
    await abrir()
    expect(screen.getAllByRole('button', { name: 'Salvar alterações' })[0]).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Inscrição estadual'), { target: { value: '0123456-78' } })
    fireEvent.change(screen.getByLabelText('Fundo de troco sugerido'), { target: { value: '200,00' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Cancelar item pede senha' }))
    expect(screen.getAllByText('alterações não salvas').length).toBeGreaterThan(0)
    salvar()
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
    expect(chamadas('salvarEmpresa')[0].args[0]).toEqual({ ie: '0123456-78' })
    expect(chamadas('salvarConfig')[0].args[0]).toEqual({ fundo_troco_sugerido: 200, cancelar_item_pede_senha: true })
    expect(screen.getAllByRole('button', { name: 'Salvar alterações' })[0]).toBeDisabled()
  })

  it('RT-02 · CNPJ com dígitos errados: erro dentro da Empresa e nada vai ao banco', async () => {
    await abrir()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11.222.333/0001-80' } })
    fireEvent.change(screen.getByLabelText('Fundo de troco sugerido'), { target: { value: '120' } })
    salvar()
    expect(within(secao('Empresa')).getByText('CNPJ inválido')).toBeInTheDocument()
    expect(chamadas('salvarEmpresa')).toHaveLength(0)
    expect(chamadas('salvarConfig')).toHaveLength(0)
  })

  it('RT-02 · recusa do banco numa seção: o erro fica nela, a outra é salva e o digitado não se perde', async () => {
    await abrir()
    fonte.salvarConfig = async () => {
      const { ErroRpc } = await import('@/lib/rpc')
      throw new ErroRpc('valor_fora_do_limite', 'Valor fora do limite permitido (vencimento 1 a 120 dias, até 3 parcelas, multa até 2%, juros até 10%)')
    }
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Smoke House Ltda' } })
    fireEvent.change(screen.getByLabelText('Desconto máximo sem senha'), { target: { value: '9' } })
    salvar()
    expect(await within(secao('Regras do caixa')).findByText(/Valor fora do limite permitido/)).toBeInTheDocument()
    expect(fonte.dados.empresa.razao_social).toBe('Smoke House Ltda')
    expect(screen.getByLabelText('Desconto máximo sem senha')).toHaveValue('9')
    expect(screen.getByText('Parte das alterações não foi salva')).toBeInTheDocument()
  })

  it('RT-02 · Imprimir teste manda a página de teste para a impressora digitada (sem salvar)', async () => {
    await abrir()
    fireEvent.change(screen.getByRole('textbox', { name: 'Impressora do cupom' }), { target: { value: 'rede:192.168.0.50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir teste na impressora do cupom' }))
    expect(await screen.findByText('Página de teste enviada para a impressora do cupom')).toBeInTheDocument()
    expect(chamadas('imprimirTeste')[0].args).toEqual(['cupom', { impressora_cupom: 'rede:192.168.0.50', impressora_danfe: null, gaveta: 'pino2' }])
    expect(chamadas('salvarConfig')).toHaveLength(0)
  })

  it('RT-02 · impressora que falha mostra o erro', async () => {
    await abrir({ impressoraFalha: true })
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir teste na impressora do DANFE' }))
    expect(await screen.findByText('A impressora do DANFE não imprimiu')).toBeInTheDocument()
  })

  it('RT-02 · cancelar item e cupom são dois interruptores: abrir com só o item ligado não é alteração e Salvar não liga o cupom', async () => {
    await abrir({ config: { cancelar_item_pede_senha: true, cancelar_cupom_pede_senha: false } })
    expect(screen.getByRole('switch', { name: 'Cancelar item pede senha' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Cancelar cupom pede senha' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByText('alterações não salvas')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Salvar alterações' })[0]).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Fundo de troco sugerido'), { target: { value: '180' } })
    salvar()
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
    // só o fundo de troco vai ao banco: as colunas de cancelamento não são tocadas
    expect(chamadas('salvarConfig')[0].args[0]).toEqual({ fundo_troco_sugerido: 180 })
    expect(fonte.dados.config.cancelar_cupom_pede_senha).toBe(false)
  })

  it('RT-02 · ligar só o cupom grava só a coluna do cupom', async () => {
    await abrir({ config: { cancelar_item_pede_senha: true } })
    fireEvent.click(screen.getByRole('switch', { name: 'Cancelar cupom pede senha' }))
    salvar()
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
    expect(chamadas('salvarConfig')[0].args[0]).toEqual({ cancelar_cupom_pede_senha: true })
  })

  it('RT-02 · Fazer backup enquanto fazer_backup não existe: o aviso diz que falta a função do servidor e nada é baixado', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Fazer backup' }))
    expect(await screen.findByText('O backup ainda não pode ser gerado')).toBeInTheDocument()
    expect(screen.getByText('Falta a função do servidor que monta o arquivo sem as senhas')).toBeInTheDocument()
    expect(baixados).toHaveLength(0)
  })

  it('RT-02 · Fazer backup baixa o arquivo devolvido (sem as senhas) e atualiza a última cópia', async () => {
    await abrir({ backupPronto: true })
    fireEvent.click(screen.getByRole('button', { name: 'Fazer backup' }))
    expect(await screen.findByText('Cópia de segurança gerada')).toBeInTheDocument()
    expect(screen.getByText('smokehouse-backup-2026-11-30-1000.json baixado, com os dados e sem as senhas')).toBeInTheDocument()
    expect(baixados).toEqual(['smokehouse-backup-2026-11-30-1000.json'])
    expect(blobs).toHaveLength(1)
    const texto = await lerTexto(blobs[0])
    expect(texto).toContain('Smoke House Tabacaria Ltda')
    expect(texto).not.toMatch(/"(senha|senha_hash|password)"|hash/i) // as regras "pede senha" são opções, não senhas
    expect(chamadas('fazerBackup')[0].args).toEqual([null])
    await waitFor(() => expect(within(secao('Cópia de segurança')).getByText('30/11/2026 10:00 · Lucas')).toBeInTheDocument())
  })

  it('RT-02 · sem backup.fazer o backup passa pela senha do administrador e a RPC recebe o token', async () => {
    await abrir({ backupPronto: true, pedeSenha: true })
    fireEvent.click(screen.getByRole('button', { name: 'Fazer backup' }))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    expect(within(s).getByText('Fazer a cópia de segurança')).toBeInTheDocument()
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Cópia de segurança gerada')).toBeInTheDocument()
    expect(chamadas('fazerBackup').map((c) => c.args[0])).toEqual([null, 'tok-1'])
    expect(baixados).toHaveLength(1)
  })

  it('RT-02 · fechar a janela da senha do backup não é erro e não baixa nada', async () => {
    await abrir({ backupPronto: true, pedeSenha: true })
    fireEvent.click(screen.getByRole('button', { name: 'Fazer backup' }))
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.keyDown(s, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('O backup não foi gerado')).toBeNull()
    expect(baixados).toHaveLength(0)
  })

  it('RT-02 · sem a permissão pede a senha do administrador; uma senha para as duas gravações', async () => {
    await abrir({ pedeSenha: true })
    fireEvent.change(screen.getByLabelText('Inscrição estadual'), { target: { value: '99' } })
    fireEvent.change(screen.getByLabelText('Multa por atraso'), { target: { value: '1,5' } })
    salvar()
    const s = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(s).getByLabelText('Senha de Lucas'), { target: { value: '1234' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Alterações salvas')).toBeInTheDocument()
    expect(fonte.dados.empresa.ie).toBe('99')
    expect(fonte.dados.config.multa_pct).toBe(1.5)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('RT-02 · H18 regras', () => {
  it('RT-02 · CNPJ conferido pelos dígitos', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11222333000180')).toBe(false)
    expect(cnpjValido('00000000000000')).toBe(false)
  })

  it('RT-02 · limites: vencimento 1-120, multa até 2%, juros até 10%, desconto até 100%', () => {
    const f = formDe(dadosExemplo())
    expect(validar(f)).toEqual({})
    const e = validar({ ...f, vencimento: '121', multa: '2,5', juros: '11', desconto_max: '101', fundo_troco: 'x' })
    expect(e.regras).toMatchObject({ vencimento: 'De 1 a 120 dias', multa: 'Máximo 2%', juros: 'Máximo 10% ao mês', desconto_max: 'De 0 a 100%', fundo_troco: 'Valor em reais, ex.: 150,00' })
  })

  it('RT-02 · sem mudança, nada a salvar; equipamentos vão no mesmo salvar_configuracoes', () => {
    const d = dadosExemplo()
    const f = formDe(d)
    expect(qtdMudancas(f, d)).toBe(0)
    const m = mudancasConfig({ ...f, gaveta: 'nenhuma', impressora_danfe: 'serial:COM3' }, d.config)
    expect(m.equipamentos).toEqual({ gaveta: 'nenhuma', impressora_danfe: 'serial:COM3' })
    expect(m.regras).toEqual({})
  })
})
