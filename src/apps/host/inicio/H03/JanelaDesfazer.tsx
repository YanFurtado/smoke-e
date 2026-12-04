// Janela de Desfazer divergência: o que deixa de valer, motivo (opcional, fica no banco) e a confirmação.
// A permissão e a data (só no dia em que foi lançada) quem confere é o banco; a senha de quem tem a permissão
// é pedida pela tela (useAutorizacao) quando o banco recusa.
import { useState } from 'react'
import type { ResumoCaixa } from '@/lib/rpc'
import { Botao, Campo, CampoSelecao, Janela, reais } from '@/ui'
import { hora } from './formato'
import { podeDesfazer } from './regras'

type Divergencia = ResumoCaixa['divergencias'][number]

export const valorComSinal = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${reais(Math.abs(n))}`

export interface JanelaDesfazerProps {
  divergencias: Divergencia[]
  hoje: string
  aoFechar: () => void
  aoConfirmar: (divergencia: Divergencia, motivo: string) => void
  desfazendo: boolean
  erro: string | null
}

export function JanelaDesfazer({ divergencias, hoje, aoFechar, aoConfirmar, desfazendo, erro }: JanelaDesfazerProps) {
  const desfaziveis = divergencias.filter((d) => podeDesfazer(d, hoje))
  const [escolhida, setEscolhida] = useState(desfaziveis[0]?.id ?? '')
  const [motivo, setMotivo] = useState('')
  const d = desfaziveis.find((x) => x.id === escolhida) ?? desfaziveis[0]

  return (
    <Janela
      aberta
      titulo="Desfazer divergência"
      aoFechar={aoFechar}
      largura={480}
      rodape={
        <>
          <Botao onClick={aoFechar}>Voltar</Botao>
          <Botao variante="perigo" icone="voltar" disabled={desfazendo || !d} onClick={() => d && aoConfirmar(d, motivo.trim())}>
            {desfazendo ? 'Desfazendo' : 'Desfazer divergência'}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {desfaziveis.length > 1 && (
          <CampoSelecao rotulo="Divergência" value={d?.id ?? ''} onChange={(e) => setEscolhida(e.target.value)} data-autofoco>
            {desfaziveis.map((x) => (
              <option key={x.id} value={x.id}>
                {x.forma} · {valorComSinal(x.diferenca)}
              </option>
            ))}
          </CampoSelecao>
        )}
        {d ? (
          <p className="text-corpo text-tinta">
            A divergência em {d.forma} ({valorComSinal(d.diferenca)}), lançada por {d.usuario} às {hora(d.criado_em)}, deixa de valer. O caixa volta a mostrar o valor do sistema nessa forma.
          </p>
        ) : (
          <p className="text-corpo text-tinta">Não há divergência que ainda possa ser desfeita. Só dá no mesmo dia em que ela foi lançada.</p>
        )}
        <Campo rotulo="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={160} autoComplete="off" data-autofoco={desfaziveis.length <= 1 ? true : undefined} />
        {erro && (
          <p role="alert" className="text-celula text-erro">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  )
}
