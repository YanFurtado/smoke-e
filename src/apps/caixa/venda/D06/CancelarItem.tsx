// D06 · Cancelar item: janela Sim/Não com só o item que sai (número, nome, quantidade × preço = total).
// S ou Enter cancela; N ou Esc volta. A RPC cancelar_item recusa pedindo a senha do supervisor quando
// Configurações › "cancelar item pede senha" está ligada: useAutorizacao abre a D09 e repete com o token.
// // promover: o Sim/Não de src/ui não tem "aguardando" nem erro dentro da janela; aqui está igual por fora e com os dois.
import { useRef, useState } from 'react'
import { useSessaoCaixa } from '@/apps/caixa/_moldura'
import { autorizacaoCancelada, useAutorizacao } from '@/lib/sessao'
import { Aviso, Botao, Janela, numeroItem, reais, useTeclas } from '@/ui'
import type { ItemParaCancelar } from '@/apps/caixa/venda/D04/encaixes'
import * as banco from './banco'

export interface CancelarItemProps {
  item: ItemParaCancelar
  /** true se o item foi cancelado (quem chamou relê o cupom); false se voltou sem cancelar. */
  aoConcluir: (cancelou: boolean) => void
}

export function CancelarItem({ item, aoConcluir }: CancelarItemProps) {
  const { loja } = useSessaoCaixa()
  const [trabalhando, setTrabalhando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const sim = useRef<HTMLButtonElement>(null)
  const aut = useAutorizacao({ lojaId: loja?.id, detalhe: `Item ${numeroItem(item.numero)} · ${item.descricao}` })
  const total = item.quantidade * item.unitario

  const cancelar = async () => {
    if (trabalhando) return
    setTrabalhando(true)
    setErro(null)
    try {
      await aut.executar('venda.cancelar_item', `Cancelar o item ${numeroItem(item.numero)}`, (token) => banco.cancelar(item.id, token))
      aoConcluir(true)
    } catch (e) {
      setTrabalhando(false)
      if (autorizacaoCancelada(e)) return // Esc na senha: volta à pergunta
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar o item. Tente de novo')
    }
  }
  const voltar = () => {
    if (!trabalhando) aoConcluir(false)
  }

  return (
    <>
      <Janela
        aberta
        titulo="Cancelar o item"
        aoFechar={voltar}
        largura={440}
        focoInicial={sim}
        rodape={
          <>
            <Botao tecla="N" onClick={voltar} disabled={trabalhando}>
              Não
            </Botao>
            <Botao ref={sim} variante="escuro" tecla="S" onClick={() => void cancelar()} disabled={trabalhando}>
              {trabalhando ? 'Cancelando' : 'Sim'}
            </Botao>
          </>
        }
      >
        <TeclasSimNao sim={() => void cancelar()} nao={voltar} />
        <div className="flex gap-4">
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pergunta text-lg font-medium text-white">
            ?
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
            <p className="text-destaque font-medium">Cancelar o item?</p>
            <div className="flex flex-col gap-1 rounded-controle bg-campo p-4" aria-label="Item a cancelar">
              <span className="font-mono text-meta text-secundario">Item {numeroItem(item.numero)}</span>
              <span className="text-corpo text-tinta">{item.descricao}</span>
              <span className="font-mono text-corpo text-tinta">
                {item.quantidade} × {reais(item.unitario)} = {reais(total)}
              </span>
            </div>
            {erro && <Aviso tom="erro" titulo={erro} />}
          </div>
        </div>
      </Janela>
      {aut.janela}
    </>
  )
}

/** S ou Enter confirma, N volta (Esc é da janela). Enter em cima de um botão fica com o botão. */
function TeclasSimNao({ sim, nao }: { sim: () => void; nao: () => void }) {
  useTeclas({ S: sim, Enter: sim, N: nao })
  return null
}
