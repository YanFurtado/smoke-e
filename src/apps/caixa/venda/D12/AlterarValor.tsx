// D12 · Alterar valor do item (F10): 1. número do item no cupom, 2. novo preço unitário. Mostra o efeito (preço atual,
// novo, desconto por unidade e no item, total da venda antes → depois) e avisa quando o desconto passa do máximo
// sem senha. Confirmar chama alterar_preco_item; se o banco pedir a senha do supervisor, abre a D09 na hora
// (useAutorizacao) e repete com o token. Enter no número vai para o preço, Enter no preço confirma, Esc volta.
// O item escolhido é guardado pelo id: se o cupom mudar por baixo (item cancelado, renumerado), a troca vale para o
// MESMO item que o operador viu, ou não vale (item que saiu do cupom).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSessaoCaixa } from '@/apps/caixa/_moldura'
import { FotoProduto } from '@/apps/caixa/venda/D03'
import { lerDinheiro } from '@/apps/caixa/venda/D07'
import { autorizacaoCancelada, useAutorizacao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Janela, Tecla, cx, numeroItem, reais } from '@/ui'
import * as banco from './banco'
import { efeitoDoPreco, LIMITE_PADRAO, lerNumeroDoItem, textoPct } from './calculo'

export interface ItemDoCupom {
  id: string
  produtoId: string
  /** Número do cadastro (6264), para ler o limite de desconto do produto. */
  codigo: number
  descricao: string
  quantidade: number
  /** Preço de tabela (o desconto é contra ele) e o preço que está valendo no cupom. */
  precoTabela: number
  precoUnitario: number
  foto_path?: string | null
  marca?: string | null
}

export interface AlterarValorProps {
  /** Itens ativos do cupom, na ordem (001, 002…). */
  itens: ItemDoCupom[]
  /** Total da venda antes da troca. */
  totalVenda: number
  /** Item que já vem escolhido (o último, padrão). */
  itemInicial?: number
  /** true se o preço mudou (quem chamou relê o cupom). */
  aoConcluir: (alterou: boolean) => void
}

const dinheiro = (n: number) => reais(n, { simbolo: false })
const MSG_ITEM_SAIU = 'O item saiu do cupom. Escolha o item de novo'

export function AlterarValor({ itens, totalVenda, itemInicial, aoConcluir }: AlterarValorProps) {
  const { loja } = useSessaoCaixa()
  const [numeroTexto, setNumeroTexto] = useState(String(itemInicial ?? itens.length))
  const [precoTexto, setPrecoTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [trabalhando, setTrabalhando] = useState(false)
  const [limites, setLimites] = useState<Record<string, number>>({})
  // id do item que o operador escolheu (ao passar para o preço); enquanto ele só digita o número, vale o número
  const [idEscolhido, setIdEscolhido] = useState<string | null>(null)
  const campoNumero = useRef<HTMLInputElement>(null)
  const campoPreco = useRef<HTMLInputElement>(null)

  const nDigitado = lerNumeroDoItem(numeroTexto)
  const item = idEscolhido ? (itens.find((i) => i.id === idEscolhido) ?? null) : nDigitado != null ? (itens[nDigitado - 1] ?? null) : null
  const itemSaiu = idEscolhido != null && item == null
  // o número que vale agora (o cupom pode ter sido renumerado)
  const n = item ? itens.indexOf(item) + 1 : nDigitado
  const fixarItem = () => setIdEscolhido((id) => id ?? item?.id ?? null)

  // cupom renumerado por baixo: o campo acompanha o número do item escolhido
  useEffect(() => {
    if (idEscolhido && item) setNumeroTexto((t) => (lerNumeroDoItem(t) === n ? t : String(n)))
  }, [idEscolhido, item, n])
  const novo = lerDinheiro(precoTexto)
  const limite = item ? (limites[item.produtoId] ?? LIMITE_PADRAO) : LIMITE_PADRAO

  // limite do produto (ou da loja) do item escolhido: só para avisar antes; o banco decide ao gravar
  useEffect(() => {
    if (!item || !loja || limites[item.produtoId] != null) return
    let vivo = true
    void banco.lerLimite(loja.id, { id: item.produtoId, codigo: item.codigo }).then((l) => vivo && setLimites((m) => ({ ...m, [item.produtoId]: l })))
    return () => {
      vivo = false
    }
  }, [item, loja, limites])

  const efeito = useMemo(
    () => (item && novo != null && novo > 0 ? efeitoDoPreco({ quantidade: item.quantidade, precoTabela: item.precoTabela, precoAtual: item.precoUnitario }, novo, totalVenda, limite) : null),
    [item, novo, totalVenda, limite],
  )

  const motivo = item && efeito ? `Desconto de ${textoPct(efeito.pct)} acima do limite de ${textoPct(limite)}` : 'Desconto acima do limite'
  const aut = useAutorizacao({
    lojaId: loja?.id,
    detalhe: item ? `Item ${numeroItem(n!)} · ${item.descricao} · ${dinheiro(item.precoUnitario)} → ${novo != null ? dinheiro(novo) : ''}` : undefined,
  })

  const irParaPreco = () => {
    if (n == null || !item) {
      setErro(itemSaiu ? MSG_ITEM_SAIU : n == null ? 'Informe o número do item' : `Não há item ${numeroItem(n)} no cupom`)
      return
    }
    setErro(null)
    fixarItem()
    campoPreco.current?.focus()
    campoPreco.current?.select()
  }

  const confirmar = async () => {
    if (trabalhando) return
    if (itemSaiu) {
      setErro(MSG_ITEM_SAIU)
      campoNumero.current?.focus()
      return
    }
    if (!item || n == null) return irParaPreco()
    if (novo == null || novo <= 0) {
      setErro('Informe o novo preço unitário, maior que zero (ex.: 16,50)')
      campoPreco.current?.focus()
      return
    }
    setTrabalhando(true)
    setErro(null)
    try {
      await aut.executar('venda.desconto_acima_limite', motivo, (token) => banco.alterarPreco(item.id, novo, token))
      aoConcluir(true)
    } catch (e) {
      setTrabalhando(false)
      if (autorizacaoCancelada(e)) return // Esc na senha: volta ao preço
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o valor. Tente de novo')
    }
  }

  return (
    <>
      <Janela
        aberta
        titulo="Alterar valor do item"
        aoFechar={() => !trabalhando && aoConcluir(false)}
        largura={560}
        focoInicial={campoNumero}
        rodape={
          <Botao variante="principal" tecla="Enter" onClick={() => void confirmar()} disabled={trabalhando || !item || !efeito}>
            {trabalhando ? 'Alterando' : 'Confirmar'}
          </Botao>
        }
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            void confirmar()
          }}
        >
          <div className="grid grid-cols-[128px_minmax(0,1fr)] items-start gap-x-4 max-tablet:grid-cols-1 max-tablet:gap-y-3">
            <Campo
              ref={campoNumero}
              rotulo="1. Número do item"
              mono
              inputMode="numeric"
              value={numeroTexto}
              onChange={(e) => {
                setNumeroTexto(e.target.value)
                setIdEscolhido(null) // mudou o número: escolhe de novo
                setErro(null)
              }}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                irParaPreco()
              }}
            />
            <div className="flex min-h-10 items-center gap-3 self-end" aria-live="polite">
              {item ? (
                <>
                  <div className="size-10 shrink-0">
                    <FotoProduto
                      produto={{ foto_path: item.foto_path ?? '', marca: item.marca ?? '', descricao: item.descricao }}
                      tamanho="grande"
                      className="h-full! w-full! rounded-controle! [&_span]:text-[11px]!"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-corpo">{item.descricao}</span>
                    <span className="font-mono text-meta text-secundario">
                      Item {numeroItem(n!)} · {item.quantidade} × {reais(item.precoUnitario)}
                    </span>
                  </div>
                </>
              ) : (
                <span className="text-celula text-apagado">
                  {itemSaiu ? MSG_ITEM_SAIU : n != null ? `Não há item ${numeroItem(n)} no cupom` : 'Digite o número do item no cupom'}
                </span>
              )}
            </div>
          </div>

          <Campo
            ref={campoPreco}
            rotulo="2. Novo preço unitário"
            mono
            inputMode="decimal"
            className="max-w-[200px]"
            value={precoTexto}
            disabled={!item}
            onChange={(e) => {
              fixarItem()
              setPrecoTexto(e.target.value)
              setErro(null)
            }}
            onFocus={(e) => {
              fixarItem()
              e.target.select()
            }}
          />

          {item && efeito && novo != null && (
            <dl aria-label="Efeito da troca de valor" className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-celula">
              <Linha rotulo="Preço atual" valor={dinheiro(item.precoUnitario)} />
              <Linha rotulo="Novo preço" valor={dinheiro(novo)} />
              <Linha
                rotulo="Desconto por unidade"
                valor={efeito.descontoUnidade > 0 ? `${dinheiro(efeito.descontoUnidade)} · ${textoPct(efeito.pct)}` : 'sem desconto'}
                tom={efeito.pedeSenha ? 'text-aviso' : undefined}
              />
              <Linha rotulo={`Desconto no item (${item.quantidade} un.)`} valor={dinheiro(efeito.descontoItem)} />
              <Linha rotulo="Total da venda" valor={`${dinheiro(totalVenda)} → ${dinheiro(efeito.totalDepois)}`} />
            </dl>
          )}

          {efeito?.pedeSenha && (
            <Aviso tom="aviso" titulo={`Desconto de ${textoPct(efeito.pct)} passa do máximo sem senha (${textoPct(limite)})`}>
              Ao confirmar, o caixa pede a senha do supervisor
            </Aviso>
          )}
          {erro && <Aviso tom="erro" titulo={erro} />}
          <button type="submit" hidden />
        </form>
        <p className="mt-4 hidden text-meta text-apagado tablet:block">
          <Tecla>Enter</Tecla> no número vai para o preço; <Tecla>Enter</Tecla> no preço confirma
        </p>
      </Janela>
      {aut.janela}
    </>
  )
}

function Linha({ rotulo, valor, tom }: { rotulo: string; valor: string; tom?: string }) {
  return (
    <>
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('text-right font-mono', tom)}>{valor}</dd>
    </>
  )
}
