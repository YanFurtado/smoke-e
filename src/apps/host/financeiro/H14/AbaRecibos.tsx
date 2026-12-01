// Aba Pagamentos e recibos da H14: todos os recibos (recibos_cliente) com parcelas pagas, forma, valor,
// quem deu baixa e a situação, e os botões Recibo (H16) e Desfazer baixa (só no mesmo dia, pelo banco).
import { Botao, Situacao, Tabela, type ColunaTabela, reais, useTamanho } from '@/ui'
import { dataHora, diaMes, numeroRecibo, situacaoRecibo, type ReciboLinha } from './regras'

export interface AbaRecibosProps {
  recibos: ReciboLinha[] | null
  escolhido: string | null
  aoEscolher: (reciboId: string) => void
  aoRecibo: (r: ReciboLinha) => void
  aoDesfazer: (r: ReciboLinha) => void
}

export function AbaRecibos({ recibos, escolhido, aoEscolher, aoRecibo, aoDesfazer }: AbaRecibosProps) {
  const celular = useTamanho() === 'celular'
  if (!recibos) return <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Carregando recibos</p>

  const colunas: ColunaTabela<ReciboLinha>[] = [
    { id: 'numero', titulo: 'Recibo', mono: true, principal: true, largura: '64px', celula: (r) => numeroRecibo(r.numero) },
    { id: 'data', titulo: 'Data', mono: true, largura: 'minmax(132px,1.1fr)', celula: (r) => dataHora(r.criado_em) },
    { id: 'parcelas', titulo: 'Parcelas pagas', largura: 'minmax(96px,1.2fr)', ocultarNoTablet: true, celula: (r) => r.parcelas ?? '—' },
    { id: 'forma', titulo: 'Forma', largura: 'minmax(88px,1fr)', celula: (r) => r.formas ?? '—' },
    { id: 'valor', titulo: 'Valor', alinhar: 'direita', mono: true, largura: 'minmax(72px,0.8fr)', celula: (r) => reais(r.valor_pago, { simbolo: false }) },
    { id: 'usuario', titulo: 'Baixa por', largura: 'minmax(64px,0.7fr)', ocultarNoTablet: true, celula: (r) => r.usuario ?? '—' },
    {
      id: 'situacao',
      titulo: 'Situação',
      largura: 'minmax(132px,1.2fr)',
      celula: (r) => {
        const s = situacaoRecibo(r)
        return <Situacao tom={s.tom}>{s.rotulo}</Situacao>
      },
    },
    {
      id: 'acoes',
      titulo: '',
      largura: '212px',
      alinhar: 'direita',
      celula: (r) => (
        <span className="flex justify-end gap-2" onDoubleClick={(e) => e.stopPropagation()}>
          <Botao tamanho="compacto" tabIndex={-1} icone="doc" onClick={() => aoRecibo(r)} aria-label={`Recibo ${numeroRecibo(r.numero)}`}>
            Recibo
          </Botao>
          {(
            <Botao
              tamanho="compacto"
              tabIndex={-1}
              icone="voltar"
              className={r.desfeito ? 'invisible' : undefined}
              aria-hidden={r.desfeito || undefined}
              disabled={r.desfeito || !r.pode_desfazer}
              title={r.pode_desfazer ? undefined : 'Desfazer só no mesmo dia da baixa'}
              onClick={() => aoDesfazer(r)}
              aria-label={`Desfazer a baixa do recibo ${numeroRecibo(r.numero)}`}
            >
              Desfazer
            </Botao>
          )}
        </span>
      ),
    },
  ]

  const sel = recibos.find((r) => r.recibo_id === escolhido) ?? null

  return (
    <div className="flex flex-col gap-3">
      <Tabela
        rotulo="Recibos"
        colunas={colunas}
        linhas={recibos}
        chave={(r) => r.recibo_id}
        selecionada={escolhido}
        aoSelecionar={(id) => aoEscolher(id)}
        aoAbrir={(r) => (celular ? aoEscolher(r.recibo_id) : aoRecibo(r))}
        cartao={(r) => {
          const s = situacaoRecibo(r)
          return {
            titulo: `Recibo ${numeroRecibo(r.numero)} · ${reais(r.valor_pago)}`,
            sub: [diaMes(r.criado_em), r.formas, r.usuario].filter(Boolean).join(' · '),
            direitaSub: <Situacao tom={s.tom}>{s.rotulo}</Situacao>,
          }
        }}
        vazio="Nenhum pagamento ainda"
      />
      {celular && sel && (
        <div className="grid grid-cols-2 gap-3">
          <Botao icone="doc" larguraTotal onClick={() => aoRecibo(sel)}>
            Recibo
          </Botao>
          <Botao icone="voltar" larguraTotal disabled={sel.desfeito || !sel.pode_desfazer} onClick={() => aoDesfazer(sel)}>
            Desfazer baixa
          </Botao>
        </div>
      )}
      <p className="text-meta text-apagado">Desfazer só no mesmo dia da baixa, com motivo e senha do administrador</p>
    </div>
  )
}
