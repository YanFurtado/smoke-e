// Transferências de exemplo do H10 para testes, vitrine e capturas. Não entram no app.
import type { Resumo, Transferencia } from './dados'

export const HOJE_EXEMPLO = '2026-11-30'

export const TRANSFERENCIAS_EXEMPLO: Transferencia[] = [
  {
    id: 't-184',
    numero: 184,
    origem: 'fundo',
    destino: 'frente',
    observacao: 'Reposição da gôndola de sedas',
    criado_em: '2026-11-30T09:40:00-03:00',
    usuario: 'Lucas',
    itens: [
      { id: 'i-1', produto_id: 'prod-6265', codigo: 6265, descricao: 'Seda Zomo King Size Rosa', codigo_barras: '7898920550025', quantidade: 12, custo_unitario: 2.6, desfeito_em: null, motivo_desfazer: null, desfeito_por: null },
      { id: 'i-2', produto_id: 'prod-3302', codigo: 3302, descricao: 'OCB King Size Slim Ultimate', codigo_barras: '7896066300221', quantidade: 12, custo_unitario: 5.6, desfeito_em: null, motivo_desfazer: null, desfeito_por: null },
      { id: 'i-3', produto_id: 'prod-5510', codigo: 5510, descricao: 'Essência Zomo Strong Mint 50 g', codigo_barras: '7898941230104', quantidade: 6, custo_unitario: 9.8, desfeito_em: '2026-11-30T10:05:00-03:00', motivo_desfazer: 'Lançado a mais', desfeito_por: 'Lucas' },
    ],
  },
  {
    id: 't-183',
    numero: 183,
    origem: 'frente',
    destino: 'fundo',
    observacao: null,
    criado_em: '2026-11-30T08:15:00-03:00',
    usuario: 'Carla',
    itens: [
      { id: 'i-4', produto_id: 'prod-6290', codigo: 6290, descricao: 'Caixa c/50 Seda Zomo KS Brown', codigo_barras: '7898920551299', quantidade: 2, custo_unitario: 98, desfeito_em: null, motivo_desfazer: null, desfeito_por: null },
    ],
  },
]

export const RESUMO_EXEMPLO: Resumo = {
  transferencias: 2,
  unidades: 26,
  valor_custo: 294.4,
  itens_desfeitos: 1,
  unidades_desfeitas: 6,
  dias: ['2026-11-30', '2026-11-27', '2026-11-22', '2026-11-18'],
}

/** As mesmas transferências como o PostgREST devolve (embutidos usuario, itens, produto, desfeito), para os e2e. */
export const TRANSFERENCIAS_BRUTAS = TRANSFERENCIAS_EXEMPLO.map((t) => ({
  id: t.id,
  numero: t.numero,
  origem: t.origem,
  destino: t.destino,
  observacao: t.observacao,
  criado_em: t.criado_em,
  usuario: t.usuario ? { nome: t.usuario } : null,
  itens: t.itens.map((i) => ({
    id: i.id,
    quantidade: i.quantidade,
    custo_unitario: i.custo_unitario,
    desfeito_em: i.desfeito_em,
    motivo_desfazer: i.motivo_desfazer,
    produto: { id: i.produto_id, codigo: i.codigo, descricao: i.descricao, codigo_barras: i.codigo_barras },
    desfeito: i.desfeito_por ? { nome: i.desfeito_por } : null,
  })),
}))
