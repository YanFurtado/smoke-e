// N05 · estado da fila de contingência: lê as notas, transmite uma a uma ("Transmitir agora") e guarda o que cada linha respondeu.
// Trava síncrona: dois cliques ou Enter duplo não disparam duas transmissões. A primeira nota sem resposta da SEFAZ para a rodada
// (não adianta bater de novo em quem está fora do ar): as que não foram tentadas seguem "Aguardando".
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSessao } from '@/lib/sessao'
import * as dados from './dados'
import type { SituacaoDaLinha } from './regras'

export interface Resumo {
  tom: 'info' | 'aviso' | 'erro'
  titulo: string
  texto?: string
}

export interface Fila {
  notas: dados.NotaDaFila[] | null
  situacoes: Record<string, SituacaoDaLinha>
  erro: string | null
  transmitindo: boolean
  resumo: Resumo | null
  recarregar: () => Promise<void>
  transmitirAgora: () => Promise<void>
}

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios)

export function useFila(): Fila {
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const [notas, setNotas] = useState<dados.NotaDaFila[] | null>(null)
  const [situacoes, setSituacoes] = useState<Record<string, SituacaoDaLinha>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [transmitindo, setTransmitindo] = useState(false)
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const emVoo = useRef(false)
  const viva = useRef(true)
  const ultimas = useRef<dados.NotaDaFila[]>([])

  useEffect(() => {
    viva.current = true
    return () => {
      viva.current = false
    }
  }, [])

  const recarregar = useCallback(async () => {
    if (!lojaId) return
    try {
      const n = await dados.listarFila(lojaId)
      if (!viva.current) return
      ultimas.current = n
      setNotas(n)
      setErro(null)
    } catch (e) {
      if (viva.current) setErro(dados.mensagemDeErro(e))
    }
  }, [lojaId])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  const marcar = (id: string, s: SituacaoDaLinha) => viva.current && setSituacoes((atual) => ({ ...atual, [id]: s }))

  const transmitirAgora = useCallback(async () => {
    if (emVoo.current) return
    const fila = ultimas.current
    if (!fila.length) return
    emVoo.current = true
    setTransmitindo(true)
    setResumo(null)
    const ditas = new Set<string>()
    let autorizadas = 0
    let encerradas = 0
    let parouSemResposta = false
    let problema: Resumo | null = null
    try {
      for (const nota of fila) {
        if (parouSemResposta) break
        marcar(nota.id, { tipo: 'transmitindo' })
        const r = await dados.transmitirAgora(nota.id)
        if (r.tipo === 'autorizada') {
          autorizadas += 1
          ditas.add(nota.id)
          marcar(nota.id, { tipo: 'autorizada' })
        } else if (r.tipo === 'encerrada') {
          encerradas += 1
          marcar(nota.id, { tipo: 'autorizada' })
          problema ??= { tom: 'aviso', titulo: `A nota ${nota.numero.toLocaleString('pt-BR')} está ${r.resposta.situacao} na SEFAZ`, texto: [r.resposta.cstat, r.resposta.motivo].filter(Boolean).join(' · ') }
        } else if (r.tipo === 'recusada') {
          marcar(nota.id, { tipo: 'recusada', cstat: r.resposta.cstat, motivo: r.resposta.motivo })
          problema ??= {
            tom: 'erro',
            titulo: `A SEFAZ recusou a nota ${nota.numero.toLocaleString('pt-BR')}`,
            texto: `${[r.resposta.cstat, r.resposta.motivo].filter(Boolean).join(' · ')}. A nota continua em contingência: fale com o contador (a confirmar o que fazer com ela)`,
          }
        } else if (r.tipo === 'sem_resposta') {
          parouSemResposta = true
          marcar(nota.id, { tipo: 'sem_resposta', motivo: r.motivo })
        } else {
          marcar(nota.id, { tipo: 'erro', motivo: r.motivo })
          problema ??= { tom: 'erro', titulo: `A nota ${nota.numero.toLocaleString('pt-BR')} não foi transmitida`, texto: r.motivo }
        }
      }
      if (parouSemResposta) {
        setResumo({ tom: 'aviso', titulo: 'A SEFAZ ainda não respondeu', texto: 'As notas continuam na fila, dentro do prazo. Tente de novo em alguns minutos.' })
      } else if (problema) {
        setResumo(problema)
      } else if (autorizadas + encerradas > 0) {
        setResumo({ tom: 'info', titulo: `${autorizadas} ${plural(autorizadas, 'nota autorizada', 'notas autorizadas')} pela SEFAZ` })
      }
    } finally {
      emVoo.current = false
      if (viva.current) setTransmitindo(false)
      await recarregar()
      // quem diz "autorizada" é o banco: a nota que a função disse autorizada e continua na fila não foi registrada
      const sobrou = ultimas.current.filter((n) => ditas.has(n.id))
      if (viva.current && sobrou.length) {
        for (const n of sobrou) marcar(n.id, { tipo: 'erro', motivo: 'A SEFAZ respondeu, mas o sistema ainda não registrou a autorização' })
        if (!problema) setResumo({ tom: 'erro', titulo: 'O sistema ainda não registrou a autorização', texto: 'Transmita de novo em instantes: a SEFAZ é consultada antes e a nota não é enviada duas vezes.' })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarregar])

  return { notas, situacoes, erro, transmitindo, resumo, recarregar, transmitirAgora }
}
