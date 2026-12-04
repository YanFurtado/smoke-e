// N01 · faixa da venda no Cupom fiscal, logo abaixo da busca: o CPF na nota e as vendas deste terminal que aguardam a SEFAZ (o caminho
// visível para retomar uma NFC-e que não fechou: emitir, consultar, corrigir e reemitir, abandonar). A D04 monta esta faixa no modo NFC-e.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Aviso, Botao } from '@/ui'
import { rotuloDocumento } from '../_comum/formato'
import * as dados from './dados'
import { JanelaAguardando } from './JanelaAguardando'
import { JanelaCpfNota } from './JanelaCpfNota'
import { textoAguardando, type VendaAguardando } from './regras'

export interface RetomadaNfce {
  nfceId: string
  vendaId: string
  serie: number
  numero: number
}

export interface FaixaNfceProps {
  terminalId: string
  /** Muda quando uma venda fecha ou a janela de emissão fecha: a faixa lê a lista de novo. */
  versao: number
  /** Documento que está na nota da venda atual, já formatado (CPF do F1 ou o digitado aqui). */
  documento: string | null
  /** Grava o CPF/CNPJ (null tira) na venda atual; a D04 abre a venda se ainda não existe. */
  aoDefinirCpf: (documento: string | null) => Promise<void>
  /** "Retomar": a D04 abre a N02 para esta nota. */
  aoRetomar: (n: RetomadaNfce) => void
  className?: string
}

export function FaixaNfce({ terminalId, versao, documento, aoDefinirCpf, aoRetomar, className }: FaixaNfceProps) {
  const [vendas, setVendas] = useState<VendaAguardando[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [lista, setLista] = useState(false)
  const [cpf, setCpf] = useState(false)
  const leitura = useRef(0)

  const ler = useCallback(() => {
    const minha = ++leitura.current
    dados
      .listarAguardando(terminalId)
      .then((v) => {
        if (minha !== leitura.current) return
        setVendas(v)
        setErro(null)
      })
      .catch((e) => {
        if (minha !== leitura.current) return
        // a lista antiga continua valendo: não some uma pendência só porque a rede falhou
        setErro(e instanceof Error && e.message ? e.message : 'Não foi possível ler as vendas aguardando a SEFAZ')
      })
  }, [terminalId])

  useEffect(() => {
    ler()
    return () => {
      leitura.current++
    }
  }, [ler, versao])

  const n = vendas?.length ?? 0

  return (
    <div className={className} data-testid="n01-faixa">
      <div className="flex flex-wrap items-center gap-2">
        <Botao tamanho="compacto" icone="pessoa" onClick={() => setCpf(true)}>
          {documento ? `${rotuloDocumento(documento)} na nota ${documento}` : 'CPF na nota'}
        </Botao>
        {erro && n === 0 && (
          <button type="button" onClick={ler} className="text-celula text-secundario underline decoration-linha-forte underline-offset-2">
            Não consegui ver as vendas aguardando a SEFAZ. Tentar de novo
          </button>
        )}
      </div>

      {n > 0 && (
        <Aviso
          tom="aviso"
          titulo={textoAguardando(n)}
          className="mt-2"
          acao={
            <Botao tamanho="compacto" onClick={() => setLista(true)}>
              Ver
            </Botao>
          }
        >
          A NFC-e ainda não foi autorizada. Retome para emitir de novo ou resolver.
        </Aviso>
      )}

      <JanelaAguardando
        aberta={lista}
        vendas={vendas}
        erro={erro}
        aoAtualizar={ler}
        aoFechar={() => setLista(false)}
        aoRetomar={(v) => {
          setLista(false)
          aoRetomar({ nfceId: v.nfceId, vendaId: v.vendaId, serie: v.serie, numero: v.numero })
        }}
      />

      <JanelaCpfNota
        aberta={cpf}
        atual={documento}
        aoFechar={() => setCpf(false)}
        aoGravar={async (doc) => {
          await aoDefinirCpf(doc)
          setCpf(false)
        }}
      />
    </div>
  )
}
