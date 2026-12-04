// Só desenvolvimento: abre o D15 por cima da moldura do caixa para testar e capturar.
//   /caixa/dev/historico-cliente                 Mariana Albuquerque, janela aberta
//   /caixa/dev/historico-cliente?cliente=c-novo  cliente sem compras
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useTeclasDaTela } from '@/apps/caixa/_moldura'
import { HistoricoCliente } from './index'

export default function Demonstracao() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Vitrine />
}

function Vitrine() {
  const [busca] = useSearchParams()
  const [aberta, setAberta] = useState(true)
  useTeclasDaTela([{ tecla: 'F4', rotulo: 'Histórico', acao: () => setAberta(true) }])
  return (
    <div className="p-6">
      <p className="text-corpo text-secundario" data-testid="estado">
        {aberta ? 'Histórico aberto' : 'Histórico fechado'}
      </p>
      <HistoricoCliente aberta={aberta} clienteId={busca.get('cliente') ?? 'c-mariana'} nome="Mariana Albuquerque" aoFechar={() => setAberta(false)} />
    </div>
  )
}
