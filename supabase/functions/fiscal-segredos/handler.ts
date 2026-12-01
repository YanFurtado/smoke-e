// fiscal-segredos (H25): recebe UMA vez o CSC ou o certificado A1 + senha digitados no HOST › Fiscal,
// cifra no nfe-service (chave só lá), confere o certificado, guarda o .pfx no bucket privado e grava só
// o cifrado no banco. Nunca devolve CSC nem senha. Quem pode: usuário com fiscal.configurar na loja
// (config_fiscal já confere isso).
import { BUCKET_CERTIFICADOS, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { deBase64, erro } from '../fiscal-comum/http.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SegredosEntrada {
  acao: 'csc' | 'certificado'
  loja_id: string
  csc_id?: string
  csc?: string
  pfx_base64?: string
  senha?: string
  /** Token de autorizar('fiscal.configurar', ...) quando quem está logado não tem a permissão. */
  token_autorizacao?: string | null
}

export function validarSegredos(corpo: unknown): { ok: true; valor: SegredosEntrada } | { ok: false; erros: string[] } {
  const o = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>
  const erros: string[] = []
  if (o.acao !== 'csc' && o.acao !== 'certificado') erros.push('acao deve ser csc ou certificado')
  if (typeof o.loja_id !== 'string' || !UUID.test(o.loja_id)) erros.push('loja_id deve ser um id (uuid)')
  if (o.acao === 'csc') {
    if (typeof o.csc_id !== 'string' || !/^\d{1,6}$/.test(o.csc_id)) erros.push('csc_id com até 6 dígitos')
    if (typeof o.csc !== 'string' || !/^[A-Za-z0-9-]{16,36}$/.test(o.csc)) erros.push('csc com 16 a 36 letras e números')
  }
  if (o.acao === 'certificado') {
    if (typeof o.pfx_base64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(o.pfx_base64) || o.pfx_base64.length > 90_000) {
      erros.push('pfx_base64 inválido (arquivo .pfx de até 64 KB)')
    }
    if (typeof o.senha !== 'string' || o.senha.length === 0 || o.senha.length > 128) erros.push('senha do certificado obrigatória')
  }
  if (o.token_autorizacao !== undefined && o.token_autorizacao !== null && (typeof o.token_autorizacao !== 'string' || !UUID.test(o.token_autorizacao))) {
    erros.push('token_autorizacao inválido')
  }
  return erros.length ? { ok: false, erros } : { ok: true, valor: o as unknown as SegredosEntrada }
}

function carimbo(agora: Date): string {
  return agora.toISOString().replace(/\D/g, '').slice(0, 14)
}

export async function segredos(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarSegredos(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  const e = v.valor

  // 0820: confere fiscal.configurar (ou o token da senha do supervisor) e registra em autorizacoes quem trocou.
  // Fica antes de qualquer chamada ao nfe-service: sem permissão, nada é cifrado nem conferido.
  const pode = await deps.rpcUsuario('fiscal_autorizar_segredos', { p_loja_id: e.loja_id, p_acao: e.acao, p_token: e.token_autorizacao ?? null })
  if (pode.error) return erro(statusDoErroRpc(pode.error), pode.error.message, pode.error.code === 'P0001' && /senha/i.test(pode.error.message) ? { codigo: 'senha_supervisor' } : {})
  const loja = await deps.lerComoUsuario<{ codigo: string }>('lojas', 'codigo', { id: e.loja_id })
  if (!loja?.codigo) return erro(404, 'loja não encontrada')

  if (e.acao === 'csc') {
    const c = await deps.servico('/v1/segredos/cifrar', { loja: loja.codigo, proposito: 'csc', valor: e.csc })
    if (c.status !== 200 || typeof c.corpo.cifrado !== 'string') return erro(c.status === 0 ? 504 : 502, 'serviço fiscal não cifrou o CSC')
    const g = await deps.rpcServico('fiscal_gravar_segredos', { p_loja_id: e.loja_id, p_dados: { csc: c.corpo.cifrado, csc_id: e.csc_id } })
    if (g.error) return erro(500, 'falha ao gravar o CSC')
    return { status: 200, corpo: { ok: true } }
  }

  const s = await deps.servico('/v1/segredos/cifrar', { loja: loja.codigo, proposito: 'certificado_senha', valor: e.senha })
  if (s.status !== 200 || typeof s.corpo.cifrado !== 'string') return erro(s.status === 0 ? 504 : 502, 'serviço fiscal não cifrou a senha')
  const senhaCifrada = s.corpo.cifrado

  const val = await deps.servico('/v1/certificado/validar', {
    loja: loja.codigo,
    certificado: { origem: 'requisicao', pfx_base64: e.pfx_base64, senha_cifrada: senhaCifrada },
  })
  if (val.status !== 200) return erro(val.status === 0 ? 504 : 422, 'certificado não conferido', { erros: (val.corpo.erros as string[]) ?? [] })
  if (val.corpo.valido !== true) return erro(422, String(val.corpo.motivo ?? 'certificado inválido'))

  const caminho = `${loja.codigo}/a1-${carimbo(deps.agora())}.pfx`
  if (!(await deps.gravar(BUCKET_CERTIFICADOS, caminho, deBase64(e.pfx_base64!), 'application/x-pkcs12'))) {
    return erro(500, 'falha ao guardar o certificado')
  }
  const titular = typeof val.corpo.titular === 'string' ? val.corpo.titular : null
  const validade = typeof val.corpo.valido_ate === 'string' ? val.corpo.valido_ate : null
  const g = await deps.rpcServico('fiscal_gravar_segredos', {
    p_loja_id: e.loja_id,
    p_dados: { certificado_path: caminho, certificado_senha: senhaCifrada, certificado_titular: titular, certificado_validade: validade },
  })
  if (g.error) return erro(500, 'falha ao gravar o certificado')
  return { status: 200, corpo: { titular, validade } }
}
