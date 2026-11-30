// Página de desenvolvimento da D03 (/caixa/busca): uma barra de busca no lugar da venda. Digitar abre a
// BuscaProduto com o que foi digitado; a escolha aparece embaixo (aqui nada é lançado).
//   /caixa/busca?termo=zomo   já abre com "zomo"
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { BarraBusca, reais } from '@/ui'
import { BuscaProduto } from './BuscaProduto'
import type { ProdutoBusca } from './busca'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Pagina />
}

function Pagina() {
  const [parametros] = useSearchParams()
  const [busca, setBusca] = useState<string | null>(parametros.get('termo'))
  const [escolha, setEscolha] = useState<{ produto: ProdutoBusca; quantidade: number } | null>(null)
  const [cancelar, setCancelar] = useState<number | null>(null)

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <BarraBusca value="" autoFocus onChange={(e) => e.target.value && setBusca(e.target.value)} />
      <p role="status" className="text-corpo text-secundario">
        {escolha
          ? `Escolhido: ${escolha.quantidade} × ${escolha.produto.descricao} (${escolha.produto.codigo_formatado}) · ${reais(escolha.produto.preco_venda * escolha.quantidade)}`
          : cancelar
            ? `Cancelar o item ${cancelar}`
            : 'Digite para abrir a busca de produto'}
      </p>
      <BuscaProduto
        aberta={busca !== null}
        termoInicial={busca ?? ''}
        aoEscolher={(produto, quantidade) => {
          setEscolha({ produto, quantidade })
          setCancelar(null)
          setBusca(null)
        }}
        aoCancelarItem={(n) => {
          setCancelar(n)
          setEscolha(null)
          setBusca(null)
        }}
        aoFechar={() => setBusca(null)}
        aoMenu={() => undefined}
      />
    </div>
  )
}
