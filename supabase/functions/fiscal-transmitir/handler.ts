// fiscal-transmitir (FS-06, N05): transmite à SEFAZ a NFC-e que saiu em contingência offline (tpEmis 9), com o XML assinado que a
// fiscal-emitir guardou (xml_path). É o "Transmitir agora" da fila de contingência. NÃO há emissão nova aqui: o número, a chave e o XML
// são os da nota.
//
// Ordem (a mesma regra da reemissão, P15): 1) consulta a chave na SEFAZ, porque uma transmissão anterior pode ter sido autorizada e a
// resposta se perdido (transmitir de novo daria 539); 2) só se a SEFAZ disser que não conhece a nota, transmite; 3) autorizada: grava XML
// (procNFe) e DANFE no bucket e passa a nota para 'autorizada' (nfce_atualizar aceita contingencia → autorizada).
//
// A SEFAZ recusar a nota (rejeição) NÃO muda a situação: a nota continua em 'contingencia' com o cStat e o motivo, e a venda (já finalizada)
// não é tocada. O que fazer com uma nota de contingência rejeitada (corrigir e reemitir? inutilizar o número?) depende do contador: a confirmar.
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import type { PreparoEvento, TransmitirSaida } from '../fiscal-comum/contrato.ts'
import { BUCKET_FISCAL, codigoDoErroRpc, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { AVISO_NAO_GRAVOU_NO_BANCO, AVISO_XML_NAO_GUARDADO, caminhoArquivo, deBase64, erro, paraBase64 } from '../fiscal-comum/http.ts'
import { consultarEAtualizar } from '../fiscal-comum/recuperar.ts'
import { validarConsultar } from '../fiscal-comum/validar.ts'

interface NotaDaFila {
  situacao: string
  chave: string | null
  xml_path: string | null
}

export async function transmitirContingencia(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarConsultar(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  const nfceId = v.valor.nfce_id

  // Como o usuário: a RLS por loja vale (nota de outra loja é 404).
  const nota = await deps.lerComoUsuario<NotaDaFila>('nfce', 'situacao, chave, xml_path', { id: nfceId })
  if (!nota) return erro(404, 'NFC-e não encontrada')
  if (nota.situacao === 'autorizada') {
    const saida: TransmitirSaida = { nfce_id: nfceId, situacao: 'autorizada', cstat: '100', motivo: 'A nota já está autorizada', protocolo: null }
    return { status: 200, corpo: saida }
  }
  if (nota.situacao !== 'contingencia') return erro(422, 'Só a NFC-e emitida em contingência é transmitida por aqui', { codigo: 'nfce_situacao' })
  if (!nota.chave || !nota.xml_path) {
    return erro(422, 'Esta NFC-e em contingência não tem o XML assinado guardado: fale com o suporte', { codigo: 'sem_xml' })
  }

  const prep = await deps.rpcUsuario<PreparoEvento>('fiscal_preparar_evento', { p_nfce_id: nfceId, p_tipo: 'consulta', p_justificativa: null, p_token: null })
  if (prep.error || !prep.data) {
    const e = prep.error ?? { message: 'NFC-e sem chave' }
    return erro(statusDoErroRpc(e), e.message, codigoDoErroRpc(e))
  }
  const p = prep.data
  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'transmissão bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const bytes = await deps.baixar(BUCKET_FISCAL, nota.xml_path)
  if (!bytes) return erro(422, 'O XML assinado da contingência não foi achado no armazenamento: fale com o suporte', { codigo: 'sem_xml' })
  const xmlBase64 = paraBase64(bytes)

  const alvo = { nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente, chave: p.chave, blocos: cred.blocos, xmlsExtras: [xmlBase64] }

  // 1) a SEFAZ já conhece a nota?
  const antes = await consultarEAtualizar(deps, alvo)
  if (!antes.ok) return antes.falha
  const a = antes.saida
  if (a.situacao === 'autorizada' || a.situacao === 'denegada' || a.situacao === 'cancelada') {
    const saida: TransmitirSaida = { ...a, situacao: a.situacao }
    return { status: 200, corpo: saida }
  }
  if (a.situacao !== 'nao_encontrada') {
    return erro(504, `A SEFAZ respondeu "${a.motivo || a.situacao}" à consulta: tente de novo em instantes`, { codigo: 'sem_resposta' })
  }

  // 2) transmite o XML assinado da contingência
  const t = await deps.servico('/v1/nfce/transmitir', { loja: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente, xml_assinado_base64: xmlBase64, ...cred.blocos })
  if (t.status === 0) return erro(504, String(t.corpo.erro ?? 'serviço fiscal sem resposta'), { codigo: 'sem_resposta' })
  if (t.status === 422) return erro(422, 'transmissão recusada pelo serviço fiscal', { erros: (t.corpo.erros as string[]) ?? [] })
  if (t.status !== 200) return erro(502, 'falha no serviço fiscal')

  const c = t.corpo
  const situacao = String(c.situacao ?? 'sem_resposta')
  const cstat = String(c.cstat ?? '')
  const motivo = String(c.motivo ?? '')
  const protocolo = (c.protocolo as string) || null
  const avisos: string[] = Array.isArray(c.avisos) ? (c.avisos as string[]) : []
  const dhEmi = typeof c.dh_emi === 'string' && c.dh_emi ? c.dh_emi : null
  const dhRecbto = typeof c.data_autorizacao === 'string' && c.data_autorizacao ? c.data_autorizacao : null

  if (situacao === 'autorizada') {
    let xmlPath: string | null = null
    let danfePath: string | null = null
    if (typeof c.xml_base64 === 'string') {
      const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), p.chave, 'nfce', 'xml')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_base64), 'application/xml')) xmlPath = caminho
    }
    if (typeof c.danfe_pdf_base64 === 'string') {
      const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), p.chave, 'danfe', 'pdf')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.danfe_pdf_base64), 'application/pdf')) danfePath = caminho
    }
    if (!xmlPath) avisos.push(AVISO_XML_NAO_GUARDADO)
    const gravada = await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: p.nfce_id, p_situacao: 'autorizada', p_chave: p.chave, p_protocolo: protocolo, p_cstat: cstat, p_xmotivo: motivo,
      ...(xmlPath ? { p_xml_path: xmlPath } : {}),
      ...(danfePath ? { p_danfe_path: danfePath } : {}),
      ...(dhEmi ? { p_dh_emi: dhEmi } : {}),
      ...(dhRecbto ? { p_dh_recbto: dhRecbto } : {}),
    })
    // O banco não registrou: a nota segue na fila e a próxima tentativa acha a autorização na consulta (passo 1).
    if (gravada.error) return erro(504, AVISO_NAO_GRAVOU_NO_BANCO, { codigo: 'sem_resposta' })
    const saida: TransmitirSaida = { nfce_id: p.nfce_id, situacao: 'autorizada', cstat, motivo, protocolo, xml_path: xmlPath, danfe_path: danfePath, ...(dhEmi ? { dh_emi: dhEmi } : {}) }
    if (avisos.length) saida.avisos = avisos
    return { status: 200, corpo: saida }
  }

  if (situacao === 'denegada') {
    await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'denegada', p_chave: p.chave, p_protocolo: protocolo, p_cstat: cstat, p_xmotivo: motivo })
    const saida: TransmitirSaida = { nfce_id: p.nfce_id, situacao: 'denegada', cstat, motivo, protocolo }
    return { status: 200, corpo: saida }
  }

  if (situacao === 'ja_autorizada') {
    // Duplicidade (204/539): a SEFAZ já tem a nota. Consulta de novo (agora autorizada) para gravar XML e DANFE.
    const dep = await consultarEAtualizar(deps, alvo)
    if (dep.ok && dep.saida.situacao === 'autorizada') {
      const saida: TransmitirSaida = { ...dep.saida, situacao: 'autorizada' }
      return { status: 200, corpo: saida }
    }
    return erro(504, 'A SEFAZ já tem uma nota com este número: consulte de novo em instantes', { codigo: 'sem_resposta' })
  }

  if (situacao === 'rejeitada') {
    // Fica na fila, com o motivo (a venda já está finalizada). Definir o que fazer com a rejeição é decisão do contador: a confirmar.
    await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'contingencia', p_chave: p.chave, p_cstat: cstat, p_xmotivo: motivo })
    const saida: TransmitirSaida = { nfce_id: p.nfce_id, situacao: 'contingencia', cstat, motivo, protocolo: null, recusada: true }
    return { status: 200, corpo: saida }
  }

  // sem_resposta (ou qualquer outra): a nota segue como está; a tela tenta de novo.
  return erro(504, motivo || 'A SEFAZ não respondeu', { codigo: 'sem_resposta' })
}
