// Conta a pagar da sangria para fornecedor: as contas em aberto da loja (fornecedor, documento, vencimento,
// valor), uma escolhida com setas ou toque. Lista rola dentro da janela; com muitas contas aparece a busca.
import { useId, useMemo, useState } from 'react'
import { Aviso, Botao, Campo, cx, reais, Tabela, type ColunaTabela } from '@/ui'
import type { ContaAPagar } from './banco'
import { CONTAS_PARA_BUSCAR, dataDoVencimento, filtrarContas, nomeDaConta, textoParcial } from './regras'

export interface ContasAPagarProps {
  /** null enquanto carrega. */
  contas: ContaAPagar[] | null
  erro: string | null
  selecionada: string | null
  aoEscolher: (conta: ContaAPagar) => void
  aoTentarDeNovo: () => void
  desabilitado?: boolean
  /** Mensagem de erro da escolha (ex.: "Escolha a conta a pagar"). */
  erroEscolha?: string
}

const sem = (n: number) => reais(n, { simbolo: false })

export function ContasAPagar({ contas, erro, selecionada, aoEscolher, aoTentarDeNovo, desabilitado, erroEscolha }: ContasAPagarProps) {
  const idRotulo = useId()
  const [busca, setBusca] = useState('')
  const visiveis = useMemo(() => (contas ? filtrarContas(contas, busca) : []), [contas, busca])
  const comBusca = (contas?.length ?? 0) > CONTAS_PARA_BUSCAR

  const colunas: ColunaTabela<ContaAPagar>[] = useMemo(
    () => [
      {
        id: 'fornecedor',
        titulo: 'Fornecedor',
        largura: 'minmax(0,1.7fr)',
        principal: true,
        celula: (c) => (
          <span className="block min-w-0">
            <span className="block truncate">{nomeDaConta(c)}</span>
            {textoParcial(c) && <span className="block truncate text-meta text-apagado">{textoParcial(c)}</span>}
          </span>
        ),
      },
      { id: 'documento', titulo: 'Documento', largura: 'minmax(0,1fr)', mono: true, celula: (c) => <span className="block truncate">{c.documento ?? '—'}</span> },
      {
        id: 'vencimento',
        titulo: 'Vencimento',
        largura: '96px',
        mono: true,
        celula: (c) => (
          <span className={cx(c.vencida && 'text-erro')} title={c.vencida ? 'Vencida' : undefined}>
            {dataDoVencimento(c.vencimento)}
          </span>
        ),
      },
      { id: 'valor', titulo: 'Valor', largura: '84px', alinhar: 'direita', mono: true, celula: (c) => sem(c.valor) },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-1" aria-disabled={desabilitado || undefined}>
      <span id={idRotulo} className="text-celula leading-4 text-secundario">
        Conta a pagar
      </span>

      {erro ? (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar as contas a pagar"
          acao={
            <Botao tamanho="compacto" onClick={aoTentarDeNovo}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      ) : !contas ? (
        <p className="rounded-cartao border border-linha bg-cartao px-4 py-6 text-center text-celula text-apagado" aria-busy="true">
          Carregando as contas a pagar
        </p>
      ) : (
        <>
          {comBusca && (
            <Campo
              aria-label="Buscar conta a pagar"
              placeholder="Buscar fornecedor ou documento"
              icone="busca"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              autoComplete="off"
              className="mb-1"
            />
          )}
          <div className={cx('max-h-56 overflow-y-auto rounded-cartao', desabilitado && 'pointer-events-none opacity-60')} aria-labelledby={idRotulo} role="group">
            <Tabela
              rotulo="Contas a pagar em aberto"
              colunas={colunas}
              linhas={visiveis}
              chave={(c) => c.id}
              selecionada={selecionada}
              aoSelecionar={(_, c) => aoEscolher(c)}
              cartao={(c) => ({
                titulo: nomeDaConta(c),
                sub: `${c.documento ?? 'Sem documento'} · vence ${dataDoVencimento(c.vencimento)}${textoParcial(c) ? ` · ${textoParcial(c)}` : ''}`,
                direita: sem(c.valor),
              })}
              vazio={contas.length === 0 ? 'Nenhuma conta a pagar em aberto' : 'Nenhuma conta com esse nome ou documento'}
            />
          </div>
        </>
      )}
      {erroEscolha && <p className="text-meta text-erro">{erroEscolha}</p>}
    </div>
  )
}
