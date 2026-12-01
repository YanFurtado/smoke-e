// Página de desenvolvimento da D11 (/caixa/menu): barra de busca com ☰ e F11 no rodapé, como na venda.
// O item escolhido aparece embaixo (aqui nada é aberto).
//   /caixa/menu?aberto=1   já abre com o menu
import { useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useTeclasDaTela } from '@/apps/caixa/_moldura'
import { BarraBusca } from '@/ui'
import { MenuPrincipal, type AcaoMenu } from './MenuPrincipal'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Pagina />
}

function Pagina() {
  const [parametros] = useSearchParams()
  const [aberto, setAberto] = useState(parametros.get('aberto') === '1')
  const [escolha, setEscolha] = useState<string | null>(null)
  const busca = useRef<HTMLInputElement>(null)
  useTeclasDaTela([{ tecla: 'F11', rotulo: 'Menu', acao: () => setAberto(true) }])

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <BarraBusca ref={busca} autoFocus aoMenu={() => setAberto(true)} />
      <p role="status" className="text-corpo text-secundario">
        {escolha ?? 'F11 ou ☰ abre o menu principal'}
      </p>
      <MenuPrincipal
        aberta={aberto}
        aoFechar={() => setAberto(false)}
        aoEscolher={(acao: AcaoMenu, extra) => {
          setAberto(false)
          setEscolha(`Escolhido: ${acao}${extra ? ` · token ${extra.token ?? 'sem senha'}` : ''}`)
        }}
      />
    </div>
  )
}
