// Consulta uma NFC-e pela chave e atualiza a nota. Usada por fiscal-consultar, pela reemissão (fiscal-emitir) e pela
// duplicidade (cStat 204/539). Quando a SEFAZ diz "autorizada" e o XML assinado da tentativa ficou guardado
// (`<loja>/pendentes/<chave>-assinado.xml`), o nfe-service monta o procNFe e o DANFE e eles vão para o Storage:
// uma nota autorizada cuja resposta se perdeu volta a ter XML e DANFE.
import type { ConsultarSaida } from './contrato.ts'
import { BUCKET_FISCAL, type Deps } from './deps.ts'
import { caminhoArquivo, caminhoXmlPendente, deBase64, erro, paraBase64 } from './http.ts'

export interface AlvoConsulta {
  nfce_id: string
  loja_codigo: string
  ambiente: number
  emitente: Record<string, unknown>
  chave: string
  /** Blocos certificado e csc do nfe-service (credenciaisDaLoja). */
  blocos: Record<string, unknown>
}

export type ResultadoConsulta =
  | { ok: true; saida: ConsultarSaida }
  | { ok: false; falha: { status: number; corpo: unknown } }

export async function guardarXmlPendente(deps: Deps, lojaCodigo: string, chave: string, xmlBase64: string): Promise<boolean> {
  return await deps.gravar(BUCKET_FISCAL, caminhoXmlPendente(lojaCodigo, chave), deBase64(xmlBase64), 'application/xml')
}

export async function consultarEAtualizar(deps: Deps, a: AlvoConsulta): Promise<ResultadoConsulta> {
  const guardado = await deps.baixar(BUCKET_FISCAL, caminhoXmlPendente(a.loja_codigo, a.chave))
  const r = await deps.servico('/v1/nfce/consultar', {
    loja: a.loja_codigo, ambiente: a.ambiente, emitente: a.emitente, chave: a.chave,
    ...(guardado ? { xml_assinado_base64: paraBase64(guardado) } : {}),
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
  const avisos: string[] = Array.isArray(c.avisos) ? (c.avisos as string[]) : []
  let xmlPath: string | null = null
  let danfePath: string | null = null
  if (saida.situacao === 'autorizada') {
    if (typeof c.xml_base64 === 'string') {
      const caminho = caminhoArquivo(a.loja_codigo, deps.agora(), a.chave, 'nfce', 'xml')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_base64), 'application/xml')) xmlPath = caminho
    } else if (!guardado) {
      avisos.push('O XML assinado desta nota não está guardado: o XML autorizado precisa ser recuperado pelo contador (portal da SEFAZ)')
    }
    if (typeof c.danfe_pdf_base64 === 'string') {
      const caminho = caminhoArquivo(a.loja_codigo, deps.agora(), a.chave, 'danfe', 'pdf')
      if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.danfe_pdf_base64), 'application/pdf')) danfePath = caminho
    }
    saida.xml_path = xmlPath
    saida.danfe_path = danfePath
  }
  if (avisos.length) saida.avisos = avisos
  if (['autorizada', 'cancelada', 'denegada'].includes(saida.situacao)) {
    await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: a.nfce_id, p_situacao: saida.situacao, p_chave: a.chave, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo,
      ...(xmlPath ? { p_xml_path: xmlPath } : {}),
      ...(danfePath ? { p_danfe_path: danfePath } : {}),
    })
  }
  return { ok: true, saida }
}
