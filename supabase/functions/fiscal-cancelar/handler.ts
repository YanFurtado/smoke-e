// fiscal-cancelar: cancelamento da NFC-e (FS-08, tela N06). Evento 110111, ou 110112 por substituição.
// O banco confere tudo o que é regra antes (fiscal_preparar_evento, como o usuário): justificativa,
// prazo da UF pela hora do servidor, nota autorizada e a senha do supervisor (token de autorizar()).
import type { CancelarSaida, PreparoEvento } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { BUCKET_FISCAL, codigoDoErroRpc, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { caminhoArquivo, deBase64, erro } from '../fiscal-comum/http.ts'
import { validarCancelar } from '../fiscal-comum/validar.ts'

export async function cancelar(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarCancelar(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  const e = v.valor

  const prep = await deps.rpcUsuario<PreparoEvento>('fiscal_preparar_evento', {
    p_nfce_id: e.nfce_id,
    p_tipo: e.chave_substituta ? 'cancelamento_substituicao' : 'cancelamento',
    p_justificativa: e.justificativa,
    p_token: e.token_autorizacao ?? null,
  })
  if (prep.error || !prep.data) {
    const x = prep.error ?? { message: 'cancelamento não preparado' }
    return erro(statusDoErroRpc(x), x.message, codigoDoErroRpc(x))
  }
  const p = prep.data
  if (!p.evento_id || !p.protocolo) return erro(422, 'só NFC-e autorizada pode ser cancelada')

  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'cancelamento bloqueado', { erros: cred.erros, codigo: 'sem_certificado' })

  const r = await deps.servico('/v1/nfce/cancelar', {
    loja: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente,
    chave: p.chave, protocolo: p.protocolo, justificativa: e.justificativa,
    ...(e.chave_substituta ? { chave_substituta: e.chave_substituta } : {}),
    ...cred.blocos,
  })
  // Sem resposta o cancelamento pode ter sido registrado na SEFAZ: a tela manda consultar antes de tentar de novo (codigo sem_resposta).
  if (r.status === 0) return erro(504, String(r.corpo.erro ?? 'nfe-service sem resposta'), { codigo: 'sem_resposta' })
  if (r.status === 422) return erro(422, 'cancelamento recusado antes da SEFAZ', { erros: (r.corpo.erros as string[]) ?? [] })
  if (r.status !== 200) return erro(502, 'falha no serviço fiscal')

  const c = r.corpo
  // O serviço não conseguiu falar com a SEFAZ no cancelamento: o evento pode ter sido registrado. 504 e a tela manda consultar.
  if (c.sem_resposta === true) return erro(504, String(c.motivo ?? 'sem resposta da SEFAZ'), { codigo: 'sem_resposta' })
  const saida: CancelarSaida = {
    nfce_id: p.nfce_id,
    evento_id: p.evento_id,
    cancelada: c.cancelada === true,
    tipo_evento: c.tipo_evento === '110112' ? '110112' : '110111',
    cstat: String(c.cstat ?? ''),
    motivo: String(c.motivo ?? ''),
    protocolo: (c.protocolo as string) || null,
    xml_evento_path: null,
    // cStat 573 (duplicidade de evento): já estava cancelada; o nfe-service confirmou pela consulta da chave e não tem o XML do evento.
    ...(c.ja_cancelada === true ? { ja_cancelada: true } : {}),
  }
  if (saida.cancelada && typeof c.xml_evento_base64 === 'string') {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), p.chave, `canc-${saida.tipo_evento}`, 'xml')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_evento_base64), 'application/xml')) saida.xml_evento_path = caminho
  }
  await deps.rpcServico('fiscal_registrar_evento', {
    p_evento_id: p.evento_id,
    p_retorno: { ok: saida.cancelada, cstat: saida.cstat, xmotivo: saida.motivo, protocolo: saida.protocolo, xml_path: saida.xml_evento_path },
  })
  return { status: 200, corpo: saida }
}
