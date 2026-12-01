// Cartões da direita da H05: Crédito do cliente (saldo e movimentos) e Venda a prazo (limite, em aberto, disponível
// e parcelas). Tudo vem do banco: ficha_cliente, creditos_cliente e parcelas_cliente.
import { useState, type ReactNode } from 'react'
import type { FichaCliente } from '@/lib/rpc'
import { Aviso, Botao, cx, reais, Situacao, useTamanho } from '@/ui'
import { dataDoServidor, dataISO } from '@/apps/caixa/clientes/D15/formato'
import type { MovimentoCredito, ParcelaCliente } from './dados'
import { ORIGEM_CREDITO, rotuloVenda, situacaoDaParcela } from './regras'

const LIMITE_LINHAS = 10
const valores = (n: number) => reais(n, { simbolo: false })

function Cartao({ titulo, acao, children, rotulo }: { titulo: string; acao: ReactNode; children: ReactNode; rotulo: string }) {
  return (
    <section aria-label={rotulo} className="flex flex-col gap-4 rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="whitespace-nowrap text-janela font-normal text-tinta">{titulo}</h2>
        {acao}
      </header>
      {children}
    </section>
  )
}

function Cifra({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-0.5', className)}>
      <dt className="text-celula text-secundario">{rotulo}</dt>
      <dd className="numeros truncate font-mono text-destaque text-tinta tablet:text-janela">{children}</dd>
    </div>
  )
}

function MaisLinhas({ total, aberto, aoAlternar }: { total: number; aberto: boolean; aoAlternar: () => void }) {
  if (total <= LIMITE_LINHAS) return null
  return (
    <Botao variante="fantasma" tamanho="compacto" className="self-start" onClick={aoAlternar}>
      {aberto ? 'Mostrar só os últimos' : `Mostrar todos (${total})`}
    </Botao>
  )
}

// ── Crédito do cliente ──────────────────────────────────────────────────────

export interface CartaoCreditoProps {
  ficha: FichaCliente
  movimentos: MovimentoCredito[] | null
  erro?: string | null
  aoAjustar: () => void
}

export function CartaoCredito({ ficha, movimentos, erro, aoAjustar }: CartaoCreditoProps) {
  const tamanho = useTamanho()
  const [todos, setTodos] = useState(false)
  const lista = movimentos ? (todos ? movimentos : movimentos.slice(0, LIMITE_LINHAS)) : []
  return (
    <Cartao rotulo="Crédito do cliente" titulo="Crédito do cliente" acao={<Botao icone="lapis" tamanho="compacto" onClick={aoAjustar}>Ajustar crédito</Botao>}>
      <dl>
        <Cifra rotulo="Saldo">{reais(ficha.credito_saldo)}</Cifra>
      </dl>
      {erro && <Aviso tom="aviso" titulo="Movimentos indisponíveis">{erro}</Aviso>}
      {movimentos && movimentos.length === 0 && <p className="text-celula text-apagado">Nenhum movimento de crédito ainda</p>}
      {movimentos && movimentos.length > 0 && tamanho === 'celular' && (
        <ul aria-label="Movimentos do crédito" className="flex flex-col rounded-controle border border-linha px-3">
          {lista.map((m) => (
            <li key={m.id} className="flex flex-col gap-0.5 border-b border-linha py-2.5 last:border-0">
              <span className="numeros font-mono text-corpo text-tinta">
                <span className={m.valor < 0 ? 'text-erro' : 'text-positivo'}>{reais(m.valor, { sinal: true })}</span> · {ORIGEM_CREDITO[m.origem] ?? m.origem}
              </span>
              <span className="text-celula text-apagado">
                {dataDoServidor(m.criado_em)}
                {m.documento ? ` · ${m.documento}` : ''}
                {m.usuario ? ` · ${m.usuario}` : ''}
              </span>
              {m.motivo && <span className="text-celula text-secundario">{m.motivo}</span>}
            </li>
          ))}
        </ul>
      )}
      {movimentos && movimentos.length > 0 && tamanho !== 'celular' && (
        <table aria-label="Movimentos do crédito" className="w-full text-celula">
          <thead>
            <tr className="border-b border-linha text-left text-celula text-secundario">
              <th className="py-2 pr-3 font-normal">Data</th>
              <th className="py-2 pr-3 text-right font-normal">Valor</th>
              <th className="py-2 pr-3 font-normal">Origem</th>
              <th className="py-2 pr-3 font-normal">Documento</th>
              <th className="py-2 font-normal">Quem fez</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((m) => (
              <tr key={m.id} className="border-b border-linha last:border-0 align-top">
                <td className="numeros py-2.5 pr-3 font-mono">{dataDoServidor(m.criado_em)}</td>
                <td className={cx('numeros py-2.5 pr-3 text-right font-mono', m.valor < 0 ? 'text-erro' : 'text-positivo')}>{reais(m.valor, { sinal: true, simbolo: false })}</td>
                <td className="py-2.5 pr-3 text-tinta">
                  {ORIGEM_CREDITO[m.origem] ?? m.origem}
                  {m.motivo && <span className="block text-meta text-apagado">{m.motivo}</span>}
                </td>
                <td className="numeros py-2.5 pr-3 font-mono text-secundario">{m.documento || '—'}</td>
                <td className="py-2.5 text-secundario">{m.usuario || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {movimentos && <MaisLinhas total={movimentos.length} aberto={todos} aoAlternar={() => setTodos((v) => !v)} />}
      {!movimentos && !erro && <p className="text-celula text-apagado">Carregando os movimentos</p>}
    </Cartao>
  )
}

// ── Venda a prazo ───────────────────────────────────────────────────────────

export interface CartaoPrazoProps {
  ficha: FichaCliente
  parcelas: ParcelaCliente[] | null
  erro?: string | null
  /** Aviso devolvido por alterar_limite_prazo ("Limite abaixo do que o cliente já deve …"). */
  aviso?: string | null
  aoAlterar: () => void
}

export function CartaoPrazo({ ficha, parcelas, erro, aviso, aoAlterar }: CartaoPrazoProps) {
  const tamanho = useTamanho()
  const [todas, setTodas] = useState(false)
  const lista = parcelas ? (todas ? parcelas : parcelas.slice(0, LIMITE_LINHAS)) : []
  const p = ficha.prazo
  return (
    <Cartao rotulo="Venda a prazo" titulo="Venda a prazo" acao={<Botao icone="cadeado" tamanho="compacto" onClick={aoAlterar}>Alterar limite e bloqueio</Botao>}>
      <dl className="grid grid-cols-3 gap-3">
        <Cifra rotulo="Limite">{reais(p.limite)}</Cifra>
        <Cifra rotulo="Em aberto">{reais(p.em_aberto)}</Cifra>
        <Cifra rotulo="Disponível">{reais(p.disponivel)}</Cifra>
      </dl>
      {(p.bloqueado || p.vencido) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {p.bloqueado && <Situacao tom="erro">Bloqueado a prazo</Situacao>}
          {p.vencido && <Situacao tom="aviso">Parcela vencida</Situacao>}
        </div>
      )}
      {aviso && <Aviso tom="aviso" titulo={aviso} />}
      {erro && <Aviso tom="aviso" titulo="Parcelas indisponíveis">{erro}</Aviso>}
      {parcelas && parcelas.length === 0 && <p className="text-celula text-apagado">Nenhuma compra a prazo</p>}
      {parcelas && parcelas.length > 0 && tamanho === 'celular' && (
        <ul aria-label="Parcelas" className="flex flex-col rounded-controle border border-linha px-3">
          {lista.map((x) => {
            const s = situacaoDaParcela(x)
            return (
              <li key={x.titulo_id} className="flex items-start justify-between gap-3 border-b border-linha py-2.5 last:border-0">
                <span className="flex min-w-0 flex-col">
                  <span className="text-corpo text-tinta">
                    {rotuloVenda(x.venda_tipo, x.venda_numero)} · parcela {x.parcela} de {x.total_parcelas}
                  </span>
                  <span className="text-celula text-apagado">vence {dataISO(x.vencimento)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="numeros font-mono text-corpo text-tinta">{s.rotulo === 'Paga' ? '—' : reais(x.valor)}</span>
                  <Situacao tom={s.tom}>{s.rotulo}</Situacao>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {parcelas && parcelas.length > 0 && tamanho !== 'celular' && (
        <table aria-label="Parcelas" className="w-full text-celula">
          <thead>
            <tr className="border-b border-linha text-left text-celula text-secundario">
              <th className="py-2 pr-3 font-normal">Venda</th>
              <th className="py-2 pr-3 font-normal">Parcela</th>
              <th className="py-2 pr-3 font-normal">Vencimento</th>
              <th className="py-2 pr-3 text-right font-normal">Valor</th>
              <th className="py-2 font-normal">Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => {
              const s = situacaoDaParcela(x)
              return (
                <tr key={x.titulo_id} className="border-b border-linha last:border-0">
                  <td className="numeros py-2.5 pr-3 font-mono">{rotuloVenda(x.venda_tipo, x.venda_numero)}</td>
                  <td className="py-2.5 pr-3 text-secundario">
                    {x.parcela} de {x.total_parcelas}
                  </td>
                  <td className="numeros py-2.5 pr-3 font-mono text-secundario">{dataISO(x.vencimento)}</td>
                  <td className="numeros py-2.5 pr-3 text-right font-mono">{s.rotulo === 'Paga' ? '—' : valores(x.valor)}</td>
                  <td className="py-2.5">
                    <Situacao tom={s.tom}>{s.rotulo}</Situacao>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {parcelas && <MaisLinhas total={parcelas.length} aberto={todas} aoAlternar={() => setTodas((v) => !v)} />}
      {!parcelas && !erro && <p className="text-celula text-apagado">Carregando as parcelas</p>}
    </Cartao>
  )
}
