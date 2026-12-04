// Consulta uma NFC-e pela chave e atualiza a nota. Usada por fiscal-consultar, pela reemissão (fiscal-emitir) e pela
// duplicidade (cStat 204/539).
//
// - Autorizada: se os XMLs assinados das tentativas ficaram guardados (`<loja>/pendentes/<chave>-<carimbo>-assinado.xml`, um por
//   tentativa), manda TODOS ao nfe-service, que monta o procNFe e o DANFE com o que casar; XML, DANFE e as horas do XML (dhEmi e
//   dhRecbto) vão para a nota.
// - Cancelada: o procEventoNFe vem dentro da própria consulta; registra no evento de cancelamento do sistema
//   (fiscal_registrar_evento), que marca a nota cancelada e ESTORNA a venda na mesma transação.
import type { ConsultarSaida } from './contrato.ts'
import { BUCKET_FISCAL, type Deps } from './deps.ts'
import { AVISO_NAO_GRAVOU_NO_BANCO, AVISO_XML_NAO_GUARDADO, carimbo, caminhoArquivo, caminhoXmlPendente, deBase64, erro, paraBase64, pastaXmlsPendentes } from './http.ts'

export interface AlvoConsulta {
  nfce_id: string
  loja_codigo: string
  ambiente: number
  emitente: Record<string, unknown>
  chave: string
  /** Blocos certificado e csc do nfe-service (credenciaisDaLoja). */
  blocos: Record<string, unknown>
  /** XMLs assinados que a chamada já tem em mãos (ex.: o da contingência, guardado como xml_path da nota), além dos da pasta de pendentes. */
  xmlsExtras?: string[]
}

export type ResultadoConsulta =
  | { ok: true; saida: ConsultarSaida }
  | { ok: false; falha: { status: number; corpo: unknown } }

/** Guarda o XML assinado desta tentativa (um arquivo por tentativa, nunca sobrescreve). Devolve o caminho, ou null se falhou. */
export async function guardarXmlTentativa(deps: Deps, lojaCodigo: string, chave: string, xmlBase64: string): Promise<string | null> {
  const caminho = caminhoXmlPendente(lojaCodigo, chave, carimbo(deps.agora()))
  return (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(xmlBase64), 'application/xml')) ? caminho : null
}

const MAX_XMLS = 10

/** Todos os XMLs assinados guardados para a chave (os mais novos primeiro, no máximo 10), em base64. */
export async function xmlsGuardados(deps: Deps, lojaCodigo: string, chave: string): Promise<{ base64: string[]; avisos: string[] }> {
  let nomes: string[]
  try {
    nomes = await deps.listar(BUCKET_FISCAL, pastaXmlsPendentes(lojaCodigo))
  } catch {
    return { base64: [], avisos: ['Não consegui listar os XMLs assinados guardados: a nota foi atualizada, mas o procNFe não foi montado'] }
  }
  const meus = nomes.filter((n) => n.split('/').pop()!.startsWith(`${chave}-`) && n.endsWith('-assinado.xml')).sort().reverse().slice(0, MAX_XMLS)
  const base64: string[] = []
  for (const caminho of meus) {
    const bytes = await deps.baixar(BUCKET_FISCAL, caminho)
    if (bytes) base64.push(paraBase64(bytes))
  }
  return { base64, avisos: [] }
}

export async function consultarEAtualizar(deps: Deps, a: AlvoConsulta): Promise<ResultadoConsulta> {
  const guardados = await xmlsGuardados(deps, a.loja_codigo, a.chave)
  if (a.xmlsExtras?.length) guardados.base64.push(...a.xmlsExtras)
  const r = await deps.servico('/v1/nfce/consultar', {
    loja: a.loja_codigo, ambiente: a.ambiente, emitente: a.emitente, chave: a.chave,
    ...(guardados.base64.length ? { xmls_assinados_base64: guardados.base64 } : {}),
    ...a.blocos,
  })
  if (r.status === 0) return { ok: false, falha: erro(504, String(r.corpo.erro ?? 'nfe-service sem resposta'), { codigo: 'sem_resposta' }) }
  if (r.status === 422) return { ok: false, falha: erro(422, 'consulta recusada', { erros: (r.corpo.erros as string[]) ?? [] }) }
  if (r.status !== 200) return { ok: false, falha: erro(502, 'falha no serviço fiscal') }

  const c = r.corpo
  const saida: ConsultarSaida = {
    nfce_id: a.nfce_id,
    situacao: String(c.situacao) as ConsultarSaida['situacao'],
    cstat: String(c.cstat ?? ''),
    motivo: String(c.motivo ?? ''),
    protocolo: (c.protocolo as string) || null,
  }
  const avisos: string[] = [...guardados.avisos, ...(Array.isArray(c.avisos) ? (c.avisos as string[]) : [])]
  const dhEmi = typeof c.dh_emi === 'string' && c.dh_emi ? c.dh_emi : null
  const dhRecbto = typeof c.data_autorizacao === 'string' && c.data_autorizacao ? c.data_autorizacao : null

  if (saida.situacao === 'autorizada') {
    let xmlPath: string | null = null
    let danfePath: string | null = null
    if (typeof c.xml_base64 === 'string') {
      const caminho = caminhoArquivo(a.loja_codigo, deps.agora(), a.chave, 'nfce', 'xml')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_base64), 'application/xml')) xmlPath = caminho
      else avisos.push(AVISO_XML_NAO_GUARDADO)
    } else if (!guardados.base64.length && !guardados.avisos.length) {
      avisos.push('O XML assinado desta nota não está guardado: o XML autorizado precisa ser recuperado pelo contador (portal da SEFAZ)')
    }
    if (typeof c.danfe_pdf_base64 === 'string') {
      const caminho = caminhoArquivo(a.loja_codigo, deps.agora(), a.chave, 'danfe', 'pdf')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.danfe_pdf_base64), 'application/pdf')) danfePath = caminho
    }
    saida.xml_path = xmlPath
    saida.danfe_path = danfePath
    if (dhEmi) saida.dh_emi = dhEmi
    const gravada = await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: a.nfce_id, p_situacao: 'autorizada', p_chave: a.chave, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo,
      ...(xmlPath ? { p_xml_path: xmlPath } : {}),
      ...(danfePath ? { p_danfe_path: danfePath } : {}),
      ...(dhEmi ? { p_dh_emi: dhEmi } : {}),
      ...(dhRecbto ? { p_dh_recbto: dhRecbto } : {}),
    })
    // Sem o registro no banco a nota não está autorizada para o sistema: quem chamou consulta de novo.
    if (gravada.error) return { ok: false, falha: erro(504, AVISO_NAO_GRAVOU_NO_BANCO, { codigo: 'sem_resposta' }) }
  } else if (saida.situacao === 'denegada') {
    await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: a.nfce_id, p_situacao: 'denegada', p_chave: a.chave, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo,
    })
  } else if (saida.situacao === 'cancelada') {
    const ev = await deps.eventoDeCancelamento(a.nfce_id)
    if (ev && ev.situacao !== 'registrado') {
      // O sistema tem o evento do cancelamento (a resposta se perdeu): registra o retorno. A nota vira cancelada e a venda é estornada.
      let xmlEvento: string | null = null
      if (typeof c.xml_evento_base64 === 'string') {
        const caminho = caminhoArquivo(a.loja_codigo, deps.agora(), a.chave, 'canc-110111', 'xml')
        if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_evento_base64), 'application/xml')) xmlEvento = caminho
      }
      const reg = await deps.rpcServico('fiscal_registrar_evento', {
        p_evento_id: ev.id,
        p_retorno: {
          ok: true,
          cstat: String(c.cstat_evento ?? saida.cstat),
          xmotivo: saida.motivo,
          protocolo: (typeof c.protocolo_evento === 'string' && c.protocolo_evento) || saida.protocolo,
          xml_path: xmlEvento,
        },
      })
      if (reg.error) {
        await deps.rpcServico('nfce_atualizar', { p_nfce_id: a.nfce_id, p_situacao: 'cancelada', p_chave: a.chave, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo })
        avisos.push('A nota está cancelada na SEFAZ, mas a venda não foi estornada: cancele a venda em DAVs emitidos')
      } else {
        saida.venda_estornada = true
      }
    } else if (!ev) {
      // Cancelada fora do sistema (portal da SEFAZ, contador): não há evento nosso para registrar.
      await deps.rpcServico('nfce_atualizar', { p_nfce_id: a.nfce_id, p_situacao: 'cancelada', p_chave: a.chave, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo })
      avisos.push('A nota foi cancelada fora do sistema: a venda não foi estornada, cancele a venda em DAVs emitidos')
    }
  }
  if (avisos.length) saida.avisos = avisos
  return { ok: true, saida }
}
