// D16 · ações do menu ⋯ (CX-04): WhatsApp, ticket de troca, importar no NFC-e, alterar forma de pagamento,
// DAV cancelado sem reimpressão e busca por número com zeros à esquerda.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { comoTexto } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import type { DavEmitido } from './banco'
import { normalizarBusca } from './banco'
import { AGORA, detalheExemplo, LISTA } from './exemplo'
import { conferirSoma } from './JanelaAlterarPagamento'
import { acoesDoDav, pagamentosQueMudam, semFormaParaTrocar } from './regras'
import { linkWhatsapp, mascaraTelefone, validarTelefone } from './telefone'
import { dataDoServidor, montarTicketTroca } from './ticket'
import { resumoParaWhatsapp } from './JanelaWhatsapp'
import DavsEmitidos from './Tela'

const m = vi.hoisted(() => ({
  listarDavs: vi.fn(),
  lerDetalhe: vi.fn(),
  lerTicketTroca: vi.fn(),
  importarNoNfce: vi.fn(),
  lerFormas: vi.fn(),
  alterarPagamento: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
  imprimir: vi.fn(),
}))
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  listarDavs: m.listarDavs,
  lerDetalhe: m.lerDetalhe,
  lerTicketTroca: m.lerTicketTroca,
  importarNoNfce: m.importarNoNfce,
  lerFormas: m.lerFormas,
  alterarPagamento: m.alterarPagamento,
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))
vi.mock('@/lib/dispositivos', async (original) => ({ ...(await original<typeof import('@/lib/dispositivos')>()), imprimir: m.imprimir }))
// Sem a N08 o D16 cai no Sim/Não e importa sem emitir (é o que estes testes cobrem). Com a N08, "Importar no NFC-e" abre a janela dela:
// ver fiscal/N08/encaixe-d16.test.tsx.
vi.mock('../../fiscal/N08', () => ({ JanelaImportarDav: undefined }))

const davs: DavEmitido[] = LISTA.map((l) => ({
  id: l.id,
  numero: l.numero,
  finalizadaEm: l.finalizada_em,
  cliente: l.cliente,
  pagamento: l.pagamento,
  vendedor: l.vendedor,
  desconto: l.desconto,
  total: l.total,
  situacao: l.situacao,
  devolvido: l.devolvido,
  terminal: l.terminal,
}))

const FORMAS = [
  { id: 'f-dinheiro', nome: 'Dinheiro', tipo: 'dinheiro', ordem: 1, aceitaTroco: true, permiteParcelar: false, maxParcelas: 1 },
  { id: 'f-pix', nome: 'Pix', tipo: 'pix', ordem: 2, aceitaTroco: false, permiteParcelar: false, maxParcelas: 1 },
  { id: 'f-debito', nome: 'Débito', tipo: 'debito', ordem: 3, aceitaTroco: false, permiteParcelar: false, maxParcelas: 1 },
  { id: 'f-credito', nome: 'Crédito', tipo: 'credito', ordem: 4, aceitaTroco: false, permiteParcelar: true, maxParcelas: 6 },
]

function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/davs']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="davs" element={<DavsEmitidos />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

async function abrirMenu(numero: string) {
  await screen.findByText(numero)
  fireEvent.click(screen.getByRole('button', { name: `Ações do DAV ${numero}` }))
  return await screen.findByRole('menu', { name: `Ações do DAV ${numero}` })
}

const escolher = (menu: HTMLElement, nome: string) => fireEvent.click(within(menu).getByRole('menuitem', { name: nome }))

function comoSupervisor() {
  definirSessaoTeste({ nome: 'Carla', perfil: 'supervisor_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'venda.alterar_pagamento', 'venda.importar_nfce'] })
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'venda.importar_nfce'] })
  m.listarDavs.mockReset().mockResolvedValue(davs)
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
  m.lerTicketTroca.mockReset().mockResolvedValue({ codigo: 'T1479', numero: 1479, dataVenda: '2026-11-24', dataLimite: '2026-12-01', itens: [{ descricao: 'Carvão de coco Zomo 1 kg', quantidade: 1 }] })
  m.importarNoNfce.mockReset().mockResolvedValue('nfce-1')
  m.lerFormas.mockReset().mockResolvedValue(FORMAS)
  m.alterarPagamento.mockReset().mockResolvedValue(undefined)
  m.autorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.autorizar.mockReset().mockResolvedValue('token-1')
  m.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
})
afterEach(() => {
  reiniciarSessaoTeste()
  vi.restoreAllMocks()
})

describe('D16 · menu ⋯ (CX-04)', () => {
  it('CX-04 · DAV finalizado: reimpressão, WhatsApp, ticket, importar e alterar forma de pagamento ligados', () => {
    const itens = acoesDoDav({ situacao: 'finalizada', devolvido: false }, { cancelar: false, troca: false, devolucao: false })
    expect(itens.filter((a) => !a.desativado).map((a) => a.acao)).toEqual(['reimpressao', 'whatsapp', 'ticket', 'importar', 'alterar_pagamento'])
  })

  it('P1/P12 · DAV importado: Importar, Alterar forma de pagamento e Cancelar cupom ficam desativados', () => {
    const itens = acoesDoDav({ situacao: 'importada', devolvido: false }, { cancelar: true, troca: true, devolucao: true })
    const desativados = itens.filter((a) => a.desativado).map((a) => a.acao)
    expect(desativados).toEqual(expect.arrayContaining(['importar', 'alterar_pagamento', 'cancelar']))
    expect(itens.find((a) => a.acao === 'reimpressao')?.desativado).toBe(false)
  })

  it('CX-04 · DAV cancelado não reimprime, não vai por WhatsApp nem gera ticket (o cupom valeria numa troca)', () => {
    const itens = acoesDoDav({ situacao: 'cancelada', devolvido: false }, { cancelar: true, troca: true, devolucao: true })
    expect(itens.filter((a) => !a.desativado)).toEqual([])
  })

  it('CX-04 · na tela, a reimpressão do DAV cancelado fica apagada e não imprime', async () => {
    montar()
    const menu = await abrirMenu('001484') // cancelado
    const item = within(menu).getByRole('menuitem', { name: 'Reimpressão do cupom' })
    expect(item).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(item)
    expect(m.imprimir).not.toHaveBeenCalled()
  })

  it('CX-04 · lista atrasada: DAV cancelado em outro terminal depois da leitura não sai como cupom válido', async () => {
    m.lerDetalhe.mockImplementation(async (id: string) => ({ ...detalheExemplo(id), situacao: 'cancelada' as const }))
    montar()
    const menu = await abrirMenu('001485') // finalizado na lista, cancelado no servidor
    escolher(menu, 'Reimpressão do cupom')
    expect(await screen.findByText('DAV 001485 está cancelado')).toBeInTheDocument()
    expect(m.imprimir).not.toHaveBeenCalled()
  })
})

describe('D16 · busca por número com zeros à esquerda', () => {
  it('CX-04 · "001479" vai ao banco como "1479"; texto e número sem zeros ficam como estão', () => {
    expect(normalizarBusca('001479')).toBe('1479')
    expect(normalizarBusca(' 001479 ')).toBe('1479')
    expect(normalizarBusca('1479')).toBe('1479')
    expect(normalizarBusca('000')).toBe('0')
    expect(normalizarBusca('larissa')).toBe('larissa')
    expect(normalizarBusca('OCB 001')).toBe('OCB 001')
    expect(normalizarBusca('')).toBeUndefined()
    expect(normalizarBusca(undefined)).toBeUndefined()
  })
})

describe('D16 · WhatsApp', () => {
  it('CX-04 · valida DDD + número: DDD, tamanho e o 9 do celular', () => {
    expect(validarTelefone('(87) 99643-1180')).toEqual({ ok: true, digitos: '87996431180' })
    expect(validarTelefone('+55 87 99643-1180')).toEqual({ ok: true, digitos: '87996431180' })
    expect(validarTelefone('8738611234')).toEqual({ ok: true, digitos: '8738611234' })
    expect(validarTelefone('996431180')).toMatchObject({ ok: false, erro: 'Informe o DDD e o número' })
    expect(validarTelefone('')).toMatchObject({ ok: false })
    expect(validarTelefone('(07) 99643-1180')).toMatchObject({ ok: false, erro: 'DDD inválido' })
    expect(validarTelefone('(87) 89643-1180')).toMatchObject({ ok: false, erro: 'Celular começa com 9 depois do DDD' })
    expect(validarTelefone('8799643118012')).toMatchObject({ ok: false })
    expect(mascaraTelefone('87996431180')).toBe('(87) 99643-1180')
    expect(linkWhatsapp('87996431180', 'Olá & tudo')).toBe('https://wa.me/5587996431180?text=Ol%C3%A1%20%26%20tudo')
  })

  it('CX-04 · o resumo traz itens, total e pagamentos, sem item cancelado', () => {
    const v = detalheExemplo()
    v.itens[1] = { ...v.itens[1], cancelado: true }
    const t = resumoParaWhatsapp(v)
    expect(t).toContain('DAV 001479 · 24/11/2026 15:40')
    expect(t).toContain('1 × Carvão de coco Zomo 1 kg')
    expect(t).not.toContain('Essência')
    expect(t).toContain('*Total R$ 66,00*')
    expect(t).toContain('Pix: R$ 66,00')
  })

  it('CX-04 · o telefone do cliente vem preenchido; número válido abre a conversa com o resumo', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    montar()
    escolher(await abrirMenu('001479'), 'Enviar por WhatsApp')
    const j = await screen.findByRole('dialog', { name: /WhatsApp · DAV 001479/ })
    await waitFor(() => expect(within(j).getByLabelText('Telefone com DDD')).toHaveValue('(87) 99643-1180'))
    fireEvent.click(within(j).getByRole('button', { name: /Abrir WhatsApp/ }))
    expect(abrir).toHaveBeenCalledTimes(1)
    const url = String(abrir.mock.calls[0][0])
    expect(url.startsWith('https://wa.me/5587996431180?text=')).toBe(true)
    expect(decodeURIComponent(url)).toContain('DAV 001479')
    expect(await screen.findByText('Conversa aberta no WhatsApp com o resumo do DAV 001479')).toBeInTheDocument()
  })

  it('CX-04 · número sem DDD não abre a conversa e mostra o erro no campo', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    montar()
    escolher(await abrirMenu('001479'), 'Enviar por WhatsApp')
    const j = await screen.findByRole('dialog', { name: /WhatsApp · DAV 001479/ })
    const campo = await within(j).findByLabelText('Telefone com DDD')
    await waitFor(() => expect(campo).toHaveValue('(87) 99643-1180'))
    fireEvent.change(campo, { target: { value: '996431180' } })
    fireEvent.click(within(j).getByRole('button', { name: /Abrir WhatsApp/ }))
    expect(await within(j).findByText('Informe o DDD e o número')).toBeInTheDocument()
    expect(abrir).not.toHaveBeenCalled()
  })
})

describe('D16 · ticket de troca', () => {
  it('CX-04 · ticket sem preços, com T + número, a data limite e o código de barras', () => {
    const t = comoTexto(montarTicketTroca({ codigo: 'T1479', numero: 1479, dataVenda: '2026-11-24', dataLimite: '2026-12-01', itens: [{ descricao: 'Carvão de coco Zomo 1 kg', quantidade: 2 }] }, { fantasia: 'Smoke House Tabacaria' }))
    expect(t).toContain('TICKET PARA TROCA')
    expect(t).toMatch(/Ticket\s+T1479/)
    expect(t).toMatch(/DAV 001479\s+24\/11\/2026/)
    expect(t).toMatch(/Troca até\s+01\/12\/2026/)
    expect(t).toContain('2 × Carvão de coco Zomo 1 kg')
    expect(t).not.toMatch(/R\$|\d,\d{2}/) // nenhum preço
    expect(dataDoServidor('2026-12-01')).toBe('01/12/2026')
  })

  it('CX-04 · o menu manda o ticket do servidor para a impressora', async () => {
    montar()
    escolher(await abrirMenu('001479'), 'Imprimir ticket para troca')
    expect(await screen.findByText('Ticket T1479 enviado para a impressora')).toBeInTheDocument()
    expect(m.lerTicketTroca).toHaveBeenCalledWith('v-1479')
    const texto = comoTexto(m.imprimir.mock.calls[0][0])
    expect(texto).toContain('T1479')
    expect(texto).toMatch(/Troca até\s+01\/12\/2026/)
  })

  it('CX-04 · impressora com erro mostra a mensagem', async () => {
    m.imprimir.mockRejectedValue(new Error('Impressora sem papel'))
    montar()
    escolher(await abrirMenu('001479'), 'Imprimir ticket para troca')
    expect(await screen.findByText('Impressora sem papel')).toBeInTheDocument()
  })
})

describe('D16 · importar no NFC-e (P1/P12)', () => {
  it('P1 · Sim importa pelo terminal do aparelho; o DAV e a lista são relidos', async () => {
    montar()
    escolher(await abrirMenu('001485'), 'Importar no NFC-e')
    const sn = await screen.findByRole('dialog')
    expect(within(sn).getByText('Importar o DAV 001485 no NFC-e?')).toBeInTheDocument()
    const leituras = m.listarDavs.mock.calls.length
    fireEvent.click(within(sn).getByRole('button', { name: /Importar/ }))
    expect(await screen.findByText('DAV 001485 importado no NFC-e')).toBeInTheDocument()
    expect(m.importarNoNfce).toHaveBeenCalledWith('v-1485', TERMINAL_01.id)
    await waitFor(() => expect(m.listarDavs.mock.calls.length).toBeGreaterThan(leituras))
  })

  it('P1 · Não na confirmação não importa', async () => {
    montar()
    escolher(await abrirMenu('001485'), 'Importar no NFC-e')
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Não/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(m.importarNoNfce).not.toHaveBeenCalled()
  })

  it('P1 · recusa do banco (caixa fechado, sem permissão) aparece em cima da lista', async () => {
    m.importarNoNfce.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    montar()
    escolher(await abrirMenu('001485'), 'Importar no NFC-e')
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Importar/ }))
    expect(await screen.findByText('Caixa fechado')).toBeInTheDocument()
  })

  it('P1 · sem a permissão o banco recusa e a mensagem aparece', async () => {
    m.importarNoNfce.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    montar()
    escolher(await abrirMenu('001485'), 'Importar no NFC-e')
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Importar/ }))
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })
})

describe('D16 · alterar forma de pagamento', () => {
  it('CX-04 · o banco confere: soma igual ao total, só passa até o troco das formas que aceitam troco', () => {
    expect(conferirSoma(66, 66, 0)).toBeNull()
    expect(conferirSoma(66, 60, 0)).toBe('As formas novas precisam somar o mesmo total (R$ 66,00)')
    expect(conferirSoma(66, 70, 0)).toBe('As formas novas precisam somar o mesmo total (R$ 66,00)')
    expect(conferirSoma(66, 70, 4)).toBeNull()
    expect(conferirSoma(66, 71, 4)).not.toBeNull()
  })

  async function abrirJanela() {
    montar()
    escolher(await abrirMenu('001479'), 'Alterar forma de pagamento')
    const j = await screen.findByRole('dialog', { name: 'Alterar forma de pagamento' })
    await waitFor(() => expect(within(j).getByLabelText('Pix')).toHaveValue('66,00'))
    return j
  }

  it('CX-04 · operador: formas novas somando o mesmo total pedem a senha do supervisor e gravam com o token', async () => {
    const j = await abrirJanela()
    fireEvent.change(within(j).getByLabelText('Pix'), { target: { value: '40' } })
    fireEvent.change(within(j).getByLabelText('Débito'), { target: { value: '26' } })
    expect(within(j).getByText('Confere com o total')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: /Continuar/ }))
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(m.alterarPagamento).not.toHaveBeenCalled()
    expect(within(s).getByLabelText('Quem autoriza')).toHaveValue('u-carla')
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'abc123' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Forma de pagamento do DAV 001479 alterada')).toBeInTheDocument()
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.alterar_pagamento', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Alterar forma de pagamento do DAV 001479' })
    expect(m.alterarPagamento).toHaveBeenCalledWith(
      'v-1479',
      [
        { forma_id: 'f-pix', valor: 40, parcelas: 1 },
        { forma_id: 'f-debito', valor: 26, parcelas: 1 },
      ],
      'token-1',
    )
  })

  it('CX-04 · soma diferente do total não avança e não chama o banco', async () => {
    const j = await abrirJanela()
    fireEvent.change(within(j).getByLabelText('Pix'), { target: { value: '40' } })
    fireEvent.click(within(j).getByRole('button', { name: /Continuar/ }))
    expect(await within(j).findAllByText('As formas novas precisam somar o mesmo total (R$ 66,00)')).not.toHaveLength(0)
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.alterarPagamento).not.toHaveBeenCalled()
  })

  it('CX-04 · senha incorreta não grava: a mensagem do banco aparece no campo e a senha é limpa', async () => {
    m.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    const j = await abrirJanela()
    fireEvent.click(within(j).getByRole('button', { name: /Continuar/ }))
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'errada' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await within(s).findByText('Senha incorreta')).toBeInTheDocument()
    expect(within(s).getByLabelText('Senha')).toHaveValue('')
    expect(m.alterarPagamento).not.toHaveBeenCalled()
  })

  it('CX-04 · supervisor logado altera direto, sem pedir a senha', async () => {
    comoSupervisor()
    const j = await abrirJanela()
    fireEvent.change(within(j).getByLabelText('Pix'), { target: { value: '0' } })
    fireEvent.change(within(j).getByLabelText('Débito'), { target: { value: '66' } })
    fireEvent.click(within(j).getByRole('button', { name: /Alterar forma/ }))
    expect(await screen.findByText('Forma de pagamento do DAV 001479 alterada')).toBeInTheDocument()
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.alterarPagamento).toHaveBeenCalledWith('v-1479', [{ forma_id: 'f-debito', valor: 66, parcelas: 1 }], null)
  })

  it('CX-04 · caixa já fechado: a recusa do banco aparece na janela', async () => {
    comoSupervisor()
    m.alterarPagamento.mockRejectedValue(new ErroRpc('caixa_fechado', 'O caixa desta venda já foi fechado'))
    const j = await abrirJanela()
    fireEvent.click(within(j).getByRole('button', { name: /Alterar forma/ }))
    expect(await within(j).findByText('O caixa desta venda já foi fechado')).toBeInTheDocument()
  })
})

describe('D16 · alterar forma de pagamento · venda sem forma para trocar e parcelas do cartão', () => {
  const prazoECredito = [
    { id: 'pg1', forma_id: 'f-prazo', forma: 'PRAZO', tipo: 'prazo', valor: 54, parcelas: 2, ativo: true },
    { id: 'pg2', forma_id: 'f-cc', forma: 'Crédito do cliente', tipo: 'credito_cliente', valor: 12, parcelas: 1, ativo: true },
  ]

  it('CX-04 · só PRAZO e crédito do cliente: nada a trocar; com Pix, há', () => {
    expect(semFormaParaTrocar({ pagamentos: prazoECredito })).toBe(true)
    expect(semFormaParaTrocar({ pagamentos: [] })).toBe(true)
    expect(semFormaParaTrocar({ pagamentos: [...prazoECredito, { tipo: 'pix', ativo: true }] })).toBe(false)
    expect(semFormaParaTrocar({ pagamentos: [{ tipo: 'pix', ativo: false }, ...prazoECredito] })).toBe(true) // pagamento substituído não conta
    expect(pagamentosQueMudam([{ tipo: 'pix', ativo: true }, { tipo: 'prazo', ativo: true }])).toHaveLength(1)
  })

  it('CX-04 · o menu apaga "Alterar forma de pagamento" quando o detalhe mostra venda toda a prazo ou em crédito', () => {
    const finalizado = { situacao: 'finalizada', devolvido: false }
    const telas = { cancelar: false, troca: false, devolucao: false }
    expect(acoesDoDav(finalizado, telas).find((a) => a.acao === 'alterar_pagamento')?.desativado).toBe(false)
    expect(acoesDoDav(finalizado, telas, { semFormaParaTrocar: true }).find((a) => a.acao === 'alterar_pagamento')?.desativado).toBe(true)
  })

  it('CX-04 · na tela, DAV todo a prazo (detalhe lido) tem a ação apagada no menu', async () => {
    m.lerDetalhe.mockImplementation(async (id: string) => ({ ...detalheExemplo(id), pagamentos: id === 'v-1481' ? prazoECredito : detalheExemplo(id).pagamentos }))
    montar()
    await screen.findByText('001481')
    fireEvent.click(screen.getByText('João Sampaio'))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Detalhe da venda' })).getByText('DAV 001481')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001481' }))
    const menu = await screen.findByRole('menu', { name: 'Ações do DAV 001481' })
    expect(within(menu).getByRole('menuitem', { name: 'Alterar forma de pagamento' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(menu).getByRole('menuitem', { name: 'Imprimir ticket para troca' })).not.toHaveAttribute('aria-disabled', 'true')
  })

  it('CX-04 · a janela aberta numa venda toda a prazo avisa e não deixa continuar', async () => {
    montar()
    const menu = await abrirMenu('001479')
    // o detalhe da tela (com forma normal) já chegou; a janela lê a venda de novo e agora ela só tem PRAZO e crédito
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Detalhe da venda' })).getByText('DAV 001479')).toBeInTheDocument())
    m.lerDetalhe.mockImplementation(async (id: string) => ({ ...detalheExemplo(id), pagamentos: prazoECredito }))
    escolher(menu, 'Alterar forma de pagamento')
    const j = await screen.findByRole('dialog', { name: 'Alterar forma de pagamento' })
    expect(await within(j).findByText('Nada para trocar neste DAV')).toBeInTheDocument()
    expect(within(j).queryByLabelText('Pix')).not.toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Continuar|Alterar forma/ })).toBeDisabled()
    expect(m.alterarPagamento).not.toHaveBeenCalled()
  })

  async function abrirComCredito() {
    montar()
    escolher(await abrirMenu('001479'), 'Alterar forma de pagamento')
    const j = await screen.findByRole('dialog', { name: 'Alterar forma de pagamento' })
    await waitFor(() => expect(within(j).getByLabelText('Pix')).toHaveValue('66,00'))
    return j
  }

  it('CX-04 · cartão de crédito como forma nova pergunta as parcelas; Pix e valor zero não perguntam', async () => {
    comoSupervisor()
    const j = await abrirComCredito()
    expect(within(j).queryByLabelText('Parcelas no Crédito')).not.toBeInTheDocument()
    fireEvent.change(within(j).getByLabelText('Pix'), { target: { value: '30' } })
    fireEvent.change(within(j).getByLabelText('Crédito'), { target: { value: '36' } })
    const parcelas = within(j).getByLabelText('Parcelas no Crédito')
    expect(within(parcelas).getAllByRole('option').map((o) => o.textContent)).toEqual(['À vista (1x)', '2x de R$ 18,00', '3x de R$ 12,00', '4x de R$ 9,00', '5x de R$ 7,20', '6x de R$ 6,00'].map((t) => expect.stringContaining(t.split(' ')[0])))
    expect(within(j).queryByLabelText('Parcelas no Pix')).not.toBeInTheDocument()
    fireEvent.change(parcelas, { target: { value: '3' } })
    fireEvent.click(within(j).getByRole('button', { name: /Alterar forma/ }))
    await waitFor(() => expect(m.alterarPagamento).toHaveBeenCalled())
    expect(m.alterarPagamento).toHaveBeenCalledWith(
      'v-1479',
      [
        { forma_id: 'f-pix', valor: 30, parcelas: 1 },
        { forma_id: 'f-credito', valor: 36, parcelas: 3 },
      ],
      null,
    )
  })

  it('CX-04 · sem escolher, o cartão fica à vista (1x); venda paga em 2x mantém as 2 parcelas ao reaproveitar a forma', async () => {
    comoSupervisor()
    m.lerDetalhe.mockImplementation(async (id: string) => ({
      ...detalheExemplo(id),
      pagamentos: [{ id: 'pg1', forma_id: 'f-credito', forma: 'Crédito', tipo: 'credito', valor: 66, parcelas: 2, ativo: true }],
    }))
    montar()
    escolher(await abrirMenu('001479'), 'Alterar forma de pagamento')
    const j = await screen.findByRole('dialog', { name: 'Alterar forma de pagamento' })
    await waitFor(() => expect(within(j).getByLabelText('Crédito')).toHaveValue('66,00'))
    expect(within(j).getByLabelText('Parcelas no Crédito')).toHaveValue('2')
    fireEvent.click(within(j).getByRole('button', { name: /Alterar forma/ }))
    await waitFor(() => expect(m.alterarPagamento).toHaveBeenCalled())
    expect(m.alterarPagamento.mock.calls[0][1]).toEqual([{ forma_id: 'f-credito', valor: 66, parcelas: 2 }])
  })

  it('CX-04 · dois envios no mesmo instante alteram uma vez só', async () => {
    comoSupervisor()
    let liberar: () => void = () => {}
    m.alterarPagamento.mockReturnValue(new Promise<void>((r) => (liberar = r)))
    const j = await abrirComCredito()
    const form = j.querySelector('form') as HTMLFormElement
    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
      await Promise.resolve()
    })
    await waitFor(() => expect(m.alterarPagamento).toHaveBeenCalledTimes(1))
    await act(async () => liberar())
    expect(m.alterarPagamento).toHaveBeenCalledTimes(1)
  })
})
