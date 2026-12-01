// Só desenvolvimento: abre o D13 por cima da moldura do caixa para testar e capturar.
//   /caixa/dev/identificar-cliente            janela aberta, venda sem cliente
//   /caixa/dev/identificar-cliente?atual=1    venda já com cliente ("Tirar cliente da venda")
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useTeclasDaTela } from '@/apps/caixa/_moldura'
import { IdentificarCliente, type ClienteEscolhido } from './index'

export default function Demonstracao() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Vitrine />
}

function Vitrine() {
  const [busca] = useSearchParams()
  const [aberta, setAberta] = useState(true)
  const [cliente, setCliente] = useState<ClienteEscolhido | null>(
    busca.get('atual') ? { id: 'atual', nome: 'Mariana Albuquerque', telefone: '87988412207' } : null,
  )
  const [nota, setNota] = useState('')
  useTeclasDaTela([{ tecla: 'F1', rotulo: 'Cliente', acao: () => setAberta(true) }])

  return (
    <div className="p-6">
      <p className="text-corpo text-secundario" data-testid="cliente-da-venda">
        {cliente ? `Cliente da venda: ${cliente.nome}` : 'Venda sem cliente'}
      </p>
      {nota && <p className="text-corpo text-secundario">{nota}</p>}
      <IdentificarCliente
        aberta={aberta}
        clienteAtual={cliente}
        aoEscolher={(c) => {
          setCliente(c)
          setNota('')
          setAberta(false)
        }}
        aoFechar={() => setAberta(false)}
        aoCadastrar={(texto) => {
          setAberta(false)
          setNota(`F2: abriria o D14 com "${texto}"`)
        }}
        aoVerHistorico={(c) => {
          setAberta(false)
          setNota(`F4: abriria o D15 de ${c.nome}`)
        }}
      />
    </div>
  )
}
