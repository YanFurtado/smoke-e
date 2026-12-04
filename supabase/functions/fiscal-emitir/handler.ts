// fiscal-emitir: emite a NFC-e de uma venda finalizada (FS-01, FS-06, FS-07).
//
// Fluxo (nota normal, em duas etapas): usuário do JWT → fiscal_preparar_emissao (como o usuário; marca `transmitindo_desde`, que
// recusa uma segunda emissão concorrente) → segredos cifrados + .pfx → nfe-service /v1/nfce/montar (monta, assina, valida no XSD) →
// XML assinado guardado no Storage (um arquivo por tentativa) → /v1/nfce/transmitir → procNFe e DANFE no Storage → nfce_atualizar.
// Assim a chave e o XML existem ANTES de a SEFAZ ser chamada: tempo esgotado ou queda no meio ainda deixa a nota pendente COM a
// chave, e a consulta recupera (procNFe com o XML guardado). Contingência (tpEmis 9) não transmite: uma chamada só, /v1/nfce/emitir.
//
// Toda saída depois do preparo chama nfce_atualizar (resultado, ou a situação de antes) para limpar `transmitindo_desde`: sem isso a
// próxima tentativa levaria nfce_transmitindo por até 2 minutos.
//
// Reemissão do mesmo número:
// - o cNF da chave anterior vai no payload (nota.cnf): a chave não muda a cada tentativa (senão a SEFAZ devolve 539, e a nota pode já
//   estar autorizada com a chave anterior);
// - nota `pendente` com chave (a SEFAZ não respondeu): antes de enviar de novo, consulta a chave. Autorizada: recupera. "Não
//   encontrada": reenvia. Qualquer outra coisa: não reenvia.
import type { EmitirSaida, PreparoEmissao, SituacaoNfce } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { BUCKET_FISCAL, codigoDoErroRpc, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { AVISO_NAO_GRAVOU_NO_BANCO, AVISO_XML_NAO_GUARDADO, caminhoArquivo, deBase64, erro } from '../fiscal-comum/http.ts'
import { consultarEAtualizar, guardarXmlTentativa } from '../fiscal-comum/recuperar.ts'
import { validarEmitir } from '../fiscal-comum/validar.ts'

const CHAVE_44 = /^\d{44}$/

interface NotaAnterior {
  situacao: string
  chave: string | null
  cstat?: string | null
  xmotivo?: string | null
}

type Resposta = { status: number; corpo: unknown }

export async function emitir(deps: Deps, corpo: unknown): Promise<Resposta> {
  const usuario = await deps.usuario()
  if (!usuario) return erro(401, 'não autenticado')
  const v = validarEmitir(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })

  // Antes de preparar: a situação e a chave da tentativa anterior (como o usuário: a RLS vale). Se a leitura falha, aborta: não dá
  // para emitir sem saber se a nota já tem chave (lerComoUsuario lança em erro do banco).
  const anterior = await deps.lerComoUsuario<NotaAnterior>('nfce', 'situacao, chave, cstat, xmotivo', { id: v.valor.nfce_id })
  if (!anterior) return erro(404, 'NFC-e não encontrada')

  const prep = await deps.rpcUsuario<PreparoEmissao>('fiscal_preparar_emissao', {
    p_nfce_id: v.valor.nfce_id,
    p_contingencia: v.valor.contingencia ?? null,
  })
  if (prep.error || !prep.data) {
    const e = prep.error ?? { message: 'preparo da NFC-e vazio' }
    return erro(statusDoErroRpc(e), e.message, codigoDoErroRpc(e)) // inclui nfce_transmitindo, nfce_situacao…
  }
  const p = prep.data

  // Situação e chave sob a trava do banco, quando ele devolver (pedido ao pdv-banco); senão as lidas antes.
  const situacaoAnterior = p.nfce_situacao ?? anterior.situacao
  const chaveBruta = p.nfce_chave !== undefined ? p.nfce_chave : anterior.chave
  const chaveAnterior = chaveBruta && CHAVE_44.test(chaveBruta) ? chaveBruta : null

  // A partir daqui a nota está "transmitindo" no banco. Libera com a situação de antes (sem rebaixar nada).
  const liberar = async () => {
    await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: p.nfce_id, p_situacao: situacaoAnterior, p_chave: chaveAnterior, p_cstat: anterior.cstat ?? null, p_xmotivo: anterior.xmotivo ?? null,
    })
  }
  const sair = async (r: Resposta): Promise<Resposta> => {
    await liberar()
    return r
  }
  try {
    return await transmitir(deps, v.valor, p, { situacaoAnterior, chaveAnterior }, sair)
  } catch (e) {
    await liberar().catch(() => undefined)
    throw e
  }
}

async function transmitir(
  deps: Deps,
  entrada: { nfce_id: string; contingencia?: { motivo: string } | null },
  p: PreparoEmissao,
  ant: { situacaoAnterior: string; chaveAnterior: string | null },
  sair: (r: Resposta) => Promise<Resposta>,
): Promise<Resposta> {
  const { chaveAnterior, situacaoAnterior } = ant
  const contingencia = !!entrada.contingencia
  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return await sair(erro(422, 'emissão bloqueada', { erros: cred.erros, codigo: 'sem_certificado' }))

  const base: EmitirSaida = {
    nfce_id: p.nfce_id, situacao: 'sem_resposta', serie: p.serie, numero: p.numero, chave: null, protocolo: null,
    cstat: null, motivo: null, xml_path: null, danfe_path: null, tp_emis: contingencia ? 9 : 1, avisos: [],
  }
  const payload = p.payload as { nota?: Record<string, unknown>; emitente?: Record<string, unknown>; ambiente?: number }
  const ambiente = Number(payload.ambiente ?? 2)
  const emitente = (payload.emitente ?? {}) as Record<string, unknown>

  // Pendente com chave: a SEFAZ pode ter autorizado e a resposta se perdeu. Consulta antes de enviar de novo.
  if (chaveAnterior && situacaoAnterior === 'pendente' && !contingencia) {
    const c = await consultarEAtualizar(deps, { nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente, emitente, chave: chaveAnterior, blocos: cred.blocos })
    if (!c.ok) {
      return await sair(c.falha.status === 504 ? { status: 504, corpo: { ...base, chave: chaveAnterior, motivo: 'A SEFAZ não respondeu: consulte antes de emitir de novo' } } : c.falha)
    }
    const s = c.saida
    if (s.situacao === 'autorizada' || s.situacao === 'denegada') {
      return {
        status: 200,
        corpo: { ...base, situacao: s.situacao, chave: chaveAnterior, protocolo: s.protocolo, cstat: s.cstat, motivo: s.motivo, xml_path: s.xml_path ?? null, danfe_path: s.danfe_path ?? null, avisos: s.avisos ?? [] },
      }
    }
    if (s.situacao !== 'nao_encontrada') {
      return await sair({ status: 504, corpo: { ...base, chave: chaveAnterior, cstat: s.cstat, motivo: `A SEFAZ respondeu "${s.motivo || s.situacao}": consulte antes de emitir de novo` } })
    }
    // "Não encontrada": a SEFAZ nunca recebeu a nota. Pode enviar.
  }

  const corpoServico = {
    ...p.payload,
    ...(chaveAnterior ? { nota: { ...(payload.nota ?? {}), cnf: chaveAnterior.slice(35, 43) } } : {}),
    ...cred.blocos,
  }

  /** 422 do serviço antes de qualquer envio: cadastro, pagamentos, transmissão desligada… P15: a venda continua, o número não é gasto. */
  const recusadaAntesDaSefaz = async (corpoRecusa: Record<string, unknown>): Promise<Resposta> => {
    const erros = Array.isArray(corpoRecusa.erros) ? (corpoRecusa.erros as string[]) : [String(corpoRecusa.erro ?? 'recusado')]
    const desligada = erros.some((m) => /desligada|bloqueada/.test(m))
    // Recusa de cadastro de nota que nunca teve chave (nunca foi à SEFAZ): passa a 'rejeitada', e só assim dá para abandonar a venda
    // (o banco só abandona rejeitada). Nota com chave de tentativa anterior NÃO é marcada: aquela tentativa pode ter sido autorizada.
    // Transmissão desligada segue como estava (nada transmite sozinho: o operador emite de novo quando ligarem).
    if (!desligada && !chaveAnterior) {
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'rejeitada', p_xmotivo: erros.join(' | ').slice(0, 500) })
      return erro(422, 'NFC-e recusada antes da SEFAZ', { erros, codigo: 'cadastro' })
    }
    return await sair(erro(422, 'NFC-e recusada antes da SEFAZ', { erros, codigo: desligada ? 'transmissao_desligada' : 'cadastro' }))
  }

  let c: Record<string, unknown>
  let chaveAssinada: string | null = null
  if (contingencia) {
    // FS-06: XML tpEmis 9 assinado na hora e DANFE "EMITIDA EM CONTINGÊNCIA"; não transmite.
    const r = await deps.servico('/v1/nfce/emitir', corpoServico)
    if (r.status === 0) {
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chaveAnterior, p_xmotivo: String(r.corpo.erro ?? '') })
      return { status: 504, corpo: { ...base, motivo: String(r.corpo.erro ?? 'sem resposta') } }
    }
    if (r.status === 422) return await recusadaAntesDaSefaz(r.corpo)
    if (r.status !== 200) return await sair(erro(502, 'falha no serviço fiscal', { erros: [String(r.corpo.erro ?? `HTTP ${r.status}`)] }))
    c = r.corpo as Record<string, unknown>
  } else {
    // Etapa 1: monta, assina e valida no XSD (com a guarda de ambiente: transmissão desligada recusa aqui, antes de assinar).
    const m = await deps.servico('/v1/nfce/montar', { ...corpoServico, para_transmitir: true })
    if (m.status === 0) {
      // Serviço interno fora: a nota fica pendente com o mesmo número; o caixa pode pedir contingência.
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chaveAnterior, p_xmotivo: String(m.corpo.erro ?? '') })
      return { status: 504, corpo: { ...base, chave: chaveAnterior, motivo: String(m.corpo.erro ?? 'sem resposta') } }
    }
    if (m.status === 422) return await recusadaAntesDaSefaz(m.corpo)
    const mc = m.corpo as Record<string, unknown>
    if (m.status !== 200 || typeof mc.chave !== 'string' || typeof mc.xml_base64 !== 'string') {
      return await sair(erro(502, 'falha no serviço fiscal', { erros: [String(mc.erro ?? `HTTP ${m.status}`)] }))
    }
    chaveAssinada = mc.chave
    // O XML assinado desta tentativa fica guardado ANTES de transmitir. Sem ele não se recupera uma nota que a SEFAZ autorizar sem a
    // resposta chegar: se o Storage falhar, nada é transmitido.
    if (!(await guardarXmlTentativa(deps, p.loja_codigo, chaveAssinada, mc.xml_base64))) {
      return await sair(erro(502, 'XML assinado não guardado no Storage: nada foi transmitido', { erros: ['falha ao gravar o XML assinado no Storage'] }))
    }
    // Etapa 2: transmite. Daqui em diante a SEFAZ pode ter recebido a nota: falha ou tempo esgotado deixam a nota pendente COM a chave.
    const t = await deps.servico('/v1/nfce/transmitir', { loja: p.loja_codigo, ambiente, emitente, xml_assinado_base64: mc.xml_base64, ...cred.blocos })
    if (t.status !== 200) {
      const motivo = t.status === 0 ? String(t.corpo.erro ?? 'serviço fiscal sem resposta') : `serviço fiscal respondeu ${t.status}: ${String(t.corpo.erro ?? '')}`.trim()
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chaveAssinada, p_xmotivo: motivo })
      return { status: 504, corpo: { ...base, chave: chaveAssinada, motivo } }
    }
    c = {
      ...mc,
      ...(t.corpo as Record<string, unknown>),
      itens: mc.itens, ibscbs: mc.ibscbs, tributos_aprox: mc.tributos_aprox,
      avisos: [...(Array.isArray(mc.avisos) ? (mc.avisos as string[]) : []), ...(Array.isArray(t.corpo.avisos) ? (t.corpo.avisos as string[]) : [])],
    }
  }

  const situacao = String(c.situacao ?? 'sem_resposta') as SituacaoNfce | 'ja_autorizada'
  const chave = typeof c.chave === 'string' ? c.chave : chaveAssinada

  // A SEFAZ já tem este número autorizado (cStat 204/539) com um XML que não é o desta tentativa: o que vale é um dos XMLs assinados das
  // tentativas anteriores. Recupera pela consulta da chave que a SEFAZ conhece.
  if (situacao === 'ja_autorizada') {
    const chaveAut = typeof c.chave_autorizada === 'string' && CHAVE_44.test(c.chave_autorizada) ? c.chave_autorizada : null
    if (!chaveAut) {
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chave, p_cstat: String(c.cstat ?? ''), p_xmotivo: 'duplicidade na SEFAZ sem chave: consulte' })
      return { status: 504, corpo: { ...base, chave, motivo: 'A SEFAZ já tem uma nota com este número: consulte antes de qualquer outra ação' } }
    }
    const rec = await consultarEAtualizar(deps, { nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente, emitente, chave: chaveAut, blocos: cred.blocos })
    if (!rec.ok || rec.saida.situacao !== 'autorizada') {
      // Não deu para confirmar: segue pendente, com a chave certa, sem liberar abandonar.
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chaveAut, p_cstat: String(c.cstat ?? ''), p_xmotivo: 'A SEFAZ já tem uma nota com este número: consulte' })
      return { status: 504, corpo: { ...base, chave: chaveAut, motivo: 'A SEFAZ já tem uma nota com este número: consulte antes de qualquer outra ação' } }
    }
    const s = rec.saida
    return {
      status: 200,
      corpo: { ...base, situacao: 'autorizada', chave: chaveAut, protocolo: s.protocolo, cstat: s.cstat, motivo: s.motivo, xml_path: s.xml_path ?? null, danfe_path: s.danfe_path ?? null, avisos: s.avisos ?? [] },
    }
  }

  const saida: EmitirSaida = {
    ...base,
    situacao: situacao as SituacaoNfce,
    chave,
    protocolo: (c.protocolo as string) || null,
    cstat: (c.cstat as string) || null,
    motivo: (c.motivo as string) || null,
    avisos: Array.isArray(c.avisos) ? (c.avisos as string[]) : [],
  }

  // Guarda o XML que vale (autorizado, contingência ou denegado) e o DANFE.
  const xmlB64 = (c.xml_base64 as string) || null
  if (chave && xmlB64 && ['autorizada', 'contingencia', 'denegada'].includes(situacao)) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'nfce', 'xml')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(xmlB64), 'application/xml')) saida.xml_path = caminho
    else if (situacao === 'autorizada') saida.avisos.push(AVISO_XML_NAO_GUARDADO)
  }
  const danfeB64 = (c.danfe_pdf_base64 as string) || null
  if (chave && danfeB64) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'danfe', 'pdf')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(danfeB64), 'application/pdf')) saida.danfe_path = caminho
  }

  const situacaoBanco = situacao === 'sem_resposta' ? 'pendente' : situacao
  // Duplicidade (204/539) não troca a chave que já estava na nota: a tentativa anterior pode ser a que a SEFAZ autorizou.
  const chaveGravar = ['204', '539'].includes(String(saida.cstat)) && chaveAnterior ? chaveAnterior : chave
  // As horas da nota autorizada vêm do XML (dhEmi do XML assinado, dhRecbto do protocolo): o banco grava dh_emi e dh_recbto.
  const dhEmi = typeof c.dh_emi === 'string' && c.dh_emi ? c.dh_emi : null
  const dhRecbto = typeof c.data_autorizacao === 'string' && c.data_autorizacao ? c.data_autorizacao : null
  const gravada = await deps.rpcServico('nfce_atualizar', {
    p_nfce_id: p.nfce_id,
    p_situacao: situacaoBanco,
    p_chave: chaveGravar,
    p_protocolo: saida.protocolo,
    p_cstat: saida.cstat,
    p_xmotivo: saida.motivo,
    p_tp_emis: saida.tp_emis,
    p_xml_path: saida.xml_path,
    p_danfe_path: saida.danfe_path,
    p_tributos_aprox: (c.tributos_aprox as { total?: string } | null)?.total ?? null,
    ...(situacao === 'autorizada' || situacao === 'contingencia' ? { ...(dhEmi ? { p_dh_emi: dhEmi } : {}), ...(dhRecbto && situacao === 'autorizada' ? { p_dh_recbto: dhRecbto } : {}) } : {}),
  })
  // Valores de IBS/CBS por item com a versão das tabelas (FS-07): o banco confere com o que gravou.
  if (Array.isArray(c.itens)) {
    await deps.rpcServico('fiscal_registrar_tributos', { p_nfce_id: p.nfce_id, p_itens: c.itens, p_totais: c.ibscbs ?? null })
  }

  // Autorizada na SEFAZ e não registrada no banco: a resposta é "sem resposta" (nota pendente com a chave), e a consulta recupera.
  if (gravada.error && situacao === 'autorizada') return { status: 504, corpo: { ...base, chave: chaveGravar, motivo: AVISO_NAO_GRAVOU_NO_BANCO } }

  const status = situacao === 'sem_resposta' ? 504 : 200
  return { status, corpo: saida }
}
