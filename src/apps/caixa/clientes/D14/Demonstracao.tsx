// Só desenvolvimento: abre o D14 por cima da moldura do caixa para testar e capturar.
//   /caixa/dev/cadastro-rapido               janela aberta e vazia
//   /caixa/dev/cadastro-rapido?texto=87988   como se viesse do F1 com "87988" digitado
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useTeclasDaTela } from '@/apps/caixa/_moldura'
import { CadastroRapido, type ClienteCadastrado } from './index'

export default function Demonstracao() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Vitrine />
}

function Vitrine() {
  const [busca] = useSearchParams()
  const [aberta, setAberta] = useState(true)
  const [cliente, setCliente] = useState<ClienteCadastrado | null>(null)
  useTeclasDaTela([{ tecla: 'F2', rotulo: 'Novo cliente', acao: () => setAberta(true) }])

  return (
    <div className="p-6">
      <p className="text-corpo text-secundario" data-testid="cliente-da-venda">
        {cliente ? `Cliente da venda: ${cliente.nome}` : 'Venda sem cliente'}
      </p>
      <CadastroRapido
        aberta={aberta}
        textoInicial={busca.get('texto') ?? ''}
        aoSalvar={(c) => {
          setCliente(c)
          setAberta(false)
        }}
        aoFechar={() => setAberta(false)}
      />
    </div>
  )
}
