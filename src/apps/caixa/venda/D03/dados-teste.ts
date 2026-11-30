// Produtos de teste da D03 (os do FigCraft) e uma busca falsa com as regras do buscar_produtos, para os
// testes e as capturas não dependerem do banco. A regra de verdade é a do banco (0200_produtos_estoque.sql).
import type { ProdutoBusca } from './busca'

function produto(p: Partial<ProdutoBusca> & { ativo?: boolean } & Pick<ProdutoBusca, 'codigo' | 'descricao' | 'codigo_barras' | 'preco_venda' | 'frente'>): ProdutoBusca & { ativo: boolean } {
  return {
    id: `prod-${p.codigo}`,
    codigo_formatado: String(p.codigo).padStart(6, '0'),
    unidade: 'UN',
    preco_atacado: 0,
    qtd_min_atacado: 0,
    desconto_max_pct: 5,
    foto_path: null as unknown as string,
    categoria: 'Acessórios',
    marca: 'Zomo',
    fundo: 0,
    reservado: 0,
    disponivel: p.frente - (p.reservado ?? 0),
    minimo_frente: 6,
    exato: false,
    ativo: true,
    ...p,
  }
}

export const PRODUTOS_TESTE = [
  produto({ codigo: 6290, descricao: 'Caixa c/50 Seda Zomo KS Brown', codigo_barras: '7898920551299', preco_venda: 120, frente: 2, fundo: 6, unidade: 'CX' }),
  produto({ codigo: 4401, descricao: 'Carvão de coco Zomo 1 kg', codigo_barras: '7891991010474', preco_venda: 32, frente: 11, fundo: 40, unidade: 'PCT' }),
  produto({ codigo: 5514, descricao: 'Essência Zomo Love 66 50 g', codigo_barras: '7898941230142', preco_venda: 18, frente: 12, fundo: 20, categoria: 'Essências' }),
  produto({ codigo: 5510, descricao: 'Essência Zomo Strong Mint 50 g', codigo_barras: '7898941230104', preco_venda: 18, frente: 0, fundo: 14, categoria: 'Essências' }),
  produto({ codigo: 6264, descricao: 'Seda Zomo King Size Brown', codigo_barras: '7898920550018', preco_venda: 5, frente: 44, reservado: 2, fundo: 120 }),
  produto({ codigo: 6265, descricao: 'Seda Zomo King Size Rosa', codigo_barras: '7898920550025', preco_venda: 5, frente: 18, fundo: 60 }),
  produto({ codigo: 7702, descricao: 'Piteira de vidro Squadafum 6 mm', codigo_barras: '7898999000702', preco_venda: 25, frente: 4, fundo: 8, marca: 'Squadafum' }),
  produto({ codigo: 9001, descricao: 'Essência Zomo Antiga 50 g', codigo_barras: '7898941239999', preco_venda: 15, frente: 3, ativo: false }),
]

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Mesmas regras do buscar_produtos: só ativos, nome sem acento por início de palavra, código de barras (início) ou cadastro sem zeros; exato primeiro, depois alfabética. */
export function buscaFalsa(texto: string): ProdutoBusca[] {
  const t = texto.trim()
  const palavras = normalizar(t).split(/\s+/).filter(Boolean)
  const digitos = /^\d+$/.test(t)
  return PRODUTOS_TESTE.filter((p) => p.ativo)
    .map((p) => ({ ...p, exato: digitos && (p.codigo_barras === t || (t.length <= 9 && p.codigo === Number(t))) }))
    .filter((p) => {
      if (!t) return true
      if (digitos && (p.codigo_barras.startsWith(t) || (t.length <= 9 && p.codigo === Number(t)))) return true
      const nome = normalizar(p.descricao)
      return palavras.length > 0 && palavras.every((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(nome))
    })
    .sort((a, b) => Number(b.exato) - Number(a.exato) || normalizar(a.descricao).localeCompare(normalizar(b.descricao)))
    .map(({ ativo: _ativo, ...p }) => p)
}
