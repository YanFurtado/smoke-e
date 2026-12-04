// Cupom DAV impresso depois de finalizar. A pré-visualização (D10) mostra e imprime o MESMO documento
// (`documentoDoCupom`), montado uma vez com o modelo do pdv-dispositivos. Datas e números vêm do servidor (venda_detalhe).
import { configAtual, imprimir, montarCupomDav, type DadosCupomDav, type Documento } from '@/lib/dispositivos'
import * as banco from './banco'
import type { VendaDetalhe } from './banco'

const cadastro = (codigo: number) => String(codigo).padStart(6, '0')

export function dadosDoCupom(v: VendaDetalhe): DadosCupomDav {
  const ativos = v.itens.filter((i) => !i.cancelado)
  const linhas = [`Loja ${v.loja.codigo} · ${v.loja.cidade}-${v.loja.uf}`]
  if (v.loja.endereco) linhas.push([v.loja.endereco, v.loja.numero, v.loja.bairro].filter(Boolean).join(', '))
  linhas.push(v.loja.cnpj && !v.loja.provisorio ? `CNPJ ${v.loja.cnpj}` : 'CNPJ a informar')
  return {
    loja: { fantasia: v.loja.nome_fantasia || v.loja.nome, linhas },
    numero: v.numero ?? '',
    finalizadaEm: v.finalizada_em ?? v.aberta_em,
    operador: v.caixa_de ?? v.operador ?? '',
    terminal: v.terminal?.numero ?? '',
    cliente: v.cliente ? { nome: v.cliente.nome, documento: v.cliente.documento } : null,
    itens: ativos.map((i, n) => ({
      numero: n + 1,
      codigo: cadastro(i.codigo),
      descricao: i.descricao,
      quantidade: i.quantidade,
      unitario: i.preco_unitario,
      total: i.total,
    })),
    cancelados: v.itens
      .filter((i) => i.cancelado)
      .map((i) => ({ codigo: cadastro(i.codigo), descricao: i.descricao, quantidade: i.quantidade, unitario: i.preco_unitario, total: i.total })),
    subtotal: v.subtotal,
    desconto: Number(v.desconto_valor ?? 0) + Number(v.desconto_itens ?? 0),
    acrescimo: v.acrescimo_valor,
    total: v.total,
    pagamentos: (v.pagamentos ?? []).filter((p) => p.ativo !== false).map((p) => ({ nome: p.forma, valor: p.valor })),
    troco: v.troco,
    observacao: v.observacao,
  }
}

/** O cupom DAV da venda como vai para a impressora (colunas da impressora deste aparelho). A prévia da D10 desenha este mesmo documento. */
export function documentoDoCupom(v: VendaDetalhe): Documento {
  return montarCupomDav(dadosDoCupom(v), { colunas: configAtual().colunas })
}

/** Lê a venda finalizada e imprime o cupom DAV. Erro da impressora vem como exceção com mensagem para a tela. */
export async function imprimirCupom(vendaId: string): Promise<void> {
  const v = await banco.lerVenda(vendaId)
  await imprimir(documentoDoCupom(v))
}
