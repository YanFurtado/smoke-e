// N03 · DANFE NFC-e pelo endereço /caixa/nfce/danfe?nfce=<id>. Só carrega a nota e mostra a PreviaDanfe; Esc volta de onde veio (ou à N04).
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useSessao } from '@/lib/sessao'
import { PreviaDanfe } from './PreviaDanfe'

const NOTAS = '/caixa/nfce/notas'

export default function TelaDanfe() {
  const [p] = useSearchParams()
  const navigate = useNavigate()
  const local = useLocation()
  const { situacao, temPermissao } = useSessao()
  const nfceId = p.get('nfce')

  if (situacao === 'carregando') return null
  if (!nfceId) return <Navigate to={NOTAS} replace />
  if (situacao === 'pronta' && !temPermissao('venda.ver_emitidas') && !temPermissao('nfce.vender')) {
    return (
      <div role="alert" className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Sem permissão para ver notas emitidas</h1>
        <p className="mt-3 max-w-[420px] text-corpo text-secundario">Peça ao gerente a permissão &ldquo;Ver emitidas&rdquo; para reimprimir o DANFE.</p>
      </div>
    )
  }
  // 'default' = abriu direto no endereço (não há de onde voltar)
  const voltar = () => (local.key !== 'default' ? navigate(-1) : navigate(NOTAS))
  return <PreviaDanfe nfceId={nfceId} aoFechar={voltar} />
}
