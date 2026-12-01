// Linha do tempo de exemplo do H11 (a da prévia do FigCraft, com saldos que fecham: Frente 15 e Fundo 44) para
// testes, vitrine e capturas. Não entra no app.
import type { ProdutoRastreio } from './dados'
import type { Movimento } from './regras'

export const HOJE_EXEMPLO = '2026-11-24'

export const PRODUTO_RASTREIO_EXEMPLO: ProdutoRastreio = {
  id: 'prod-7702',
  codigo_formatado: '007702',
  descricao: 'Piteira de vidro Squadafum 6 mm',
  codigo_barras: '7899500100227',
  categoria: 'Piteiras',
  marca: 'Squadafum',
  foto_path: null,
  criado_em: '2026-11-03T09:20:00-03:00',
  frente: 15,
  fundo: 44,
  minimo_frente: 6,
  minimo_fundo: 12,
}

let n = 0
const mov = (
  criado: string,
  tipo: string,
  local: 'frente' | 'fundo',
  quantidade: number,
  antes: number,
  documento: string | null,
  usuario: string,
  extra: Partial<Movimento> = {},
): Movimento => ({
  id: `m-${++n}`,
  criado_em: `2026-11-${criado}:00-03:00`,
  tipo,
  local,
  quantidade,
  saldo_antes: antes,
  saldo_depois: antes + quantidade,
  motivo: null,
  observacao: null,
  documento,
  origem_tabela: null,
  origem_id: null,
  usuario,
  ...extra,
})
const transf = (criado: string, tipo: 'transferencia' | 'transferencia_desfeita', de: 'frente' | 'fundo', qtd: number, antesDe: number, antesPara: number, numero: number, usuario: string, motivo?: string): Movimento[] => {
  const para = de === 'frente' ? 'fundo' : 'frente'
  const extra = { origem_tabela: 'transferencias', origem_id: `t-${numero}`, motivo: motivo ?? null }
  const doc = tipo === 'transferencia' ? `Transferência ${numero}` : `Transferência ${numero} desfeita`
  return [mov(criado, tipo, de, -qtd, antesDe, doc, usuario, extra), mov(criado, tipo, para, qtd, antesPara, doc, usuario, extra)]
}

/** Do mais velho ao mais novo; MOVIMENTOS_EXEMPLO já vem do mais novo ao mais velho, como a RPC devolve. */
const antigos: Movimento[] = [
  mov('03T09:20', 'estoque_inicial', 'fundo', 40, 0, 'Cadastro 007702', 'Lucas'),
  ...transf('03T09:41', 'transferencia', 'fundo', 12, 40, 0, 171, 'Lucas'),
  mov('05T15:12', 'venda', 'frente', -2, 12, 'DAV 004402', 'Arthur'),
  mov('07T11:03', 'venda', 'frente', -1, 10, 'NFC-e 000.318', 'Ana'),
  mov('07T11:20', 'devolucao', 'frente', 1, 9, 'DEV-000042', 'Carla'),
  mov('10T14:08', 'nota_compra', 'fundo', 24, 28, 'NF-e 001.198', 'Lucas'),
  mov('12T16:44', 'saida', 'frente', -1, 10, 'SM-000019', 'Carla', { motivo: 'perda_avaria' }),
  ...transf('14T10:30', 'transferencia', 'fundo', 10, 52, 9, 178, 'Carla'),
  mov('15T18:02', 'venda', 'frente', -2, 19, 'DAV 004611', 'Arthur'),
  mov('15T18:20', 'venda_cancelada', 'frente', 2, 17, 'DAV 004611', 'Carla'),
  mov('18T13:15', 'troca', 'frente', -1, 19, 'TRC-000027', 'Ana'),
  ...transf('20T09:50', 'transferencia', 'fundo', 8, 42, 18, 181, 'Carla'),
  ...transf('21T10:12', 'transferencia_desfeita', 'frente', 8, 26, 34, 181, 'Lucas', 'Quantidade errada'),
  mov('22T11:05', 'entrada', 'fundo', 2, 42, 'EM-000052', 'Lucas', { motivo: 'bonificacao' }),
  mov('23T17:31', 'venda', 'frente', -2, 18, 'DAV 004833', 'Arthur'),
  mov('24T10:12', 'venda', 'frente', -1, 16, 'DAV 004871', 'Arthur'),
]

export const MOVIMENTOS_EXEMPLO: Movimento[] = [...antigos].reverse()
