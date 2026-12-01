// H09 · Entrada e saída manual (cartão ES-03): motivos da especificação e conferências da tela.
// O banco (estoque_entrada / estoque_saida) repete tudo em transação e é quem decide.

export type TipoMovimento = 'entrada' | 'saida'
export type LocalEstoque = 'frente' | 'fundo'

export const NOME_LOCAL: Record<LocalEstoque, string> = { frente: 'Frente de loja', fundo: 'Fundo de loja' }

/** Motivos da especificação (Entrada e saída manual de estoque), com os códigos do banco. */
export const MOTIVOS: Record<TipoMovimento, readonly (readonly [string, string])[]> = {
  entrada: [
    ['compra_sem_nota', 'Compra sem nota fiscal'],
    ['devolucao_cliente', 'Devolução de cliente'],
    ['bonificacao', 'Bonificação do fornecedor'],
    ['ajuste_inventario', 'Ajuste de inventário'],
    ['transferencia_outra_loja', 'Transferência de outra loja'],
    ['outro', 'Outro'],
  ],
  saida: [
    ['perda_avaria', 'Perda ou avaria'],
    ['vencido', 'Produto vencido'],
    ['uso_interno', 'Uso interno'],
    ['brinde_amostra', 'Brinde ou amostra'],
    ['ajuste_inventario', 'Ajuste de inventário'],
    ['furto_extravio', 'Furto ou extravio'],
    ['outro', 'Outro'],
  ],
}

export const nomeMotivo = (tipo: TipoMovimento, codigo: string) => MOTIVOS[tipo].find(([c]) => c === codigo)?.[1] ?? codigo

/** Permissão de cada tipo (sem ela, o banco pede a senha do supervisor). */
export const PERMISSAO: Record<TipoMovimento, string> = { entrada: 'estoque.entrada', saida: 'estoque.saida' }

export interface FormMovimento {
  quantidade: string
  motivo: string
  observacao: string
  custo: string
}

export type ErrosMovimento = Partial<Record<keyof FormMovimento | 'produto', string>>

export function lerDinheiro(texto: string): number | null {
  let s = texto.replace(/R\$|\s/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  if (!/^\d*\.?\d+$/.test(s)) return null
  return Number(s)
}

/** Quantidade inteira maior que zero; null se não for. */
export function lerQuantidade(texto: string): number | null {
  const s = texto.trim()
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return n > 0 ? n : null
}

/** Estoque depois do movimento (entrada soma, saída tira). null sem quantidade válida. */
export function depois(tipo: TipoMovimento, antes: number, quantidade: number | null): number | null {
  if (quantidade == null) return null
  return tipo === 'entrada' ? antes + quantidade : antes - quantidade
}

export function validar(tipo: TipoMovimento, f: FormMovimento, temProduto: boolean, saldo: number, local: LocalEstoque): ErrosMovimento {
  const e: ErrosMovimento = {}
  if (!temProduto) e.produto = 'Escolha o produto'
  const q = lerQuantidade(f.quantidade)
  if (q == null) e.quantidade = 'Informe uma quantidade inteira maior que zero'
  else if (tipo === 'saida' && q > saldo) e.quantidade = `A saída não pode ser maior que o estoque de ${NOME_LOCAL[local]} (há ${saldo})`
  if (!f.motivo) e.motivo = 'Escolha o motivo'
  if (f.motivo === 'outro' && !f.observacao.trim()) e.observacao = 'Descreva o motivo em Observação'
  if (tipo === 'entrada' && f.custo.trim()) {
    const c = lerDinheiro(f.custo)
    if (c == null || c <= 0) e.custo = 'O custo precisa ser maior que zero'
  }
  return e
}

/** Código de erro do banco → campo. */
export const ERRO_PARA_CAMPO: Record<string, keyof ErrosMovimento> = {
  quantidade_invalida: 'quantidade',
  saida_maior_que_estoque: 'quantidade',
  estoque_insuficiente: 'quantidade',
  motivo_obrigatorio: 'motivo',
  observacao_obrigatoria: 'observacao',
  custo_invalido: 'custo',
  produto_inexistente: 'produto',
}
