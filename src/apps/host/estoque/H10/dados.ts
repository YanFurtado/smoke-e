// H10 · Transferências: quadros do período (RPC), lista lida das tabelas (RLS por loja) e desfazer (RPC com senha).
import { estoqueDesfazerTransferencia, hoje, paraErroRpc, transferenciasResumo } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { LIMITE_LINHAS } from '../_comum/dataDoServidor'
import type { LocalEstoque } from '../_comum/locais'
import { contar, type Contagens } from '../H06/dados'

export interface Resumo {
  transferencias: number
  unidades: number
  valor_custo: number
  itens_desfeitos: number
  unidades_desfeitas: number
  /** Dias ('AAAA-MM-DD') com transferência, para marcar no calendário. */
  dias: string[]
}

export interface ItemTransf {
  id: string
  produto_id: string
  codigo: number
  descricao: string
  codigo_barras: string | null
  quantidade: number
  custo_unitario: number
  desfeito_em: string | null
  motivo_desfazer: string | null
  desfeito_por: string | null
}

export interface Transferencia {
  id: string
  numero: number
  origem: LocalEstoque
  destino: LocalEstoque
  observacao: string | null
  criado_em: string
  usuario: string | null
  itens: ItemTransf[]
}

/** Data do servidor (hora da loja), para abrir no dia de hoje e barrar data futura. */
export async function dataDeHoje(): Promise<string> {
  return String(await hoje()).slice(0, 10)
}

export async function resumo(lojaId: string, de: string, ate: string): Promise<Resumo> {
  const r = (await transferenciasResumo({ p_loja_id: lojaId, p_de: de, p_ate: ate })) as unknown as Partial<Resumo>
  return {
    transferencias: Number(r.transferencias ?? 0),
    unidades: Number(r.unidades ?? 0),
    valor_custo: Number(r.valor_custo ?? 0),
    itens_desfeitos: Number(r.itens_desfeitos ?? 0),
    unidades_desfeitas: Number(r.unidades_desfeitas ?? 0),
    dias: (r.dias ?? []).map(String),
  }
}

/** Dia seguinte de 'AAAA-MM-DD' (para o limite exclusivo da consulta). */
export function diaSeguinte(d: string): string {
  const [a, m, dd] = d.split('-').map(Number)
  const x = new Date(Date.UTC(a, m - 1, dd + 1))
  return x.toISOString().slice(0, 10)
}

const um = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

export interface Lista {
  transferencias: Transferencia[]
  /** Total que existe no período (o servidor corta a leitura em 1.000 linhas). */
  total: number
  /** A lista veio cortada: há mais transferências no período do que as mostradas. */
  cortada: boolean
}

/** Transferências do período (dias na hora da loja, -03:00), mais nova primeiro, com os itens. */
export async function listar(lojaId: string, de: string, ate: string): Promise<Lista> {
  const { data, error, count } = await supabase
    .from('transferencias')
    .select(
      'id, numero, origem, destino, observacao, criado_em, usuario:usuarios!transferencias_usuario_id_fkey(nome), ' +
        'itens:transferencia_itens(id, quantidade, custo_unitario, desfeito_em, motivo_desfazer, produto:produtos(id, codigo, descricao, codigo_barras), desfeito:usuarios!transferencia_itens_desfeito_por_fkey(nome))',
      { count: 'exact' },
    )
    .eq('loja_id', lojaId)
    .gte('criado_em', `${de}T00:00:00-03:00`)
    .lt('criado_em', `${diaSeguinte(ate)}T00:00:00-03:00`)
    .order('criado_em', { ascending: false })
  if (error) throw paraErroRpc(error)
  type Bruto = {
    id: string
    numero: number
    origem: LocalEstoque
    destino: LocalEstoque
    observacao: string | null
    criado_em: string
    usuario: { nome: string } | { nome: string }[] | null
    itens: {
      id: string
      quantidade: number
      custo_unitario: number
      desfeito_em: string | null
      motivo_desfazer: string | null
      produto: { id: string; codigo: number; descricao: string; codigo_barras: string | null } | null
      desfeito: { nome: string } | { nome: string }[] | null
    }[]
  }
  const transferencias = ((data ?? []) as unknown as Bruto[]).map((t) => ({
    id: t.id,
    numero: Number(t.numero),
    origem: t.origem,
    destino: t.destino,
    observacao: t.observacao,
    criado_em: t.criado_em,
    usuario: um(t.usuario)?.nome ?? null,
    itens: (t.itens ?? []).map((i) => {
      const p = um(i.produto)
      return {
        id: i.id,
        produto_id: p?.id ?? '',
        codigo: Number(p?.codigo ?? 0),
        descricao: p?.descricao ?? 'Produto',
        codigo_barras: p?.codigo_barras ?? null,
        quantidade: Number(i.quantidade),
        custo_unitario: Number(i.custo_unitario),
        desfeito_em: i.desfeito_em,
        motivo_desfazer: i.motivo_desfazer,
        desfeito_por: um(i.desfeito)?.nome ?? null,
      }
    }),
  }))
  // O total exato vem do servidor; sem ele, uma resposta no limite de linhas já pode estar cortada.
  const total = Math.max(count ?? 0, transferencias.length)
  return { transferencias, total, cortada: count != null ? count > transferencias.length : transferencias.length >= LIMITE_LINHAS }
}

/** Desfaz os itens escolhidos (ou o restante, com null). Motivo e senha do administrador (token). */
export async function desfazer(transferenciaId: string, itemIds: string[] | null, motivo: string, token: string | null): Promise<number> {
  return await estoqueDesfazerTransferencia({
    p_transferencia_id: transferenciaId,
    p_item_ids: itemIds as unknown as string[],
    p_motivo: motivo.trim(),
    p_token: token ?? undefined,
  })
}

/** Números das abas Frente e Fundo (os mesmos do H06); sem eles a aba aparece sem número. */
export async function contagensDasAbas(lojaId: string): Promise<Record<LocalEstoque, Contagens | null>> {
  const [frente, fundo] = await Promise.all([contar(lojaId, 'frente').catch(() => null), contar(lojaId, 'fundo').catch(() => null)])
  return { frente, fundo }
}
