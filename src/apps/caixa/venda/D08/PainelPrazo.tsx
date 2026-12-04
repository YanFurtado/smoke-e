// D08 · Venda a prazo. O painel que a janela de pagamento (D07) mostra no lugar dos pagamentos lançados quando a forma é PRAZO:
// limite, em aberto e disponível do cliente (do banco), parcelas (Único, 2x, 3x), 1º vencimento e a tabela de parcelas.
// Cliente com parcela vencida: "Lançar PRAZO" espera a senha do supervisor. Só teclado: Tab chega aos botões, às parcelas e à
// data; Enter na data lança. Quem confere de verdade é finalizar_venda.
import { Aviso, Botao, Campo, Opcao, cx, reais } from '@/ui'
import { mostrarData, rotuloDasParcelas } from './calculo'
import type { UsoPrazo } from './usePrazo'

export interface PainelPrazoProps {
  uso: UsoPrazo
  cliente: { id: string; nome: string } | null
  /** O que está no campo Valor ("Nesta venda"). */
  valor: number | null
  /** F1 dentro do pagamento. */
  aoIdentificarCliente: () => void
  /** Enter na data do 1º vencimento. */
  aoLancar: () => void
  /** Já há um PRAZO lançado nesta venda: só um por venda. */
  jaLancado: boolean
}

const numeros = (n: number) => reais(n, { simbolo: false })

export function PainelPrazo({ uso, cliente, valor, aoIdentificarCliente, aoLancar, jaLancado }: PainelPrazoProps) {
  if (!cliente) {
    return (
      <section aria-label="Venda a prazo" className="border-t border-linha pt-4">
        <Aviso
          tom="aviso"
          titulo="Venda a prazo exige o cliente identificado"
          acao={
            <Botao tamanho="compacto" tecla="F1" onClick={aoIdentificarCliente}>
              Identificar
            </Botao>
          }
        >
          Aperte F1 e escolha o cliente antes de lançar o PRAZO.
        </Aviso>
      </section>
    )
  }
  if (jaLancado) {
    return (
      <section aria-label="Venda a prazo" className="border-t border-linha pt-4">
        <Aviso tom="info" titulo="Só um pagamento PRAZO por venda">
          Remova o PRAZO lançado para mudar as parcelas ou o valor.
        </Aviso>
      </section>
    )
  }
  if (uso.carga === 'erro') {
    return (
      <section aria-label="Venda a prazo" className="border-t border-linha pt-4">
        <Aviso
          tom="erro"
          titulo="Não foi possível consultar o cliente"
          acao={
            <Botao tamanho="compacto" onClick={uso.recarregar}>
              Tentar de novo
            </Botao>
          }
        >
          {uso.erroDeCarga}
        </Aviso>
      </section>
    )
  }
  const ficha = uso.cliente
  if (uso.carga === 'carregando' || !ficha) {
    return (
      <section aria-label="Venda a prazo" className="border-t border-linha pt-4">
        <p role="status" className="text-celula text-apagado">
          Consultando o cliente
        </p>
      </section>
    )
  }

  const mostrarRestante = !uso.recusaDoCliente
  return (
    <section aria-label="Venda a prazo" className="flex flex-col gap-5 border-t border-linha pt-4 tablet:grid tablet:grid-cols-2 tablet:items-start tablet:gap-x-8">
      <div className="flex min-w-0 flex-col gap-4">
        <p className="truncate text-celula text-secundario">A prazo · {cliente.nome}</p>
        <dl aria-label="Limite a prazo" className="grid grid-cols-3 gap-3 text-celula tablet:grid-cols-1 tablet:gap-y-1.5">
          <Item rotulo="Limite" valor={numeros(ficha.limite)} />
          <Item rotulo="Em aberto" valor={numeros(ficha.emAberto)} />
          <Item rotulo="Disponível" valor={numeros(ficha.disponivel)} tom={ficha.disponivel > 0 ? 'text-positivo' : undefined} />
          <Item rotulo="Nesta venda" valor={valor != null ? numeros(valor) : '—'} className="max-tablet:hidden" />
        </dl>

        {uso.recusaDoCliente && <Aviso tom="erro" titulo={uso.recusaDoCliente} />}

        {ficha.vencido && !uso.recusaDoCliente && <AvisoDoVencido uso={uso} />}
      </div>

      {mostrarRestante && (
        <div className="flex min-w-0 flex-col gap-4">
          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <legend className="sr-only">Parcelas</legend>
            <span aria-hidden className="text-celula text-secundario">
              Parcelas
            </span>
            {uso.opcoesDeParcelas.map((n) => (
              <Opcao
                key={n}
                name="parcelas-do-prazo"
                rotulo={rotuloDasParcelas(n)}
                checked={uso.parcelas === n}
                onChange={() => uso.escolherParcelas(n)}
              />
            ))}
          </fieldset>

          <div className="flex flex-col gap-1 tablet:flex-row tablet:items-start tablet:gap-3">
            <Campo
              rotulo="1º vencimento"
              mono
              inputMode="numeric"
              autoComplete="off"
              placeholder="dd/mm/aaaa"
              value={uso.vencimentoTexto}
              erro={uso.erroDoVencimento ?? undefined}
              onChange={(e) => uso.escreverVencimento(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                aoLancar()
              }}
              className="tablet:w-44 tablet:shrink-0"
            />
            {uso.ajudaDoVencimento && !uso.erroDoVencimento && (
              <p className="text-meta text-apagado tablet:mt-6">{uso.ajudaDoVencimento}</p>
            )}
          </div>

          <TabelaDeParcelas uso={uso} />
        </div>
      )}
    </section>
  )
}

function AvisoDoVencido({ uso }: { uso: UsoPrazo }) {
  if (uso.liberaSozinho) {
    return (
      <Aviso tom="info" titulo="Cliente com parcela vencida">
        Seu perfil libera a venda a prazo.
      </Aviso>
    )
  }
  if (uso.liberadoPorSenha) {
    return (
      <Aviso tom="positivo" titulo="Liberado pelo supervisor">
        Vale para esta venda.
      </Aviso>
    )
  }
  return (
    <Aviso tom="erro" titulo="Parcela vencida">
      Para vender a prazo nesta venda, peça a senha do supervisor.
      <span className="mt-2 flex flex-col items-start gap-1">
        <Botao tamanho="compacto" onClick={() => void uso.pedirSenhaDoSupervisor()} disabled={uso.senhaOcupada}>
          Senha do supervisor
        </Botao>
        {uso.erroDaSenha && <span className="text-meta text-erro">{uso.erroDaSenha}</span>}
      </span>
    </Aviso>
  )
}

function Item({ rotulo, valor, tom, className }: { rotulo: string; valor: string; tom?: string; className?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-4', className)}>
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('font-mono text-corpo tablet:text-celula', tom)}>{valor}</dd>
    </div>
  )
}

function TabelaDeParcelas({ uso }: { uso: UsoPrazo }) {
  if (uso.tabela.length === 0) {
    return (
      <p className="rounded-controle border border-dashed border-linha px-3 py-3 text-celula text-apagado">
        {uso.valorPequeno ?? 'Informe o valor e o 1º vencimento para ver as parcelas.'}
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-controle border border-linha">
      <table className="w-full text-celula">
        <caption className="sr-only">Parcelas do PRAZO</caption>
        <thead>
          <tr className="text-left text-secundario">
            <th scope="col" className="px-3 py-2 font-normal">
              Parcela
            </th>
            <th scope="col" className="px-3 py-2 font-normal">
              Vencimento
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>
          {uso.tabela.map((p) => (
            <tr key={p.numero} className="border-t border-linha">
              <td className="px-3 py-2.5">
                {p.numero} de {p.total}
              </td>
              <td className="px-3 py-2.5 font-mono">{mostrarData(p.vencimento)}</td>
              <td className="px-3 py-2.5 text-right font-mono">{numeros(p.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
