// Detalhe do chamado (painel da direita no computador; janela no tablet e no celular). Quem abriu e quem recebe
// respondem e movem para Em andamento ou Concluído. Concluído é só leitura.
import { useState } from 'react'
import { Aviso, Botao, Campo, Situacao, type TomSituacao } from '@/ui'
import { dataCompleta, horaCurta, NOME_SITUACAO, type Chamado, type SituacaoChamado } from './regras'

const TOM: Record<SituacaoChamado, TomSituacao> = { aberto: 'info', em_andamento: 'aviso', concluido: 'positivo' }

export function Detalhe({ chamado: c, aoAtualizar }: { chamado: Chamado; aoAtualizar: (situacao: SituacaoChamado, resposta: string | null) => Promise<string | void> }) {
  const [resposta, setResposta] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState<SituacaoChamado | null>(null)

  async function mover(situacao: SituacaoChamado) {
    if (gravando) return
    setGravando(situacao)
    setErro(null)
    try {
      const e = await aoAtualizar(situacao, resposta.trim() || null)
      if (e) setErro(e)
      else setResposta('')
    } finally {
      setGravando(null)
    }
  }

  const linha = (rotulo: string, valor: string) => (
    <div className="flex items-baseline justify-between gap-4 text-celula">
      <span className="text-secundario">{rotulo}</span>
      <span className="min-w-0 text-right text-corpo">{valor}</span>
    </div>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-3 text-meta text-apagado">
        <span>{c.categoria}</span>
        <Situacao tom={TOM[c.situacao]}>{NOME_SITUACAO[c.situacao]}</Situacao>
      </div>
      <h3 className="text-janela font-medium">{c.titulo}</h3>
      <div className="flex flex-col gap-1.5">
        {linha('Aberto por', c.aberto_por)}
        {linha('Para', c.para)}
        {linha('Quando', dataCompleta(c.criado_em))}
      </div>
      {c.descricao && <p className="whitespace-pre-line border-t border-linha pt-4 text-corpo">{c.descricao}</p>}

      <div className="flex flex-col gap-2 border-t border-linha pt-4">
        <span className="text-celula text-secundario">Histórico</span>
        <ul className="flex flex-col gap-1.5 text-celula">
          <li className="flex gap-3">
            <span className="w-11 shrink-0 font-mono text-meta text-apagado">{horaCurta(c.criado_em)}</span>
            <span>{c.aberto_por} abriu o chamado</span>
          </li>
          {c.resposta && (
            <li className="flex gap-3">
              <span className="w-11 shrink-0 font-mono text-meta text-apagado">resp.</span>
              <span className="min-w-0 whitespace-pre-line">{c.resposta}</span>
            </li>
          )}
          {c.concluido_em && (
            <li className="flex gap-3">
              <span className="w-11 shrink-0 font-mono text-meta text-apagado">{horaCurta(c.concluido_em)}</span>
              <span>Concluído em {dataCompleta(c.concluido_em)}</span>
            </li>
          )}
        </ul>
      </div>

      {c.situacao !== 'concluido' && (
        <div className="mt-auto flex flex-col gap-3 pt-2">
          {erro && <Aviso tom="erro" titulo={erro} />}
          <Campo
            aria-label="Responder"
            placeholder="Responder"
            value={resposta}
            onChange={(e) => {
              setResposta(e.target.value)
              setErro(null)
            }}
            maxLength={500}
            autoComplete="off"
          />
          <div className="grid grid-cols-2 gap-2">
            <Botao disabled={!!gravando || (c.situacao === 'em_andamento' && !resposta.trim())} onClick={() => void mover('em_andamento')}>
              {gravando === 'em_andamento' ? 'Salvando' : 'Em andamento'}
            </Botao>
            <Botao variante="principal" disabled={!!gravando} onClick={() => void mover('concluido')}>
              {gravando === 'concluido' ? 'Salvando' : 'Concluir'}
            </Botao>
          </div>
        </div>
      )}
    </div>
  )
}
