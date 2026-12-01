// Página de desenvolvimento da D21 (/caixa/credito): a janela Crédito do cliente abre por cima da venda pelo
// F11. Aqui abre pelo botão, ou já aberta (?aberto=1; com &cliente=<id>&nome=<nome> vem com o cliente da venda).
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { BarraBusca, Botao } from '@/ui'
import { JanelaCreditoCliente } from './JanelaCreditoCliente'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa" replace />
  return <Pagina />
}

function Pagina() {
  const [p] = useSearchParams()
  const [aberta, setAberta] = useState(p.get('aberto') === '1')
  const [ultimo, setUltimo] = useState<string | null>(null)
  const cliente = p.get('cliente') ? { id: p.get('cliente') as string, nome: p.get('nome') ?? 'Cliente', telefone: null } : null
  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <BarraBusca aoMenu={() => {}} />
      <div>
        <Botao onClick={() => setAberta(true)}>Crédito do cliente</Botao>
      </div>
      <p role="status" className="text-corpo text-secundario">
        {ultimo ?? 'Nenhum crédito lançado nesta página'}
      </p>
      <JanelaCreditoCliente
        aberta={aberta}
        clienteInicial={cliente}
        aoFechar={() => setAberta(false)}
        aoConcluir={(id, c, valor) => setUltimo(`Lançado: ${valor} para ${c.nome} (${id})`)}
      />
    </div>
  )
}
