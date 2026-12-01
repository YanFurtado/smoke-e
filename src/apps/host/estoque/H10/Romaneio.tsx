// Romaneio de uma transferência: folha para imprimir (só o romaneio sai na impressora). Conta só o que foi
// transferido de fato e mostra à parte o que foi desfeito.
import { createPortal } from 'react-dom'
import { Botao, Janela, numero, reais } from '@/ui'
import { dataHora, NOME_LOCAL } from '../_comum/locais'
import type { Transferencia } from './dados'
import { codigoTr, totais } from './regras'

const CSS_IMPRESSAO = `
@media print {
  body * { visibility: hidden !important; }
  .h10-romaneio-impressao, .h10-romaneio-impressao * { visibility: visible !important; }
  .h10-romaneio-impressao { position: absolute; inset: 0; padding: 16mm; background: #fff; }
}
@media screen { .h10-romaneio-impressao { display: none; } }
`

function Folha({ t, loja }: { t: Transferencia; loja: string }) {
  const { feitos, desfeitos, unidades, valor, unidadesDesfeitas } = totais(t)
  return (
    <div className="flex flex-col gap-4 font-mono text-celula text-tinta" data-testid="h10-romaneio">
      <div className="flex justify-between gap-4 border-b border-linha pb-3">
        <div>
          <p className="font-sans text-janela">Romaneio de transferência {codigoTr(t.numero)}</p>
          <p className="text-secundario">{loja}</p>
        </div>
        <div className="text-right text-secundario">
          <p>{dataHora(t.criado_em, true)}</p>
          <p>{t.usuario ?? ''}</p>
        </div>
      </div>
      <p>
        De: {NOME_LOCAL[t.origem]} · Para: {NOME_LOCAL[t.destino]}
        {t.observacao ? ` · ${t.observacao}` : ''}
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-linha text-left text-secundario">
            <th className="py-1 font-normal">Código</th>
            <th className="py-1 font-normal">Produto</th>
            <th className="py-1 text-right font-normal">Qtde</th>
            <th className="py-1 text-right font-normal">Custo</th>
            <th className="py-1 text-right font-normal">Conferido</th>
          </tr>
        </thead>
        <tbody>
          {feitos.map((i) => (
            <tr key={i.id} className="border-b border-linha/50">
              <td className="py-1">{String(i.codigo).padStart(6, '0')}</td>
              <td className="py-1 font-sans">{i.descricao}</td>
              <td className="py-1 text-right">{numero(i.quantidade)}</td>
              <td className="py-1 text-right">{reais(i.quantidade * i.custo_unitario, { simbolo: false })}</td>
              <td className="py-1 text-right">[  ]</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Total transferido: {feitos.length} {feitos.length === 1 ? 'produto' : 'produtos'} · {numero(unidades)} un. · {reais(valor)} a custo
      </p>
      {desfeitos.length > 0 && (
        <div className="text-secundario">
          <p>Desfeito (não conta no total): {numero(unidadesDesfeitas)} un.</p>
          {desfeitos.map((i) => (
            <p key={i.id}>
              {numero(i.quantidade)} × {i.descricao} · {i.motivo_desfazer ?? ''}
              {i.desfeito_por ? ` · ${i.desfeito_por}` : ''}
            </p>
          ))}
        </div>
      )}
      <div className="mt-8 grid grid-cols-2 gap-8 font-sans text-meta text-secundario">
        <p className="border-t border-tinta pt-1">Separado por</p>
        <p className="border-t border-tinta pt-1">Recebido por</p>
      </div>
    </div>
  )
}

export function JanelaRomaneio({ t, loja, aoFechar }: { t: Transferencia | null; loja: string; aoFechar: () => void }) {
  if (!t) return null
  return (
    <>
      <Janela
        aberta
        titulo="Romaneio"
        aoFechar={aoFechar}
        largura={640}
        rodape={
          <>
            <Botao onClick={aoFechar}>Fechar</Botao>
            <Botao variante="principal" icone="impressora" onClick={() => window.print()}>
              Imprimir
            </Botao>
          </>
        }
      >
        <div className="rounded-controle border border-linha bg-papel p-4">
          <Folha t={t} loja={loja} />
        </div>
      </Janela>
      {createPortal(
        <>
          <style>{CSS_IMPRESSAO}</style>
          <div className="h10-romaneio-impressao" aria-hidden>
            <Folha t={t} loja={loja} />
          </div>
        </>,
        document.body,
      )}
    </>
  )
}
