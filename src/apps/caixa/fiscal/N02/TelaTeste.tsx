// Página de desenvolvimento da N02 (/caixa/nfce/emitindo?nfce=<id>&venda=<id>): a janela abre por cima da venda do Cupom fiscal
// (ver index.ts). Aqui ela abre já aberta, para os testes de ponta a ponta e as capturas.
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Botao } from '@/ui'
import { JanelaEmitindoNfce } from './JanelaEmitindoNfce'

export default function TelaTeste() {
  if (!import.meta.env.DEV) return <Navigate to="/caixa/nfce" replace />
  return <Pagina />
}

function Pagina() {
  const [p] = useSearchParams()
  const [aberta, setAberta] = useState(true)
  const [ultimo, setUltimo] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-4 px-4 pt-4 tablet:px-5 computador:px-6">
      <Botao className="self-start" onClick={() => setAberta(true)}>
        Emitir a NFC-e
      </Botao>
      <p role="status" data-testid="n02-resultado" className="text-corpo text-secundario">
        {ultimo ?? 'Venda aguardando autorização'}
      </p>
      <JanelaEmitindoNfce
        aberta={aberta}
        nfceId={p.get('nfce') ?? ''}
        vendaId={p.get('venda') ?? ''}
        aoEmitida={({ serie, numero, situacao }) => setUltimo(`NFC-e série ${serie} nº ${numero} ${situacao}`)}
        aoFechar={(como) => {
          setUltimo((u) => (como === 'emitida' ? (u ?? 'emitida') : `Fechou: ${como}`))
          setAberta(false)
        }}
      />
    </div>
  )
}
