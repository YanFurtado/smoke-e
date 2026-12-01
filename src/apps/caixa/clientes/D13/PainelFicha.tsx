// Ficha do cliente no F1. LGPD: só nome e telefone; documento, e-mail, cidade e nascimento vêm na
// resposta de ficha_cliente mas nunca são desenhados aqui.
import type { ReactNode } from 'react'
import { Aviso, Botao, cx, Icone, reais } from '@/ui'
import type { FichaCliente } from '@/lib/rpc'
import { avisoAniversario, dataCurta, diaMes, iniciais, numeroVenda, ROTULO_ETIQUETA, telefoneFormatado } from './formato'

export const BLOQUEADO = 'Vendas bloqueadas, fale com o gerente'

export interface PainelFichaProps {
  ficha: FichaCliente
  /** Erro devolvido ao usar o cliente na venda (ex.: o banco recusou). */
  erro?: string | null
  aoVerHistorico?: () => void
}

export function PainelFicha({ ficha, erro, aoVerHistorico }: PainelFichaProps) {
  const aniversario = avisoAniversario(ficha.nome, ficha.aniversario)
  const nome = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate text-janela font-medium text-tinta">{ficha.nome}</span>
      {aniversario && <Icone nome="bolo" rotulo="Aniversário perto" className="text-secundario" />}
    </span>
  )
  return (
    <section aria-label={`Ficha de ${ficha.nome}`} className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-campo text-celula text-secundario tablet:inline-flex"
        >
          {iniciais(ficha.nome)}
        </span>
        <div className="flex min-w-0 flex-col">
          {aoVerHistorico ? (
            <button type="button" tabIndex={-1} onClick={aoVerHistorico} className="min-w-0 text-left hover:underline" title="Ver histórico completo">
              {nome}
            </button>
          ) : (
            nome
          )}
          {ficha.telefone && <span className="font-mono text-celula text-secundario">{telefoneFormatado(ficha.telefone)}</span>}
        </div>
      </header>

      {ficha.etiquetas.length > 0 && (
        <ul aria-label="Etiquetas" className="flex flex-wrap gap-1.5">
          {ficha.etiquetas.map((e) => (
            <li key={e} className="rounded-tecla border border-linha-forte bg-campo px-2 py-0.5 text-meta text-secundario">
              {ROTULO_ETIQUETA[e] ?? e}
            </li>
          ))}
        </ul>
      )}

      {erro && <Aviso tom="erro" titulo={erro} />}
      {ficha.bloqueado && <Aviso tom="erro" titulo={BLOQUEADO} />}
      {aniversario && (
        <Aviso tom="aviso" titulo={aniversario.titulo}>
          {aniversario.texto}
        </Aviso>
      )}
      {ficha.prazo.vencido && (
        <Aviso tom="aviso" titulo="Parcela vencida">
          A prazo só com a senha do supervisor
        </Aviso>
      )}
      {ficha.prazo.bloqueado && <Aviso tom="aviso" titulo="Prazo bloqueado" />}

      <dl className="grid grid-cols-2 rounded-cartao border border-linha tablet:grid-cols-4">
        <Numero rotulo="Cliente desde">{dataCurta(ficha.cliente_desde)}</Numero>
        <Numero rotulo="Compras" className="border-l">
          {ficha.compras}
        </Numero>
        <Numero rotulo="Total gasto" className="max-tablet:border-t tablet:border-l">
          {reais(ficha.total_gasto)}
        </Numero>
        <Numero rotulo="Ticket médio" className="border-l max-tablet:border-t">
          {reais(ficha.ticket_medio)}
        </Numero>
      </dl>

      <dl className="grid grid-cols-1 rounded-cartao border border-linha tablet:grid-cols-2">
        <Numero rotulo="Saldo de crédito">{reais(ficha.credito_saldo)}</Numero>
        <Numero rotulo="A prazo: limite · disponível" className="max-tablet:border-t tablet:border-l">
          {reais(ficha.prazo.limite)} · {reais(ficha.prazo.disponivel)}
        </Numero>
      </dl>

      <div className="grid grid-cols-1 gap-5 tablet:grid-cols-2 tablet:gap-0">
        <div className="flex flex-col gap-2 tablet:pr-3">
          <h3 className="text-celula text-secundario">Últimas 5 compras</h3>
          {ficha.ultimas_compras.length === 0 ? (
            <p className="text-celula text-apagado">Nenhuma compra ainda</p>
          ) : (
            <ul className="flex flex-col">
              {ficha.ultimas_compras.map((c) => (
                <li key={c.venda_id} className="flex h-6 items-center gap-4 font-mono text-celula">
                  <span className="text-secundario">{diaMes(c.finalizada_em)}</span>
                  <span className="text-apagado">{numeroVenda(c.numero)}</span>
                  <span className="ml-auto text-tinta">{reais(c.total, { simbolo: false })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-2 tablet:border-l tablet:border-linha tablet:pl-3">
          <h3 className="text-celula text-secundario">Top 5</h3>
          {ficha.top_produtos.length === 0 ? (
            <p className="text-celula text-apagado">Nenhum produto ainda</p>
          ) : (
            <ul className="flex flex-col">
              {ficha.top_produtos.map((p) => (
                <li key={p.produto_id} className="flex h-6 items-center gap-3 text-celula">
                  <span className="min-w-0 flex-1 truncate text-tinta">{p.descricao}</span>
                  <span className="font-mono text-secundario">{p.quantidade}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {ficha.observacao && (
        <div className="flex flex-col gap-1">
          <h3 className="text-celula text-secundario">Observação</h3>
          <p className="text-corpo text-tinta">{ficha.observacao}</p>
        </div>
      )}

      {aoVerHistorico && (
        <Botao variante="fantasma" className="self-start tablet:hidden" onClick={aoVerHistorico} icone="historico">
          Ver histórico completo
        </Botao>
      )}
    </section>
  )
}

function Numero({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-1 border-linha px-3.5 py-3', className)}>
      <dt className="truncate text-meta text-secundario">{rotulo}</dt>
      <dd className="truncate font-mono text-destaque text-tinta">{children}</dd>
    </div>
  )
}
