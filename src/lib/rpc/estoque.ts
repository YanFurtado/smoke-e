// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { ProdutoDetalhe, XmlCompraLido } from './tipos-retorno'

void ErroRpc
void primeira

/** Busca do caixa: nome sem acento (por início de palavra; parte do nome se ligado em Configurações), código de barras ou cadastro. exato = Enter lança direto.
 * Telas: D03,D05,N01,D18,D19,H09,H07 · situação: pronta */
export async function buscarProdutos(args: Args<'buscar_produtos'>): Promise<Retorno<'buscar_produtos'>> {
  return await chamar('buscar_produtos', args)
}

/** Frente de loja menos o reservado em vendas abertas de todos os terminais e pedidos do site.
 * Telas: D03,D04,D05,N01 · situação: pronta */
export async function disponivelFrente(args: Args<'disponivel_frente'>): Promise<Retorno<'disponivel_frente'>> {
  return await chamar('disponivel_frente', args)
}

/** Contagem dos filtros Todos, Para repor, Inativos.
 * Telas: H06,H02 · situação: pronta */
export async function estoqueContagens(args: Args<'estoque_contagens'>): Promise<Retorno<'estoque_contagens'>[number]> {
  return primeira(await chamar('estoque_contagens', args))
}

/** Desfaz itens escolhidos (ou todo o restante com p_item_ids null). Motivo e senha do administrador. Recusa se o produto já saiu do destino.
 * Telas: H10 · situação: pronta */
export async function estoqueDesfazerTransferencia(args: Args<'estoque_desfazer_transferencia'>): Promise<Retorno<'estoque_desfazer_transferencia'>> {
  return await chamar('estoque_desfazer_transferencia', args)
}

/** Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem entrar de novo. O mesmo uuid com outra quantidade, motivo ou custo é recusado (uuid_local_em_uso).
 * Telas: H09,H08 · situação: pronta */
export async function estoqueEntrada(args: Args<'estoque_entrada'>): Promise<Retorno<'estoque_entrada'>> {
  return await chamar('estoque_entrada', args)
}

/** Lista do local aberto com custo, venda, margem, estoque/mínimo e situação (normal, repor, inativo). Filtros todos, repor, inativos.
 * Telas: H06,H07 · situação: pronta */
export async function estoqueLista(args: Args<'estoque_lista'>): Promise<Retorno<'estoque_lista'>> {
  return await chamar('estoque_lista', args)
}

/** Reservado na Frente somado por produto (vendas abertas de qualquer terminal e pedidos do site), com o saldo da Frente e o disponível. Só produtos com reserva; sem lista de produtos, todos da loja.
 * Telas: H07,H06 · situação: pronta */
export async function estoqueReservado(args: Args<'estoque_reservado'>): Promise<Retorno<'estoque_reservado'>> {
  return await chamar('estoque_reservado', args)
}

/** Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem sair de novo. O mesmo uuid com outra quantidade ou motivo é recusado (uuid_local_em_uso).
 * Telas: H09,H08 · situação: pronta */
export async function estoqueSaida(args: Args<'estoque_saida'>): Promise<Retorno<'estoque_saida'>> {
  return await chamar('estoque_saida', args)
}

/** Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a transferência já feita, sem mover de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). O mesmo uuid com outros produtos ou quantidades é recusado (uuid_local_em_uso).
 * Telas: H07 · situação: pronta */
export async function estoqueTransferir(args: Args<'estoque_transferir'>): Promise<Retorno<'estoque_transferir'>> {
  return await chamar('estoque_transferir', args)
}

/** Código interno começando com 2 (EAN-13), sem conflitar com códigos de fábrica 789.
 * Telas: H08 · situação: pronta */
export async function gerarCodigoBarras(): Promise<Retorno<'gerar_codigo_barras'>> {
  return await chamar('gerar_codigo_barras', undefined)
}

/** Dá entrada (Fundo por padrão), atualiza custo com histórico, liga código do fornecedor, cria fornecedor se faltar, recusa nota repetida (número + CNPJ) e cria a conta a pagar. Aceita p_token: quem não tem estoque.importar_xml usa a senha de um supervisor (uso único). Recusa nota sem autorização (xml_nao_autorizada), que não é de saída do fornecedor (xml_tipo_nota) ou de outro destinatário (xml_destinatario).
 * Telas: H12 · situação: pronta */
export async function importarXmlCompra(args: Args<'importar_xml_compra'>): Promise<Retorno<'importar_xml_compra'>> {
  return await chamar('importar_xml_compra', args)
}

/** Lê fornecedor, número, data, valor e itens da NF-e e liga cada item pelo código de barras ou pelo código do fornecedor (ligacao: gtin, fornecedor ou nulo) com o custo atual do produto ligado, NCM, CEST e origem de cada item, o destinatário e as conferências (destinatário igual à loja, tpNF 1, protocolo cStat 100/150) em `avisos`. Recusa XML com DOCTYPE/ENTITY, acima de 3 MB, com mais de 25 níveis ou mais de 990 itens.
 * Telas: H12 · situação: pronta */
export async function lerXmlCompra(args: Args<'ler_xml_compra'>): Promise<XmlCompraLido> {
  return (await chamar('ler_xml_compra', args)) as unknown as XmlCompraLido
}

/** Cadastro do produto, margem, lucro, markup, saldos da loja, histórico de custo e 3 últimas movimentações.
 * Telas: H08,D03 · situação: pronta */
export async function produtoDetalhe(args: Args<'produto_detalhe'>): Promise<ProdutoDetalhe> {
  return (await chamar('produto_detalhe', args)) as unknown as ProdutoDetalhe
}

/** Tudo o que movimentou o produto na loja: vendas, cancelamentos, trocas, devoluções, transferências (e desfeitas), entradas, saídas, XML e estoque inicial. Ordenado pela ordem de gravação (seq, a corrente do saldo), do mais novo para o mais antigo. Paginado (p_limite, padrão 500; p_antes_seq = seq da última linha da página anterior); `total` em cada linha diz quantos movimentos casam o filtro.
 * Telas: H11,H08 · situação: pronta */
export async function rastrearProduto(args: Args<'rastrear_produto'>): Promise<Retorno<'rastrear_produto'>> {
  return await chamar('rastrear_produto', args)
}

/** Categoria com NCM sugerido e padrões fiscais (P5).
 * Telas: H08 · situação: pronta */
export async function salvarCategoria(args: Args<'salvar_categoria'>): Promise<Retorno<'salvar_categoria'>> {
  return await chamar('salvar_categoria', args)
}

/** Marca (nome sem repetir).
 * Telas: H08 · situação: pronta */
export async function salvarMarca(args: Args<'salvar_marca'>): Promise<Retorno<'salvar_marca'>> {
  return await chamar('salvar_marca', args)
}

/** Novo ou edição. Valida descrição única, custo>0, preço>0 e >= custo, atacado <= venda, GTIN com DV e único, NCM 8 dígitos, CEST em 2402/2403. Grava histórico de preço/custo. Estoque inicial só no novo (estoque_inicial, local_inicial). Produto novo com importacao_xml = true (vindo do XML de compra) nasce com visivel_site = false, a menos que visivel_site venha na chamada. Tamanho e tipo de papel (sedas, até 60 caracteres cada) aparecem no filtro do site.
 * Telas: H08,H12 · situação: pronta */
export async function salvarProduto(args: Args<'salvar_produto'>): Promise<Retorno<'salvar_produto'>> {
  return await chamar('salvar_produto', args)
}

/** Quadros (transferências, unidades, valor a custo, itens desfeitos) e dias com transferência para marcar no calendário.
 * Telas: H10 · situação: pronta */
export async function transferenciasResumo(args: Args<'transferencias_resumo'>): Promise<Retorno<'transferencias_resumo'>> {
  return await chamar('transferencias_resumo', args)
}
