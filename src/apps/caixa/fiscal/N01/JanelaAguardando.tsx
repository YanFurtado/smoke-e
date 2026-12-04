// N01 · Vendas aguardando a SEFAZ (deste terminal). A venda já foi finalizada e paga, a NFC-e saiu com o número da série do terminal e a
// SEFAZ ainda não autorizou: aqui o operador retoma. "Retomar" abre a N02, que lê a nota no banco e decide: emite (nota sem chave),
// manda consultar (nota enviada sem resposta) ou abre a N07 (rejeitada, denegada). Nada se reemite sem o banco dizer que pode.
import { Botao, Icone, Janela, Situacao, reais } from '@/ui'
import { horaLocal, numeroNota } from '../_comum/formato'
import { situacaoDaPendencia, type VendaAguardando } from './regras'

export interface JanelaAguardandoProps {
  aberta: boolean
  /** null = ainda lendo. */
  vendas: VendaAguardando[] | null
  /** Falha ao ler a lista (a lista antiga continua na tela, se houver). */
  erro: string | null
  aoRetomar: (v: VendaAguardando) => void
  aoAtualizar: () => void
  aoFechar: () => void
}

export function JanelaAguardando({ aberta, vendas, erro, aoRetomar, aoAtualizar, aoFechar }: JanelaAguardandoProps) {
  return (
    <Janela
      aberta={aberta}
      titulo="Vendas aguardando a SEFAZ"
      aoFechar={aoFechar}
      largura={560}
      rodape={
        <>
          <Botao icone="atualizar" onClick={aoAtualizar}>
            Atualizar
          </Botao>
          <Botao variante="principal" onClick={aoFechar}>
            Fechar
          </Botao>
        </>
      }
    >
      <p className="text-corpo text-secundario">
        Estas vendas já foram pagas e finalizadas, mas a NFC-e ainda não foi autorizada. O caixa só fecha quando todas estiverem
        autorizadas ou abandonadas.
      </p>

      {erro && (
        <p role="alert" className="mt-3 text-celula text-erro">
          {erro}
        </p>
      )}

      {vendas === null && !erro && <p className="mt-4 text-corpo text-secundario">Lendo as vendas…</p>}

      {vendas !== null && vendas.length === 0 && !erro && (
        <p data-testid="n01-sem-pendencias" className="mt-4 flex items-center gap-2 text-corpo text-positivo">
          <Icone nome="sucesso" />
          Nenhuma venda aguardando autorização.
        </p>
      )}

      {vendas !== null && vendas.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2" aria-label="Vendas aguardando a SEFAZ">
          {vendas.map((v, i) => {
            const s = situacaoDaPendencia(v)
            return (
              <li
                key={v.nfceId}
                data-testid="n01-pendente"
                className="flex flex-col gap-3 rounded-controle border border-linha bg-cartao p-3 tablet:flex-row tablet:items-center"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-corpo font-medium">
                    <span className="font-mono">
                      NFC-e {v.serie} · {numeroNota(v.numero)}
                    </span>
                    <span className="font-mono">{reais(v.total)}</span>
                  </p>
                  <p className="truncate text-celula text-secundario">
                    {[v.cliente ?? 'Consumidor não identificado', v.atualizadoEm ? `última tentativa ${horaLocal(v.atualizadoEm)}` : null].filter(Boolean).join(' · ')}
                  </p>
                  <Situacao tom={s.tom} className="mt-1">
                    {s.texto}
                  </Situacao>
                  {s.detalhe && <p className="text-celula text-secundario">{s.detalhe}</p>}
                </div>
                <Botao variante={s.tom === 'erro' ? 'secundario' : 'principal'} tamanho="compacto" data-autofoco={i === 0 ? true : undefined} onClick={() => aoRetomar(v)}>
                  Retomar
                </Botao>
              </li>
            )
          })}
        </ul>
      )}
    </Janela>
  )
}
