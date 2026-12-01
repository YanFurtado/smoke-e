// "Ver registro" (embaixo da tabela): só quem excluiu, quando e o motivo. Nada do cadastro excluído fica guardado.
import { useEffect, useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { Aviso, Janela } from '@/ui'
import { dataDoServidor } from '@/apps/caixa/clientes/D15/formato'
import { lerExclusoes, type Exclusao } from './leituras'
import { MOTIVO_EXCLUSAO } from './regras'

function hora(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
}

export function RegistroExclusoes({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  if (!aberta) return null
  return <Aberta aoFechar={aoFechar} />
}

function Aberta({ aoFechar }: { aoFechar: () => void }) {
  const [linhas, setLinhas] = useState<Exclusao[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    lerExclusoes()
      .then((l) => vivo && setLinhas(l))
      .catch((e) => vivo && setErro(e instanceof ErroRpc ? e.message : 'Não foi possível ler o registro'))
    return () => {
      vivo = false
    }
  }, [])
  return (
    <Janela aberta titulo="Registro de exclusões" aoFechar={aoFechar} largura={640}>
      <p className="mb-3 text-celula text-secundario">Fica registrado só quem excluiu, quando e o motivo. O cadastro e o histórico não podem ser recuperados.</p>
      {erro && <Aviso tom="erro" titulo={erro} />}
      {!erro && !linhas && <p className="py-6 text-center text-corpo text-apagado">Carregando o registro</p>}
      {linhas && linhas.length === 0 && <p className="py-6 text-center text-corpo text-apagado">Nenhum cliente excluído</p>}
      {linhas && linhas.length > 0 && (
        <table className="w-full text-celula">
          <thead>
            <tr className="border-b border-linha text-left text-meta text-secundario">
              <th className="py-2 pr-3 font-normal">Quando</th>
              <th className="py-2 pr-3 font-normal">Quem excluiu</th>
              <th className="py-2 font-normal">Motivo</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className="border-b border-linha last:border-0">
                <td className="numeros py-2 pr-3 font-mono">
                  {dataDoServidor(l.excluido_em)} {hora(l.excluido_em)}
                </td>
                <td className="py-2 pr-3">{l.quem}</td>
                <td className="py-2">
                  {MOTIVO_EXCLUSAO[l.motivo] ?? l.motivo}
                  {l.motivo === 'outro' && l.descricao ? `: ${l.descricao}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Janela>
  )
}
