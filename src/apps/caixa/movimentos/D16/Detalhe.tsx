// Detalhe do DAV escolhido: número, situação, hora · terminal · operador, cliente, itens, totais,
// pagamentos e, quando houver, a devolução, o cancelamento e a NFC-e em que foi importado.
import { forwardRef, type ReactNode } from 'react'
import { Botao, cx, reais, Situacao } from '@/ui'
import { formatar } from '@/lib/dispositivos'
import type { VendaDetalhe } from './banco'
import { situacaoDoDav } from './regras'

const valor = (n: number) => reais(n, { simbolo: false })
const hora = (iso: string) => formatar.dataHora(iso).slice(11)

export interface DetalheProps {
  venda: VendaDetalhe | null
  carregando: boolean
  erro: string | null
  /** Abre o menu ⋯ do DAV no ponto dado. */
  aoMenu: (ponto: { x: number; y: number }) => void
  className?: string
}

export const Detalhe = forwardRef<HTMLElement, DetalheProps>(function Detalhe({ venda, carregando, erro, aoMenu, className }, ref) {
  const caixa = (conteudo: ReactNode) => (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Detalhe da venda"
      className={cx('rounded-cartao border border-linha bg-cartao px-5 py-5 outline-none focus-visible:ring-1 focus-visible:ring-app tablet:px-6', className)}
    >
      {conteudo}
    </section>
  )
  if (erro) return caixa(<p className="text-corpo text-erro">{erro}</p>)
  if (!venda) return caixa(<p className="text-corpo text-apagado">{carregando ? 'Lendo a venda' : 'Escolha um DAV na lista'}</p>)

  const sit = situacaoDoDav({ situacao: venda.situacao, devolvido: venda.devolvido_valor > 0 })
  const ativos = venda.itens.filter((i) => !i.cancelado)
  const cancelados = venda.itens.filter((i) => i.cancelado)
  const desconto = venda.desconto_itens + venda.desconto_valor
  const quando = venda.finalizada_em ?? venda.aberta_em

  return caixa(
    <div className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-mono text-janela font-medium">DAV {String(venda.numero ?? 0).padStart(6, '0')}</h2>
          <p className="mt-1 text-celula text-secundario">
            {[hora(quando), venda.terminal?.nome, venda.operador].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Situacao tom={sit.tom}>{sit.texto}</Situacao>
          <Botao
            tamanho="compacto"
            variante="fantasma"
            icone="pontos"
            aria-label="Ações do DAV"
            aria-haspopup="menu"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              aoMenu({ x: r.right, y: r.bottom })
            }}
          />
        </div>
      </div>

      <div className="mt-4 border-t border-linha pt-4">
        <p className="text-meta text-apagado">Cliente</p>
        <div className="mt-0.5 flex items-baseline justify-between gap-3 text-corpo">
          <span className="min-w-0 truncate">{venda.cliente?.nome ?? 'Não identificado'}</span>
          {venda.cliente?.telefone && <span className="shrink-0 font-mono text-celula text-secundario">{venda.cliente.telefone}</span>}
        </div>
      </div>

      <ul aria-label="Itens" className="mt-4 flex flex-col gap-3 border-t border-linha pt-4">
        {ativos.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-corpo">{i.descricao}</p>
              <p className="font-mono text-meta text-apagado">
                {String(i.codigo).padStart(6, '0')} · {i.quantidade} × {valor(i.preco_unitario)}
              </p>
            </div>
            <span className="shrink-0 font-mono text-corpo">{valor(i.total)}</span>
          </li>
        ))}
        {cancelados.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-3 text-apagado">
            <div className="min-w-0">
              <p className="text-corpo line-through">{i.descricao}</p>
              <p className="font-mono text-meta">Cancelado · {i.quantidade} × {valor(i.preco_unitario)}</p>
            </div>
            <span className="shrink-0 font-mono text-corpo line-through">{valor(i.total)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-4 flex flex-col gap-1.5 border-t border-linha pt-4 text-corpo">
        <Linha rotulo="Subtotal" valor={valor(venda.subtotal)} />
        <Linha rotulo="Desconto" valor={valor(desconto)} />
        {venda.acrescimo_valor > 0 && <Linha rotulo="Acréscimo" valor={valor(venda.acrescimo_valor)} />}
        {venda.pagamentos
          .filter((p) => p.ativo)
          .map((p) => (
            <Linha key={p.id} rotulo={p.parcelas > 1 ? `${p.forma} ${p.parcelas}x` : p.forma} valor={valor(p.valor)} />
          ))}
        {venda.troco > 0 && <Linha rotulo="Troco" valor={valor(venda.troco)} />}
        <Linha rotulo="Total" valor={valor(venda.total)} forte />
      </dl>

      {venda.devolucoes.map((d) => (
        <Quadrinho key={d.id} tom="aviso" titulo={`Devolução às ${hora(d.criado_em)}`}>
          Devolução {d.numero} · {reais(d.valor_total)}
        </Quadrinho>
      ))}
      {venda.cancelamento && (
        <Quadrinho tom="erro" titulo={`Cancelado às ${hora(venda.cancelamento.criado_em)}`}>
          {venda.cancelamento.motivo}
          {venda.cancelamento.observacao ? ` · ${venda.cancelamento.observacao}` : ''}
          {venda.cancelamento.autorizador ? ` · autorizado por ${venda.cancelamento.autorizador}` : ''}
        </Quadrinho>
      )}
      {venda.situacao === 'importada' && venda.nfce && (
        <Quadrinho tom="info" titulo="Importado no NFC-e">
          Série {venda.nfce.serie} · nota {venda.nfce.numero}
        </Quadrinho>
      )}
    </div>,
  )
})

function Linha({ rotulo, valor: v, forte = false }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className={cx('flex items-center justify-between gap-3', forte && 'font-medium')}>
      <dt className={forte ? 'text-tinta' : 'text-secundario'}>{rotulo}</dt>
      <dd className="font-mono">{v}</dd>
    </div>
  )
}

function Quadrinho({ tom, titulo, children }: { tom: 'aviso' | 'erro' | 'info'; titulo: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-controle bg-campo px-4 py-3">
      <Situacao tom={tom}>{titulo}</Situacao>
      <p className="mt-1 pl-3.5 text-celula text-secundario">{children}</p>
    </div>
  )
}
