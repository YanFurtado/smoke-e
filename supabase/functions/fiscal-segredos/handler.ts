// fiscal-segredos (H25): recebe UMA vez o CSC ou o certificado A1 + senha digitados no HOST › Fiscal,
// cifra no nfe-service (chave só lá), confere o certificado, guarda o .pfx no bucket privado e grava só
// o cifrado no banco. Nunca devolve CSC nem senha. Quem pode: usuário com fiscal.configurar na loja, ou
// outro usuário que autorizou com a senha (token de autorizar()).
//
// Ordem (revisão do N07/H25): 1) confere só a permissão, sem gastar o token nem registrar nada; 2) cifra e
// valida o segredo; 3) só então registra a autorização (fiscal_autorizar_segredos: gasta o token e grava em
// `autorizacoes` quem trocou) e grava. Senha do .pfx errada não deixa troca registrada que não aconteceu.
import { BUCKET_CERTIFICADOS, codigoDoErroRpc, statusDoErroRpc, type Deps, type ErroRpc } from '../fiscal-comum/deps.ts'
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

function recusar(e: ErroRpc) {
  return erro(statusDoErroRpc(e), e.message, codigoDoErroRpc(e))
}

function carimbo(agora: Date): string {
  return agora.toISOString().replace(/\D/g, '').slice(0, 14)
}

export async function segredos(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const v = validarSegredos(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  const e = v.valor

  const loja = await deps.lerComoUsuario<{ codigo: string }>('lojas', 'codigo', { id: e.loja_id })
  if (!loja?.codigo) return erro(404, 'loja não encontrada')

  // 1) Só a permissão. Com token (quem não tem fiscal.configurar autorizou com a senha) não há como conferir sem
  // gastá-lo: ele é conferido e gasto no passo 3, depois do segredo validado.
  // TODO(pdv-banco, revisão do N07/H25): quando existir a RPC `fiscal_conferir_segredos(p_loja_id, p_acao, p_token)` (confere a
  // permissão ou o token, sem gastar e sem gravar), chamá-la AQUI nos dois casos, com e sem token, e só então falar com o
  // nfe-service. Hoje, com token, um token inválido só é recusado no passo 3, depois de o serviço cifrar e validar o segredo
  // (nada é gravado até lá). Até a RPC existir, segue assim.
  if (!e.token_autorizacao) {
    const pode = await deps.rpcUsuario('config_fiscal', { p_loja_id: e.loja_id })
    if (pode.error) {
      // Sem a permissão: fiscal_autorizar_segredos sem token recusa pedindo a senha (supervisor ou administrador,
      // conforme a permissão) e não grava nada. Devolve o código estável para a tela abrir a senha certa.
      const pedido = await deps.rpcUsuario('fiscal_autorizar_segredos', { p_loja_id: e.loja_id, p_acao: e.acao, p_token: null })
      return recusar(pedido.error ?? pode.error)
    }
  }
  // 3) Registra quem trocou (e gasta o token). Chamada depois de validar o segredo e antes de gravar.
  const autorizar = async (): Promise<ReturnType<typeof recusar> | null> => {
    const aut = await deps.rpcUsuario('fiscal_autorizar_segredos', { p_loja_id: e.loja_id, p_acao: e.acao, p_token: e.token_autorizacao ?? null })
    return aut.error ? recusar(aut.error) : null
  }

  if (e.acao === 'csc') {
    const c = await deps.servico('/v1/segredos/cifrar', { loja: loja.codigo, proposito: 'csc', valor: e.csc })
    if (c.status !== 200 || typeof c.corpo.cifrado !== 'string') return erro(c.status === 0 ? 504 : 502, 'serviço fiscal não cifrou o CSC')
    const negada = await autorizar()
    if (negada) return negada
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
  const negada = await autorizar()
  if (negada) return negada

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
