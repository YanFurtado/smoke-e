// fiscal-consultar: situação da NFC-e na SEFAZ pela chave (lacuna 4 do 04-fiscal: consulta e retransmissão).
// Atualiza a nota no banco quando a SEFAZ diz algo diferente (ex.: autorizada depois de um tempo esgotado).
import type { ConsultarSaida, PreparoEvento } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { erro } from '../fiscal-comum/http.ts'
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
    return erro(statusDoErroRpc(e), e.message)
  }
  const p = prep.data
  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'consulta bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const r = await deps.servico('/v1/nfce/consultar', {
    loja: p.loja_codigo, ambiente: p.ambiente, emitente: p.emitente, chave: p.chave, ...cred.blocos,
  })
  if (r.status === 0) return erro(504, String(r.corpo.erro ?? 'nfe-service sem resposta'))
  if (r.status === 422) return erro(422, 'consulta recusada', { erros: (r.corpo.erros as string[]) ?? [] })
  if (r.status !== 200) return erro(502, 'falha no serviço fiscal')

  const c = r.corpo
  const saida: ConsultarSaida = {
    nfce_id: p.nfce_id,
    situacao: String(c.situacao) as ConsultarSaida['situacao'],
    cstat: String(c.cstat ?? ''),
    motivo: String(c.motivo ?? ''),
    protocolo: (c.protocolo as string) || null,
  }
  if (['autorizada', 'cancelada', 'denegada'].includes(saida.situacao)) {
    await deps.rpcServico('nfce_atualizar', {
      p_nfce_id: p.nfce_id, p_situacao: saida.situacao, p_protocolo: saida.protocolo, p_cstat: saida.cstat, p_xmotivo: saida.motivo,
    })
  }
  return { status: 200, corpo: saida }
}
