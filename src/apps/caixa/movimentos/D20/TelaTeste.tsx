// Página de desenvolvimento da D20 (/caixa/movimento): as janelas Sangria e Suprimento abrem por cima da
// venda pelo F11. Aqui elas abrem pelos dois botões, ou já abertas:
//   /caixa/movimento?tipo=sangria   /caixa/movimento?tipo=suprimento
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { BarraBusca, Botao } from '@/ui'
import type { TipoMovimento } from './banco'
import { JanelaMovimento } from './JanelaMovimento'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Pagina />
}

function Pagina() {
  const [parametros] = useSearchParams()
  const inicial = parametros.get('tipo')
  const [tipo, setTipo] = useState<TipoMovimento | null>(inicial === 'sangria' || inicial === 'suprimento' ? inicial : null)
  const [ultimo, setUltimo] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <BarraBusca aoMenu={() => {}} />
      <div className="flex gap-2">
        <Botao onClick={() => setTipo('suprimento')}>Suprimento</Botao>
        <Botao onClick={() => setTipo('sangria')}>Sangria</Botao>
      </div>
      <p role="status" className="text-corpo text-secundario">
        {ultimo ?? 'Nenhum movimento lançado nesta página'}
      </p>
      {tipo && (
        <JanelaMovimento
          key={tipo}
          tipo={tipo}
          aberta
          aoFechar={() => setTipo(null)}
          aoConcluir={(id, valor) => setUltimo(`Lançado: ${tipo} de ${valor} (${id})`)}
        />
      )}
    </div>
  )
}
