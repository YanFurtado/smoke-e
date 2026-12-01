// Página de desenvolvimento da N08 (/caixa/nfce/importar?dav=<id>): a janela abre por cima das Notas emitidas e do
// menu ⋯ dos DAVs emitidos (ver index.ts). Aqui ela abre já aberta, para os testes de ponta a ponta e as capturas.
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Botao } from '@/ui'
import { JanelaImportarDav } from './JanelaImportarDav'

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
        Importar DAV
      </Botao>
      <p role="status" data-testid="n08-resultado" className="text-corpo text-secundario">
        {ultimo ?? 'Nenhum DAV importado'}
      </p>
      <JanelaImportarDav
        aberta={aberta}
        vendaId={p.get('dav')}
        aoFechar={() => setAberta(false)}
        aoImportada={({ serie, numero, situacao }) => setUltimo(`NFC-e série ${serie} nº ${numero} ${situacao}`)}
        aoConcluir={() => setUltimo((u) => u ?? 'DAV importado')}
      />
    </div>
  )
}
