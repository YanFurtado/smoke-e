// fiscal-arquivo (N04): URL assinada de 2 minutos do XML ou do DANFE de uma NFC-e. O bucket `fiscal` é
// privado; a função só entrega se o usuário enxerga a nota pela RLS (leitura COMO O USUÁRIO).
import { BUCKET_FISCAL, type Deps } from '../fiscal-comum/deps.ts'
import { erro } from '../fiscal-comum/http.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const VALIDADE_SEGUNDOS = 120

export async function arquivo(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  if (!(await deps.usuario())) return erro(401, 'não autenticado')
  const o = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>
  const erros: string[] = []
  if (typeof o.nfce_id !== 'string' || !UUID.test(o.nfce_id)) erros.push('nfce_id deve ser um id (uuid)')
  if (o.tipo !== 'xml' && o.tipo !== 'danfe') erros.push('tipo deve ser xml ou danfe')
  if (erros.length) return erro(422, 'dados inválidos', { erros })

  const n = await deps.lerComoUsuario<{ xml_path: string | null; danfe_path: string | null }>('nfce', 'xml_path, danfe_path', { id: String(o.nfce_id) })
  if (!n) return erro(404, 'NFC-e não encontrada')
  const caminho = o.tipo === 'xml' ? n.xml_path : n.danfe_path
  if (!caminho) return erro(404, o.tipo === 'xml' ? 'Esta NFC-e ainda não tem XML guardado' : 'Esta NFC-e ainda não tem DANFE guardado')
  const url = await deps.urlAssinada(BUCKET_FISCAL, caminho, VALIDADE_SEGUNDOS)
  if (!url) return erro(502, 'arquivo indisponível no Storage')
  return { status: 200, corpo: { url, expira_em_segundos: VALIDADE_SEGUNDOS } }
}
