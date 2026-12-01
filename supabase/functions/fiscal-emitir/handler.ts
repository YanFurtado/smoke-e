// fiscal-emitir: emite a NFC-e de uma venda finalizada (FS-01, FS-06, FS-07).
//
// Fluxo: usuário do JWT → fiscal_preparar_emissao (como o usuário: confere a loja e nfce.vender,
// monta o payload com IBS/CBS e Lei 12.741 gravados por item, hora do servidor) → segredos
// cifrados + .pfx (service_role) → nfe-service /v1/nfce/emitir → XML e DANFE no Storage →
// nfce_atualizar (service_role). A série e o número já vieram do banco (série do terminal, P8).
//
// Reemissão do mesmo número (revisão do N07):
// - o cNF da chave anterior vai no payload (nota.cnf): a chave não muda a cada tentativa. Sem isso cada tentativa sorteia outro
//   cNF, a SEFAZ devolve 539 (duplicidade com diferença na chave) e a nota pode já estar autorizada com a chave anterior;
// - nota `pendente` com chave (a SEFAZ não respondeu): antes de enviar de novo, consulta a chave. Autorizada: recupera (procNFe e
//   DANFE montados com o XML assinado que ficou guardado). "Não encontrada": segue e reenvia. Qualquer outra coisa: não reenvia;
// - o XML assinado de toda tentativa sem resposta fica no Storage (`<loja>/pendentes/<chave>-assinado.xml`): é o que vale se a
//   SEFAZ tiver autorizado a nota.
import type { EmitirSaida, PreparoEmissao, SituacaoNfce } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { BUCKET_FISCAL, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { caminhoArquivo, deBase64, erro } from '../fiscal-comum/http.ts'
import { consultarEAtualizar, guardarXmlPendente } from '../fiscal-comum/recuperar.ts'
import { validarEmitir } from '../fiscal-comum/validar.ts'

const CHAVE_44 = /^\d{44}$/

export async function emitir(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  const usuario = await deps.usuario()
  if (!usuario) return erro(401, 'não autenticado')
  const v = validarEmitir(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })

  // Antes de preparar: a situação e a chave da tentativa anterior (como o usuário: a RLS vale).
  const anterior = await deps.lerComoUsuario<{ situacao: string; chave: string | null }>('nfce', 'situacao, chave', { id: v.valor.nfce_id })
  const chaveAnterior = anterior?.chave && CHAVE_44.test(anterior.chave) ? anterior.chave : null

  const prep = await deps.rpcUsuario<PreparoEmissao>('fiscal_preparar_emissao', {
    p_nfce_id: v.valor.nfce_id,
    p_contingencia: v.valor.contingencia ?? null,
  })
  if (prep.error || !prep.data) {
    const e = prep.error ?? { message: 'preparo da NFC-e vazio' }
    return erro(statusDoErroRpc(e), e.message)
  }
  const p = prep.data

  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'emissão bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const base: EmitirSaida = {
    nfce_id: p.nfce_id, situacao: 'sem_resposta', serie: p.serie, numero: p.numero, chave: null, protocolo: null,
    cstat: null, motivo: null, xml_path: null, danfe_path: null, tp_emis: v.valor.contingencia ? 9 : 1, avisos: [],
  }
  const payload = p.payload as { nota?: Record<string, unknown>; emitente?: Record<string, unknown>; ambiente?: number }

  // Pendente com chave: a SEFAZ pode ter autorizado e a resposta se perdeu. Consulta antes de enviar de novo.
  if (chaveAnterior && anterior?.situacao === 'pendente' && !v.valor.contingencia) {
    const c = await consultarEAtualizar(deps, {
      nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente: Number(payload.ambiente ?? 2),
      emitente: (payload.emitente ?? {}) as Record<string, unknown>, chave: chaveAnterior, blocos: cred.blocos,
    })
    if (!c.ok) return c.falha.status === 504 ? { status: 504, corpo: { ...base, chave: chaveAnterior, motivo: 'A SEFAZ não respondeu: consulte antes de emitir de novo' } } : c.falha
    const s = c.saida
    if (s.situacao === 'autorizada' || s.situacao === 'denegada') {
      return {
        status: 200,
        corpo: { ...base, situacao: s.situacao, chave: chaveAnterior, protocolo: s.protocolo, cstat: s.cstat, motivo: s.motivo, xml_path: s.xml_path ?? null, danfe_path: s.danfe_path ?? null, avisos: s.avisos ?? [] },
      }
    }
    if (s.situacao !== 'nao_encontrada') {
      return { status: 504, corpo: { ...base, chave: chaveAnterior, cstat: s.cstat, motivo: `A SEFAZ respondeu "${s.motivo || s.situacao}": consulte antes de emitir de novo` } }
    }
    // "Não encontrada": a SEFAZ nunca recebeu a nota. Pode enviar.
  }

  const r = await deps.servico('/v1/nfce/emitir', {
    ...p.payload,
    ...(chaveAnterior ? { nota: { ...(payload.nota ?? {}), cnf: chaveAnterior.slice(35, 43) } } : {}),
    ...cred.blocos,
  })

  if (r.status === 0) {
    // Serviço interno fora: a nota fica pendente com o mesmo número; o caixa pode pedir contingência.
    await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_xmotivo: String(r.corpo.erro ?? '') })
    return { status: 504, corpo: { ...base, motivo: String(r.corpo.erro ?? 'sem resposta') } }
  }
  if (r.status === 422) {
    // Recusado antes da SEFAZ (cadastro, pagamentos, transmissão desligada). P15: a venda continua e o
    // gerente corrige o produto no HOST; o número não é gasto na SEFAZ.
    const erros = Array.isArray(r.corpo.erros) ? (r.corpo.erros as string[]) : [String(r.corpo.erro ?? 'recusado')]
    const desligada = erros.some((m) => /desligada|bloqueada/.test(m))
    // Recusa de cadastro de nota que nunca teve chave (nunca foi à SEFAZ): passa a 'rejeitada', e só assim dá para abandonar a
    // venda (abandonar_nfce_rejeitada só vale para rejeitada). Nota com chave de tentativa anterior NÃO é marcada: aquela tentativa
    // pode ter sido autorizada, e 'rejeitada' liberaria abandonar e inutilizar um número autorizado. Transmissão desligada segue
    // 'pendente' (nada transmite sozinho: o operador emite de novo quando ligarem).
    if (!desligada && !chaveAnterior) {
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'rejeitada', p_xmotivo: erros.join(' | ').slice(0, 500) })
    }
    return erro(422, 'NFC-e recusada antes da SEFAZ', { erros, codigo: desligada ? 'transmissao_desligada' : 'cadastro' })
  }
  if (r.status !== 200) return erro(502, 'falha no serviço fiscal', { erros: [String(r.corpo.erro ?? `HTTP ${r.status}`)] })

  const c = r.corpo as Record<string, unknown>
  const situacao = String(c.situacao ?? 'sem_resposta') as SituacaoNfce | 'ja_autorizada'
  const chave = typeof c.chave === 'string' ? c.chave : null

  // A SEFAZ já tem este número autorizado (cStat 204/539) com um XML que não é o desta tentativa: o que vale é o XML assinado
  // da tentativa anterior. Recupera pela consulta da chave que a SEFAZ conhece.
  if (situacao === 'ja_autorizada') {
    const chaveAut = typeof c.chave_autorizada === 'string' && CHAVE_44.test(c.chave_autorizada) ? c.chave_autorizada : null
    if (!chaveAut) {
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_xmotivo: 'duplicidade na SEFAZ sem chave: consulte' })
      return { status: 504, corpo: { ...base, chave, motivo: 'A SEFAZ já tem uma nota com este número: consulte antes de qualquer outra ação' } }
    }
    const rec = await consultarEAtualizar(deps, {
      nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente: Number(payload.ambiente ?? 2),
      emitente: (payload.emitente ?? {}) as Record<string, unknown>, chave: chaveAut, blocos: cred.blocos,
    })
    if (!rec.ok || rec.saida.situacao !== 'autorizada') {
      // Não deu para confirmar: segue pendente, com a chave certa, sem liberar abandonar.
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_chave: chaveAut, p_xmotivo: 'A SEFAZ já tem uma nota com este número: consulte' })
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

  // Sem resposta da SEFAZ: guarda o XML assinado que foi enviado. Se a SEFAZ tiver autorizado, é com ele que se monta o procNFe.
  if (situacao === 'sem_resposta' && chave && typeof c.xml_assinado_base64 === 'string') {
    if (!(await guardarXmlPendente(deps, p.loja_codigo, chave, c.xml_assinado_base64))) saida.avisos.push('XML assinado não guardado no Storage')
  }

  // Guarda o XML que vale (autorizado, contingência ou denegado) e o DANFE.
  const xmlB64 = (c.xml_base64 as string) || null
  if (chave && xmlB64 && ['autorizada', 'contingencia', 'denegada'].includes(situacao)) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'nfce', 'xml')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(xmlB64), 'application/xml')) saida.xml_path = caminho
  }
  const danfeB64 = (c.danfe_pdf_base64 as string) || null
  if (chave && danfeB64) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'danfe', 'pdf')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(danfeB64), 'application/pdf')) saida.danfe_path = caminho
  }

  const situacaoBanco = situacao === 'sem_resposta' ? 'pendente' : situacao
  // Duplicidade (204/539) não troca a chave que já estava na nota: a tentativa anterior pode ser a que a SEFAZ autorizou.
  const chaveGravar = ['204', '539'].includes(String(saida.cstat)) && chaveAnterior ? chaveAnterior : chave
  await deps.rpcServico('nfce_atualizar', {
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
  })
  // Valores de IBS/CBS por item com a versão das tabelas (FS-07): o banco confere com o que gravou.
  if (Array.isArray(c.itens)) {
    await deps.rpcServico('fiscal_registrar_tributos', { p_nfce_id: p.nfce_id, p_itens: c.itens, p_totais: c.ibscbs ?? null })
  }

  const status = situacao === 'sem_resposta' ? 504 : 200
  return { status, corpo: saida }
}
