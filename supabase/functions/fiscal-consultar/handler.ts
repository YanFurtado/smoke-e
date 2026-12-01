// fiscal-consultar: situação da NFC-e na SEFAZ pela chave (lacuna 4 do 04-fiscal: consulta e retransmissão).
// Atualiza a nota no banco quando a SEFAZ diz algo diferente (ex.: autorizada depois de um tempo esgotado). Nota autorizada
// que ficou sem XML: o procNFe é montado com o XML assinado guardado na tentativa (fiscal-comum/recuperar.ts) e o DANFE sai junto.
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import type { PreparoEvento } from '../fiscal-comum/contrato.ts'
import { codigoDoErroRpc, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { erro } from '../fiscal-comum/http.ts'
import { consultarEAtualizar } from '../fiscal-comum/recuperar.ts'
import { validarConsultar } from '../fiscal-comum/validar.ts'

export async function consultar(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarConsultar(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })

  const prep = await deps.rpcUsuario<PreparoEvento>('fiscal_preparar_evento', {
    p_nfce_id: v.valor.nfce_id, p_tipo: 'consulta', p_justificativa: null, p_token: null,
  })
  if (prep.error || !prep.data) {
    const e = prep.error ?? { message: 'NFC-e sem chave para consultar' }
    return erro(statusDoErroRpc(e), e.message, codigoDoErroRpc(e))
  }
  const p = prep.data
  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'consulta bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const r = await consultarEAtualizar(deps, {
    nfce_id: p.nfce_id, loja_codigo: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente, chave: p.chave, blocos: cred.blocos,
  })
  if (!r.ok) return r.falha
  return { status: 200, corpo: r.saida }
}
