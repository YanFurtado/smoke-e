// Monta os blocos "certificado" e "csc" para o nfe-service: o .pfx do Storage privado e a senha e o
// CSC CIFRADOS do banco. Esta função nunca vê a senha nem o CSC em texto claro.
import type { SegredosLoja } from './contrato.ts'
import { BUCKET_CERTIFICADOS, type Deps } from './deps.ts'
import { paraBase64 } from './http.ts'

export type Credenciais =
  | { ok: true; blocos: { certificado: Record<string, unknown>; csc?: Record<string, unknown> } }
  | { ok: false; erros: string[] }

export async function credenciaisDaLoja(deps: Deps, lojaId: string): Promise<Credenciais> {
  const r = await deps.rpcServico<SegredosLoja>('fiscal_segredos_loja', { p_loja_id: lojaId })
  if (r.error || !r.data) return { ok: false, erros: ['segredos fiscais da loja indisponíveis'] }
  const s = r.data
  if (!s.certificado_path || !s.certificado_senha) {
    return { ok: false, erros: ['certificado A1 não cadastrado: HOST › Fiscal'] }
  }
  const pfx = await deps.baixar(BUCKET_CERTIFICADOS, s.certificado_path)
  if (!pfx) return { ok: false, erros: ['arquivo do certificado A1 não encontrado no Storage'] }
  const blocos: { certificado: Record<string, unknown>; csc?: Record<string, unknown> } = {
    certificado: { origem: 'requisicao', pfx_base64: paraBase64(pfx), senha_cifrada: s.certificado_senha },
  }
  if (s.csc && s.csc_id) blocos.csc = { id: s.csc_id, cifrado: s.csc }
  return { ok: true, blocos }
}
