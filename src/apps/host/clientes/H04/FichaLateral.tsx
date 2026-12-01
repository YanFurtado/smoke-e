// Ficha do cliente ao lado da tabela (H04): dados completos, etiquetas, números, últimas 5 compras, top 5,
// observação e os botões Ver histórico completo (F4), WhatsApp e Editar. No celular a mesma ficha abre numa folha.
import { useState, type ReactNode } from 'react'
import { Abas, Aviso, Botao, cx, Icone, reais, Situacao, Tecla } from '@/ui'
import type { FichaCliente } from '@/lib/rpc'
import { documentoFormatado, cidadeUF, dataDoServidor, nascimentoEIdade } from '@/apps/caixa/clientes/D15/formato'
import { iniciais, telefoneFormatado } from '@/apps/caixa/clientes/D13/formato'
import { enderecoWhatsApp, mesAno, ROTULO_ETIQUETA, rotuloAniversario, rotuloCompra, TOM_ETIQUETA } from './regras'

export interface FichaLateralProps {
  ficha: FichaCliente | null
  erro?: string | null
  carregando?: boolean
  aoHistorico: () => void
  aoEditar: () => void
  /** Sem clientes.editar o botão Editar some. */
  podeEditar?: boolean
  className?: string
}

const BOTAO_LINK =
  'inline-flex h-10 flex-1 select-none items-center justify-center gap-2 whitespace-nowrap rounded-controle border border-linha bg-cartao px-4 text-corpo font-medium text-tinta transition-colors duration-150 ease-padrao hover:bg-campo'

export function FichaLateral({ ficha, erro, carregando, aoHistorico, aoEditar, podeEditar = true, className }: FichaLateralProps) {
  const [aba, setAba] = useState<'compras' | 'top'>('compras')
  if (!ficha) {
    return (
      <aside aria-label="Ficha do cliente" className={cx('rounded-cartao border border-linha bg-cartao p-5', className)}>
        {erro ? (
          <Aviso tom="erro" titulo="Não foi possível abrir a ficha">
            {erro}
          </Aviso>
        ) : (
          <p className="py-10 text-center text-corpo text-apagado">{carregando ? 'Abrindo a ficha' : 'Escolha um cliente na lista'}</p>
        )}
      </aside>
    )
  }
  const whats = enderecoWhatsApp(ficha.telefone)
  const etiquetas = ficha.etiquetas
  return (
    <aside aria-label={`Ficha de ${ficha.nome}`} aria-busy={carregando} className={cx('flex flex-col gap-4 rounded-cartao border border-linha bg-cartao p-4 computador:p-5', className)}>
      <header className="flex items-center gap-3">
        <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-campo text-celula text-secundario">
          {iniciais(ficha.nome)}
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-janela font-medium text-tinta">{ficha.nome}</h2>
          <p className="text-celula text-secundario">
            {[cidadeUF(ficha) !== '—' ? cidadeUF(ficha) : null, `cliente desde ${mesAno(ficha.cliente_desde)}`].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      {erro && <Aviso tom="aviso" titulo="Dados desatualizados">{erro}</Aviso>}
      {ficha.bloqueado && <Aviso tom="erro" titulo="Vendas bloqueadas" />}

      {etiquetas.length > 0 && (
        <ul aria-label="Etiquetas" className="flex flex-wrap gap-x-4 gap-y-1">
          {etiquetas.map((e) => (
            <li key={e}>
              <Situacao tom={TOM_ETIQUETA[e]}>{e === 'aniversario' ? rotuloAniversario(ficha.aniversario) : ROTULO_ETIQUETA[e]}</Situacao>
            </li>
          ))}
        </ul>
      )}

      <dl className="flex flex-col gap-1.5 border-t border-linha pt-3 text-celula">
        <Dado rotulo={documentoRotulo(ficha.documento)}>{documentoFormatado(ficha.documento)}</Dado>
        <Dado rotulo="Telefone">{telefoneFormatado(ficha.telefone) || '—'}</Dado>
        <Dado rotulo="E-mail">{ficha.email || '—'}</Dado>
        <Dado rotulo="Nascimento">{nascimentoEIdade(ficha)}</Dado>
        <Dado rotulo="Última compra">{dataDoServidor(ficha.ultima_compra)}</Dado>
        <Dado rotulo="Saldo de crédito">{reais(ficha.credito_saldo)}</Dado>
        <Dado rotulo="A prazo: limite">{reais(ficha.prazo.limite)}</Dado>
        <Dado rotulo="A prazo: disponível">{reais(ficha.prazo.disponivel)}</Dado>
      </dl>

      <dl className="grid grid-cols-3 gap-2 text-celula">
        <Numero rotulo="Compras">{ficha.compras}</Numero>
        <Numero rotulo="Total gasto">{reais(ficha.total_gasto)}</Numero>
        <Numero rotulo="Ticket médio">{reais(ficha.ticket_medio)}</Numero>
      </dl>

      <div className="flex flex-col">
        <Abas
          rotulo="Compras do cliente"
          itens={[
            { id: 'compras', rotulo: 'Últimas 5 compras' },
            { id: 'top', rotulo: 'Top produtos' },
          ]}
          ativa={aba}
          aoMudar={(id) => setAba(id as 'compras' | 'top')}
          idPainel={(id) => `ficha-${id}`}
        />
        <div id={`ficha-${aba}`} role="tabpanel" className="pt-2">
          {aba === 'compras' ? (
            ficha.ultimas_compras.length === 0 ? (
              <p className="py-2 text-celula text-apagado">Nenhuma compra ainda</p>
            ) : (
              <ul className="flex flex-col">
                {ficha.ultimas_compras.map((c) => (
                  <li key={c.venda_id} className="flex min-h-7 items-center gap-3 font-mono text-celula">
                    <span className="numeros whitespace-nowrap text-secundario">
                      <span className="computador:hidden">{dataDoServidor(c.finalizada_em).slice(0, 5)}</span>
                      <span className="max-computador:hidden">{dataDoServidor(c.finalizada_em)}</span>
                    </span>
                    <span className="numeros whitespace-nowrap text-apagado">{rotuloCompra(c.tipo, c.numero)}</span>
                    <span className="numeros ml-auto text-tinta">{reais(c.total)}</span>
                  </li>
                ))}
              </ul>
            )
          ) : ficha.top_produtos.length === 0 ? (
            <p className="py-2 text-celula text-apagado">Nenhum produto ainda</p>
          ) : (
            <ul className="flex flex-col">
              {ficha.top_produtos.map((p) => (
                <li key={p.produto_id} className="flex min-h-7 items-center gap-3 text-celula">
                  <span className="min-w-0 flex-1 truncate text-tinta">{p.descricao}</span>
                  <span className="numeros font-mono text-secundario">{p.quantidade}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {ficha.observacao && (
        <div className="flex flex-col gap-1">
          <h3 className="text-meta text-secundario">Observação</h3>
          <p className="text-corpo text-tinta">{ficha.observacao}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Botao larguraTotal onClick={aoHistorico}>
          Ver histórico completo
          <Tecla aria-hidden className="max-tablet:hidden">F4</Tecla>
        </Botao>
        <div className="flex gap-2">
          {whats ? (
            <a href={whats} target="_blank" rel="noopener noreferrer" className={BOTAO_LINK}>
              <Icone nome="whats" className="text-secundario" />
              WhatsApp
            </a>
          ) : (
            <span aria-disabled className={cx(BOTAO_LINK, 'cursor-not-allowed opacity-45 hover:bg-cartao')}>
              <Icone nome="whats" className="text-secundario" />
              WhatsApp
            </span>
          )}
          {podeEditar && (
            <Botao className="flex-1" icone="lapis" onClick={aoEditar}>
              Editar
            </Botao>
          )}
        </div>
      </div>
    </aside>
  )
}

function documentoRotulo(documento: string | null): string {
  const n = (documento ?? '').replace(/\D/g, '').length
  return n === 14 ? 'CNPJ' : n === 11 ? 'CPF' : 'CPF/CNPJ'
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-secundario">{rotulo}</dt>
      <dd className="numeros min-w-0 break-words text-right font-mono text-tinta">{children}</dd>
    </div>
  )
}

function Numero({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="truncate text-meta text-secundario">{rotulo}</dt>
      <dd className="numeros whitespace-nowrap font-mono text-celula text-tinta computador:text-corpo">{children}</dd>
    </div>
  )
}
