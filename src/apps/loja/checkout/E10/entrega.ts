/*
  Entrega ou retirada (E10): formato de p_pedido.entrega do loja_criar_pedido (0900_loja.sql), bairros e
  taxas de loja_lojas() (0910_loja_publico.sql), horários de retirada (slots() do protótipo) e validação.
*/
import { useEffect, useState } from 'react'
import { lojaLojas } from '@/lib/rpc'
import type { HorarioLoja } from '@/apps/loja/_moldura/contexto'

export interface Bairro {
  nome: string
  taxa: number
}

/** p_pedido.entrega, mais a taxa (só para o resumo; o servidor recalcula pelo bairro). */
export interface EntregaRascunho {
  tipo: 'retirada' | 'entrega'
  /** Retirada: "O quanto antes (até 20 min)", "Hoje, 18h"… */
  horario?: string
  bairro?: string
  rua?: string
  numero?: string
  complemento?: string
  referencia?: string
  taxa: number
}

export type ErrosEntrega = Partial<Record<'horario' | 'bairro' | 'rua' | 'numero', string>>

export const MENSAGENS_ENTREGA = {
  horario: 'Escolha quando você vem buscar.',
  bairro: 'Escolha o bairro.',
  rua: 'Digite a rua.',
  numero: 'Digite o número.',
} as const

export function validarEntrega(e: EntregaRascunho, bairros: Bairro[]): ErrosEntrega {
  const erros: ErrosEntrega = {}
  if (e.tipo === 'retirada') {
    if (!e.horario) erros.horario = MENSAGENS_ENTREGA.horario
    return erros
  }
  if (!e.bairro || !bairros.some((b) => b.nome === e.bairro)) erros.bairro = MENSAGENS_ENTREGA.bairro
  if (!e.rua?.trim()) erros.rua = MENSAGENS_ENTREGA.rua
  if (!e.numero?.trim()) erros.numero = MENSAGENS_ENTREGA.numero
  return erros
}

const hh = (h: number) => `${String(h % 24).padStart(2, '0')}h`

/**
 * Horários de retirada, como no protótipo: "O quanto antes (até 20 min)" se a loja está aberta e falta mais
 * de meia hora para fechar; depois as horas cheias de hoje (até 5 opções); se sobrarem menos de 3, amanhã.
 */
export function horariosRetirada(horario: HorarioLoja, agora: Date = new Date()): string[] {
  const [abre, fecha] = agora.getDay() === 0 ? horario.domingo : horario.semana
  const h = agora.getHours() + agora.getMinutes() / 60
  const saida: string[] = []
  if (h >= abre && h < fecha - 0.5) saida.push('O quanto antes (até 20 min)')
  for (let s = Math.max(Math.ceil(h + 1), Math.ceil(abre)); s < fecha && saida.length < 5; s++) saida.push(`Hoje, ${hh(s)}`)
  if (saida.length < 3) {
    const amanha = new Date(agora)
    amanha.setDate(agora.getDate() + 1)
    const [abreAmanha] = amanha.getDay() === 0 ? horario.domingo : horario.semana
    for (const s of [abreAmanha, abreAmanha + 2, abreAmanha + 6]) saida.push(`Amanhã, ${hh(s)}`)
  }
  return saida.slice(0, 5)
}

/** Bairros atendidos e taxa da loja, de loja_lojas(). Sem resposta: lista vazia e estado 'erro'. */
export function useBairros(codigoLoja: string) {
  const [bairros, setBairros] = useState<Bairro[]>([])
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando')
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    let vivo = true
    setEstado('carregando')
    lojaLojas()
      .then((lojas) => {
        if (!vivo) return
        const linha = (lojas ?? []).find((l) => l.codigo?.toUpperCase() === codigoLoja.toUpperCase())
        const lista = Array.isArray(linha?.bairros) ? (linha!.bairros as unknown[]) : []
        setBairros(
          lista
            .map((b) => b as { nome?: unknown; taxa?: unknown })
            .filter((b) => typeof b.nome === 'string' && Number.isFinite(Number(b.taxa)))
            .map((b) => ({ nome: b.nome as string, taxa: Number(b.taxa) })),
        )
        setEstado('pronto')
      })
      .catch(() => {
        if (!vivo) return
        setBairros([])
        setEstado('erro')
      })
    return () => {
      vivo = false
    }
  }, [codigoLoja, tentativa])
  return { bairros, estado, tentarDeNovo: () => setTentativa((t) => t + 1) }
}
