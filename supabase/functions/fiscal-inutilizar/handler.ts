// fiscal-inutilizar: inutiliza faixa de números da série (FS-02, telas N07/H25). Número rejeitado de
// venda abandonada (P15) entra na fila de inutilização assistida; o banco confere a faixa (não pode
// ter nota autorizada nem em contingência) e a permissão fiscal.inutilizar.
import type { InutilizarSaida, PreparoInutilizacao } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { BUCKET_FISCAL, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { deBase64, erro } from '../fiscal-comum/http.ts'
import { validarInutilizar } from '../fiscal-comum/validar.ts'

export async function inutilizar(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarInutilizar(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  const e = v.valor

  const prep = await deps.rpcUsuario<PreparoInutilizacao>('fiscal_preparar_inutilizacao', {
    p_loja_id: e.loja_id, p_serie: e.serie, p_numero_inicial: e.numero_inicial, p_numero_final: e.numero_final,
    p_justificativa: e.justificativa, p_token: e.token_autorizacao ?? null,
  })
  if (prep.error || !prep.data) {
    const x = prep.error ?? { message: 'inutilização não preparada' }
    return erro(statusDoErroRpc(x), x.message)
  }
  const p = prep.data
  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'inutilização bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const r = await deps.servico('/v1/nfce/inutilizar', {
    loja: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente,
    serie: e.serie, numero_inicial: e.numero_inicial, numero_final: e.numero_final, justificativa: e.justificativa,
    ...cred.blocos,
  })
  if (r.status === 0) return erro(504, String(r.corpo.erro ?? 'nfe-service sem resposta'))
  if (r.status === 422) return erro(422, 'inutilização recusada antes da SEFAZ', { erros: (r.corpo.erros as string[]) ?? [] })
  if (r.status !== 200) return erro(502, 'falha no serviço fiscal')

  const c = r.corpo
  const saida: InutilizarSaida = {
    inutilizacao_id: p.inutilizacao_id,
    inutilizada: c.inutilizada === true,
    cstat: String(c.cstat ?? ''),
    motivo: String(c.motivo ?? ''),
    protocolo: (c.protocolo as string) || null,
    xml_path: null,
  }
  if (saida.inutilizada && typeof c.xml_evento_base64 === 'string') {
    const caminho = `${p.loja_codigo}/inutilizacao/serie-${e.serie}-${e.numero_inicial}-${e.numero_final}.xml`
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(c.xml_evento_base64), 'application/xml')) saida.xml_path = caminho
  }
  await deps.rpcServico('fiscal_registrar_inutilizacao', {
    p_inutilizacao_id: p.inutilizacao_id,
    p_retorno: { ok: saida.inutilizada, cstat: saida.cstat, xmotivo: saida.motivo, protocolo: saida.protocolo, xml_path: saida.xml_path },
  })
  return { status: 200, corpo: saida }
}
