// Página de desenvolvimento da N07 (/caixa/nfce/rejeicao?nfce=<id>): a janela abre por cima da venda do
// Cupom fiscal (ver index.ts). Aqui ela abre já aberta, para os testes de ponta a ponta e as capturas.
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Botao } from '@/ui'
import { JanelaRejeicao } from './JanelaRejeicao'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa/nfce" replace />
  return <Pagina />
}

function Pagina() {
  const [p] = useSearchParams()
  const [aberta, setAberta] = useState(true)
  const [ultimo, setUltimo] = useState<string | null>(null)
  const recusa = p.get('recusa')
  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <Botao className="self-start" onClick={() => setAberta(true)}>
        Abrir a rejeição
      </Botao>
      <p role="status" data-testid="n07-resultado" className="text-corpo text-secundario">{ultimo ?? 'Venda aguardando autorização'}</p>
      <JanelaRejeicao
        aberta={aberta}
        nfceId={p.get('nfce')}
        recusaLocal={recusa ? recusa.split('|') : undefined}
        aoFechar={() => setAberta(false)}
        aoAutorizada={(r) => setUltimo(`Autorizada: ${r.chave ?? ''}`)}
        aoAbandonada={({ serie, numero }) => setUltimo(`Abandonada: série ${serie}, nº ${numero} para inutilizar`)}
      />
    </div>
  )
}
