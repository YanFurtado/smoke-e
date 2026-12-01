// Itens da nota (H12): tabela no tablet e computador, cartões no celular. Cada item mostra com o que foi ligado e,
// quando falta decidir (sem ligação) ou há quantidade fracionada, os botões para resolver ali mesmo.
import { Botao, cx, numero, reais, Situacao, useTamanho, type TomSituacao } from '@/ui'
import { ligacaoDoItem, numeroDoItem, produtoDoItem, quantidadeTexto, ROTULO_STATUS, statusDoItem, type Escolha, type ItemNota, type StatusItem } from './regras'

const TOM: Record<StatusItem, TomSituacao> = { ligado: 'positivo', escolhido: 'positivo', novo: 'positivo', escolher: 'aviso', fora: 'apagado', bloqueia: 'erro' }

const GRADE = 'tablet:grid tablet:grid-cols-[32px_76px_minmax(0,2fr)_64px_40px_72px_minmax(0,1.6fr)_150px]'

export interface AcoesItem {
  escolher: (i: ItemNota) => void
  cadastrar: (i: ItemNota) => void
  deixarDeFora: (i: ItemNota) => void
  voltar: (i: ItemNota) => void
}

function rotuloLigacao(item: ItemNota, escolha: Escolha | undefined, status: StatusItem): string {
  if (status === 'ligado') return ligacaoDoItem(item)
  return ROTULO_STATUS[status]
}

function Acoes({ item, status, acoes }: { item: ItemNota; status: StatusItem; acoes: AcoesItem }) {
  const n = numeroDoItem(item.n_item)
  if (status === 'escolher')
    return (
      <div className="flex flex-wrap gap-2">
        <Botao tamanho="compacto" icone="busca" onClick={() => acoes.escolher(item)} aria-label={`Escolher produto do item ${n}`}>
          Escolher produto
        </Botao>
        <Botao tamanho="compacto" icone="mais" onClick={() => acoes.cadastrar(item)} aria-label={`Cadastrar novo para o item ${n}`}>
          Cadastrar novo
        </Botao>
        <Botao tamanho="compacto" variante="fantasma" onClick={() => acoes.deixarDeFora(item)} aria-label={`Não dar entrada no item ${n}`}>
          Não dar entrada
        </Botao>
      </div>
    )
  if (status === 'bloqueia')
    return (
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-celula text-erro">Quantidade fracionada bloqueia a entrada</span>
        <Botao tamanho="compacto" onClick={() => acoes.deixarDeFora(item)} aria-label={`Deixar o item ${n} de fora`}>
          Deixar de fora
        </Botao>
      </div>
    )
  if (status === 'fora')
    return (
      <Botao tamanho="compacto" variante="fantasma" onClick={() => acoes.voltar(item)} aria-label={`Voltar atrás no item ${n}`}>
        Voltar atrás
      </Botao>
    )
  if (status === 'escolhido' || status === 'novo')
    return (
      <div className="flex flex-wrap gap-2">
        <Botao tamanho="compacto" variante="fantasma" onClick={() => acoes.escolher(item)} aria-label={`Trocar o produto do item ${n}`}>
          Trocar produto
        </Botao>
        <Botao tamanho="compacto" variante="fantasma" onClick={() => acoes.voltar(item)} aria-label={`Desfazer a escolha do item ${n}`}>
          Desfazer escolha
        </Botao>
      </div>
    )
  return null
}

export function ItensDaNota({ itens, escolhas, acoes }: { itens: ItemNota[]; escolhas: Record<number, Escolha>; acoes: AcoesItem }) {
  const celular = useTamanho() === 'celular'
  return (
    <div className="overflow-hidden rounded-cartao border border-linha bg-cartao" data-testid="h12-itens">
      {!celular && (
        <div aria-hidden className={cx('hidden gap-3 border-b border-linha px-4 py-2 text-celula text-secundario', GRADE)}>
          <span>Item</span>
          <span>Cód. forn.</span>
          <span>Descrição na nota</span>
          <span className="text-right">Qtde</span>
          <span>Un.</span>
          <span className="text-right">Custo</span>
          <span>Produto no sistema</span>
          <span>Ligação</span>
        </div>
      )}
      <ul aria-label="Itens da nota" className="flex flex-col">
        {itens.map((i) => {
          const escolha = escolhas[i.n_item]
          const status = statusDoItem(i, escolha)
          const produto = produtoDoItem(i, escolha)
          const pede = status === 'escolher' || status === 'bloqueia'
          return (
            <li
              key={i.n_item}
              data-status={status}
              className={cx('border-b border-linha px-4 py-3 last:border-b-0', status === 'bloqueia' && 'bg-erro/5', status === 'escolher' && 'bg-campo')}
            >
              {celular ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-corpo text-tinta">{produto?.nome ?? i.descricao}</span>
                    <span className="font-mono text-meta text-apagado">
                      {numeroDoItem(i.n_item)} · {quantidadeTexto(i.quantidade)} {i.unidade} ·{' '}
                      {status === 'ligado' ? ligacaoDoItem(i).toLowerCase() : status === 'bloqueia' ? 'fracionada' : status === 'escolher' ? 'sem ligação' : status === 'novo' ? 'cadastrado agora · fiscal pendente' : ROTULO_STATUS[status].toLowerCase()}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="font-mono text-corpo text-tinta">{reais(i.valor_unitario, { simbolo: false })}</span>
                    <Situacao tom={TOM[status]}>{status === 'ligado' ? 'Ligado' : ROTULO_STATUS[status]}</Situacao>
                  </div>
                </div>
              ) : (
                <div className={cx('items-center gap-3 text-corpo', GRADE)}>
                  <span className="font-mono text-celula text-secundario">{numeroDoItem(i.n_item)}</span>
                  <span className="truncate font-mono text-celula text-secundario">{i.codigo_fornecedor}</span>
                  <span className="truncate text-tinta">{i.descricao}</span>
                  <span className={cx('text-right font-mono', i.fracionada ? 'text-erro' : 'text-tinta')}>{quantidadeTexto(i.quantidade)}</span>
                  <span className="text-secundario">{i.unidade}</span>
                  <span className="text-right font-mono text-tinta">{reais(i.valor_unitario, { simbolo: false })}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className={cx('truncate', produto ? 'text-tinta' : 'text-secundario')}>{produto?.nome ?? (status === 'bloqueia' || status === 'fora' ? 'Não entra' : 'Sem ligação')}</span>
                    {status === 'novo' && <span className="truncate text-meta text-aviso">dados fiscais pendentes</span>}
                  </span>
                  <Situacao tom={TOM[status]}>{rotuloLigacao(i, escolha, status)}</Situacao>
                </div>
              )}
              {(pede || status === 'fora' || status === 'escolhido' || status === 'novo') && (
                <div className={cx('mt-2', !celular && 'tablet:pl-[108px]')}>
                  <Acoes item={i} status={status} acoes={acoes} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="sr-only">{numero(itens.length)} itens</p>
    </div>
  )
}
