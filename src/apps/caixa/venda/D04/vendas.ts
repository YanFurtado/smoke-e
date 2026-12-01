// Vendas abertas do terminal: vivem no servidor (vendas com situação "aberta"), a tela só escolhe qual
// mostrar. Relê a cada mudança no canal da loja (outro terminal, outra janela deste terminal ou a própria
// tela). A venda escolhida fica lembrada nesta aba do navegador (sessionStorage) só por conveniência.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ModoCaixa } from '@/apps/caixa/_moldura'
import * as banco from './banco'
import type { VendaAberta, VendaDetalhe } from './banco'

export interface OpcoesVendas {
  lojaId: string | null
  terminal: { id: string; nome: string } | null
  usuario: string
  modo: ModoCaixa
}

export interface UsoVendas {
  /** null enquanto a primeira leitura não volta. */
  vendas: VendaAberta[] | null
  atual: VendaAberta | null
  /** Cupom da venda atual (null sem venda ou enquanto lê). */
  detalhe: VendaDetalhe | null
  erro: string | null
  /** Muda quando a reserva da loja muda (outro terminal lançou ou cancelou). */
  versaoReservas: number
  selecionar: (id: string) => void
  /** Relê a barra e o cupom. Devolve a lista lida. */
  recarregar: (preferida?: string | null) => Promise<VendaAberta[]>
  /** Id da venda atual; sem venda, abre uma no servidor (abrir_venda devolve a vazia se já houver). */
  garantirVenda: () => Promise<string>
}

const chave = (terminalId: string, modo: ModoCaixa) => `smoke.caixa.venda-atual.${terminalId}.${modo}`

function lembrada(terminalId: string | undefined, modo: ModoCaixa): string | null {
  if (!terminalId) return null
  try {
    return sessionStorage.getItem(chave(terminalId, modo))
  } catch {
    return null
  }
}

function lembrar(terminalId: string, modo: ModoCaixa, id: string | null) {
  try {
    if (id) sessionStorage.setItem(chave(terminalId, modo), id)
    else sessionStorage.removeItem(chave(terminalId, modo))
  } catch {
    // sem armazenamento (aba privada): só não lembra
  }
}

/** A preferida, se ainda está aberta; senão a última com itens; senão a primeira. */
export function escolherAtual(vendas: VendaAberta[], preferida: string | null): VendaAberta | null {
  if (preferida) {
    const v = vendas.find((x) => x.id === preferida)
    if (v) return v
  }
  const comItens = vendas.filter((v) => v.qtd_itens > 0)
  return comItens[comItens.length - 1] ?? vendas[0] ?? null
}

export function useVendasDoTerminal({ lojaId, terminal, usuario, modo }: OpcoesVendas): UsoVendas {
  const terminalId = terminal?.id
  const [vendas, setVendas] = useState<VendaAberta[] | null>(null)
  const [atualId, setAtualId] = useState<string | null>(() => lembrada(terminalId, modo))
  const [detalhe, setDetalhe] = useState<VendaDetalhe | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versaoReservas, setVersaoReservas] = useState(0)
  const atualRef = useRef(atualId)
  atualRef.current = atualId
  const pedido = useRef(0)

  const recarregar = useCallback(
    async (preferida?: string | null): Promise<VendaAberta[]> => {
      if (!terminalId) return []
      const meu = ++pedido.current
      try {
        const lista = await banco.lerVendasAbertas(terminalId, modo)
        if (meu !== pedido.current) return lista
        const atual = escolherAtual(lista, preferida === undefined ? atualRef.current : preferida)
        const det = atual ? await banco.lerVenda(atual.id) : null
        if (meu !== pedido.current) return lista
        setVendas(lista)
        setAtualId(atual?.id ?? null)
        atualRef.current = atual?.id ?? null
        lembrar(terminalId, modo, atual?.id ?? null)
        setDetalhe(det)
        setErro(null)
        return lista
      } catch (e) {
        if (meu === pedido.current) setErro(e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
        throw e
      }
    },
    [terminalId, modo],
  )

  useEffect(() => {
    void recarregar().catch(() => {})
  }, [recarregar])

  // Tempo real: qualquer venda deste terminal mudou (aqui, noutra janela, no outro terminal não) → relê.
  useEffect(() => {
    if (!lojaId || !terminal) return
    return banco.assinarLoja(lojaId, terminal, usuario, (m) => {
      if (m.tabela === 'reservas') {
        setVersaoReservas((v) => v + 1)
        return
      }
      if (m.terminalId == null || m.terminalId === terminal.id) void recarregar().catch(() => {})
    })
    // o canal só depende da loja e do terminal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojaId, terminal?.id, recarregar])

  const selecionar = useCallback(
    (id: string) => {
      atualRef.current = id
      setAtualId(id)
      void recarregar(id).catch(() => {})
    },
    [recarregar],
  )

  const garantirVenda = useCallback(async () => {
    if (atualRef.current && vendas?.some((v) => v.id === atualRef.current)) return atualRef.current
    if (!terminalId) throw new Error('Este aparelho não tem terminal')
    const id = await banco.abrir(terminalId, modo)
    atualRef.current = id
    setAtualId(id)
    return id
  }, [terminalId, modo, vendas])

  const atual = vendas?.find((v) => v.id === atualId) ?? null
  return { vendas, atual, detalhe: atual && detalhe?.id === atual.id ? detalhe : null, erro, versaoReservas, selecionar, recarregar, garantirVenda }
}
