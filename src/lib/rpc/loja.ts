// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { ColaboradorComissoes, ColaboradorInicio, DonosFinanceiro, DonosVisaoGeral, PedidoCriado, PedidoSite } from './tipos-retorno'

void ErroRpc
void primeira

/** Gestão/donos: muda a situação (mesmas regras do colaborador; concluir baixa a Frente) e/ou o responsável.
 * Telas: O05,O04 · situação: pronta */
export async function atualizarPedido(args: Args<'atualizar_pedido'>): Promise<Retorno<'atualizar_pedido'>> {
  return await chamar('atualizar_pedido', args)
}

/** Público com sessão: assume um pedido sem dono da loja.
 * Telas: C03 · situação: pronta · público (anon) */
export async function colaboradorAssumirPedido(args: Args<'colaborador_assumir_pedido'>): Promise<Retorno<'colaborador_assumir_pedido'>> {
  return await chamar('colaborador_assumir_pedido', args)
}

/** Público com sessão: confirmado → separado → pronto (retirada) ou a_caminho (entrega) → concluido; ou cancelado. Concluir baixa a Frente pelo caminho do PDV (número DAV da loja) e gera a comissão; cancelar solta a reserva.
 * Telas: C03 · situação: pronta · público (anon) */
export async function colaboradorAvancarPedido(args: Args<'colaborador_avancar_pedido'>): Promise<Retorno<'colaborador_avancar_pedido'>> {
  return await chamar('colaborador_avancar_pedido', args)
}

/** Público com sessão: taxa, a receber, prevista, já paga, total no mês e extrato.
 * Telas: C07 · situação: pronta · público (anon) */
export async function colaboradorComissoes(args: Args<'colaborador_comissoes'>): Promise<ColaboradorComissoes> {
  return (await chamar('colaborador_comissoes', args)) as unknown as ColaboradorComissoes
}

/** Público (anon): PIN do colaborador → sessão de 12 h. Erro vem no campo erro (não em exceção) para a tentativa ficar gravada; 5 erros em 15 min bloqueiam, contados com trava por colaborador (tentativas simultâneas não furam o limite).
 * Telas: C01 · situação: pronta · público (anon) */
export async function colaboradorEntrar(args: Args<'colaborador_entrar'>): Promise<Retorno<'colaborador_entrar'>[number]> {
  const linha = primeira(await chamar('colaborador_entrar', args))
  if (linha.erro) throw new ErroRpc(linha.erro === 'PIN incorreto' ? 'pin_incorreto' : 'muitas_tentativas', linha.erro)
  return linha
}

/** Público com sessão: estoque da Frente da loja do colaborador (frente, reservado, disponível, mínimo).
 * Telas: C05 · situação: pronta · público (anon) */
export async function colaboradorEstoque(args: Args<'colaborador_estoque'>): Promise<Retorno<'colaborador_estoque'>> {
  return await chamar('colaborador_estoque', args)
}

/** Público com sessão: nome, link (slug), meta, vendido e comissão no mês, pedidos ativos e sem dono, tarefas.
 * Telas: C02,C06 · situação: pronta · público (anon) */
export async function colaboradorInicio(args: Args<'colaborador_inicio'>): Promise<ColaboradorInicio> {
  return (await chamar('colaborador_inicio', args)) as unknown as ColaboradorInicio
}

/** Público com sessão: pedidos do colaborador (ativos, concluidos, todos) ou sem dono da loja, com itens e histórico.
 * Telas: C02,C03 · situação: pronta · público (anon) */
export async function colaboradorPedidos(args: Args<'colaborador_pedidos'>): Promise<Retorno<'colaborador_pedidos'>> {
  return await chamar('colaborador_pedidos', args)
}

/** Público (anon): encerra a sessão do PIN.
 * Telas: C02 · situação: pronta · público (anon) */
export async function colaboradorSair(args: Args<'colaborador_sair'>): Promise<Retorno<'colaborador_sair'>> {
  return await chamar('colaborador_sair', args)
}

/** Público com sessão: marca ou desmarca tarefa.
 * Telas: C02 · situação: pronta · público (anon) */
export async function colaboradorTarefa(args: Args<'colaborador_tarefa'>): Promise<Retorno<'colaborador_tarefa'>> {
  return await chamar('colaborador_tarefa', args)
}

/** Venda no balcão pela área do colaborador. Pendente de decisão (venda fora do caixa do PDV).
 * Telas: C04 · NÃO IMPLEMENTADA (o banco responde nao_implementado) · público (anon) */
export async function colaboradorVendaBalcao(args: Args<'colaborador_venda_balcao'>): Promise<Retorno<'colaborador_venda_balcao'>> {
  return await chamar('colaborador_venda_balcao', args)
}

/** Compromissos do período (tipos: captacao, reuniao, fornecedor, pagamento, campanha, folga). Só das lojas que o usuário vê (e dos compromissos das duas).
 * Telas: O07,O02 · situação: pronta */
export async function donosAgenda(args: Args<'donos_agenda'>): Promise<Retorno<'donos_agenda'>> {
  return await chamar('donos_agenda', args)
}

/** Colaboradores com loja, meta, comissão (e se é própria), vendido, pedidos, pedidos concluídos e ticket médio no período, comissão a pagar, comissão paga no período e tarefas.
 * Telas: O06 · situação: pronta */
export async function donosEquipe(args?: Args<'donos_equipe'>): Promise<Retorno<'donos_equipe'>> {
  return await chamar('donos_equipe', args)
}

/** Receita, descontos, custo real dos produtos, despesas (contas a pagar) por categoria, a pagar (até 500, com a_pagar_total = quantas contas abertas existem) e comissões a pagar. Só das lojas que o usuário vê.
 * Telas: O03 · situação: pronta */
export async function donosFinanceiro(args?: Args<'donos_financeiro'>): Promise<DonosFinanceiro> {
  return (await chamar('donos_financeiro', args)) as unknown as DonosFinanceiro
}

/** Pedido aberto com itens, histórico e a mensagem do WhatsApp.
 * Telas: O05 · situação: pronta */
export async function donosPedido(args: Args<'donos_pedido'>): Promise<PedidoSite> {
  return (await chamar('donos_pedido', args)) as unknown as PedidoSite
}

/** Pedidos do site (PNZ, LEM ou ALL), filtro por situação (ou ativos) e busca por código ou cliente.
 * Telas: O04,H02 · situação: pronta */
export async function donosPedidos(args?: Args<'donos_pedidos'>): Promise<Retorno<'donos_pedidos'>> {
  return await chamar('donos_pedidos', args)
}

/** Faturamento (PDV + site) por loja, origem e dia, ticket médio, top 5, pedidos abertos e próximos eventos. Período: hoje, semana, mes, ano. Loja: PNZ, LEM ou ALL. Só das lojas que o usuário vê.
 * Telas: O02 · situação: pronta */
export async function donosVisaoGeral(args?: Args<'donos_visao_geral'>): Promise<DonosVisaoGeral> {
  return (await chamar('donos_visao_geral', args)) as unknown as DonosVisaoGeral
}

/** Público (anon): colaborador ativo da loja pelo link (slug do colaborador ou login do usuário do PDV ligado a ele). Vazio se não vale.
 * Telas: E15,E09 · situação: pronta · público (anon) */
export async function ecoColaboradorDoLink(args: Args<'eco_colaborador_do_link'>): Promise<Retorno<'eco_colaborador_do_link'>> {
  return await chamar('eco_colaborador_do_link', args)
}

/** Exclui o compromisso (precisa existir e ser de loja que o usuário vê; o das duas lojas exige ver as duas).
 * Telas: O07 · situação: pronta */
export async function excluirEventoAgenda(args: Args<'excluir_evento_agenda'>): Promise<Retorno<'excluir_evento_agenda'>> {
  return await chamar('excluir_evento_agenda', args)
}

/** Público (anon): bairros atendidos e taxa de entrega da loja.
 * Telas: E10 · situação: pronta · público (anon) */
export async function lojaBairros(args: Args<'loja_bairros'>): Promise<Retorno<'loja_bairros'>> {
  return await chamar('loja_bairros', args)
}

/** Público (anon): produtos ativos e visíveis no site da loja (PNZ ou LEM) com preço, foto e disponível na Frente de loja (frente − reservado, P6). Sem custo. Traz tamanho e tipo_papel (sedas) para o filtro.
 * Telas: E03,E04,E05,E06,E08,C05 · situação: pronta · público (anon) */
export async function lojaCatalogo(args: Args<'loja_catalogo'>): Promise<Retorno<'loja_catalogo'>> {
  return await chamar('loja_catalogo', args)
}

/** Público (anon): categorias visíveis no site com a contagem de produtos.
 * Telas: E03,E04,E07 · situação: pronta · público (anon) */
export async function lojaCategorias(args?: Args<'loja_categorias'>): Promise<Retorno<'loja_categorias'>> {
  return await chamar('loja_categorias', args)
}

/** Público (anon): resolve o link do colaborador (#pnz-vendedor-carla) para o nome a mostrar.
 * Telas: E15,E09 · situação: pronta · público (anon) */
export async function lojaColaboradorLink(args: Args<'loja_colaborador_link'>): Promise<Retorno<'loja_colaborador_link'>> {
  return await chamar('loja_colaborador_link', args)
}

/** Público (anon): registra o pedido como venda aberta com reserva da Frente (P6). Valida 18+, WhatsApp, bairro, estoque; calcula 3 por 2, 5% no Pix e taxa no servidor; sem boleto (P7). Dinheiro com troco_para menor que o total é recusado (troco_insuficiente; troco_invalido se não for número). Colaborador por colaborador_id (de eco_colaborador_do_link) ou pelo link (slug ou login), validado de novo aqui. Devolve código, a mensagem do WhatsApp e o que foi gravado: criado_em (hora do servidor), subtotal, descontos (3 por 2 e Pix), taxa de entrega e os itens (produto, quantidade, preço unitário e total). Idempotente por uuid_local, com trava para dois envios simultâneos; o mesmo uuid com outros itens, quantidades, forma de pagamento ou entrega é recusado (uuid_local_em_uso).
 * Telas: E08,E09,E10,E11,E12,E15 · situação: pronta · público (anon) */
export async function lojaCriarPedido(args: Args<'loja_criar_pedido'>): Promise<PedidoCriado> {
  return primeira(await chamar('loja_criar_pedido', args)) as unknown as PedidoCriado
}

/** Público (anon): sigla, nome, nome fantasia, razão social e CNPJ (nulos = "a informar"; Decreto 7.962/2013), cidade/UF, endereço, WhatsApp, descrição, mapa, nota e avaliações do Google, horários, prazo, aberta agora, Pix, 3 por 2, bairros com taxa e se os dados ainda são provisórios. Sem IE e CSC.
 * Telas: E02,E03,E10,E13,E15 · situação: pronta · público (anon) */
export async function lojaLojas(): Promise<Retorno<'loja_lojas'>> {
  return await chamar('loja_lojas', undefined)
}

/** Público (anon): o pedido já criado com esse uuid_local (código, itens, totais, criado_em e mensagem do WhatsApp) ou nenhum. A E12 consulta antes de criar de novo quando a resposta se perdeu e o carrinho mudou. Só pedidos das últimas 24 horas.
 * Telas: E12,E11 · situação: pronta · público (anon) */
export async function lojaPedidoPorUuid(args: Args<'loja_pedido_por_uuid'>): Promise<PedidoCriado | null> {
  return ((await chamar('loja_pedido_por_uuid', args)) as unknown as PedidoCriado[])[0] ?? null
}

/** Marca como pagas as comissões a receber do colaborador e devolve o total. p_total_esperado (o total que o dono viu): se vier e for diferente do total a receber no momento, recusa total_mudou (detalhe = o total de agora) e não paga. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o total já pago; o uuid com outros dados é recusado (uuid_local_em_uso). Não cria lançamento no Caixa geral.
 * Telas: O06,O03 · situação: pronta */
export async function pagarComissoes(args: Args<'pagar_comissoes'>): Promise<Retorno<'pagar_comissoes'>> {
  return await chamar('pagar_comissoes', args)
}

/** Comissão %, margem estimada, desconto Pix, 3 por 2, horários e prazo de entrega da loja. Gravar tira a marca de provisório da loja.
 * Telas: O08 · situação: pronta */
export async function salvarAjustesLoja(args: Args<'salvar_ajustes_loja'>): Promise<Retorno<'salvar_ajustes_loja'>> {
  return await chamar('salvar_ajustes_loja', args)
}

/** Bairro atendido e taxa de entrega. Edição de bairro que não existe na loja é recusada (bairro_inexistente); nome repetido na loja, bairro_repetido. Gravar tira a marca de provisório do bairro.
 * Telas: O08 · situação: pronta */
export async function salvarBairroEntrega(args: Args<'salvar_bairro_entrega'>): Promise<Retorno<'salvar_bairro_entrega'>> {
  return await chamar('salvar_bairro_entrega', args)
}

/** Nome, loja (PNZ/LEM), link (slug), PIN 4-6 números (guardado com bcrypt), meta, comissão própria, cor, ativo, usuário do PDV (existente e da loja). Na edição exige acesso à loja atual e à de destino.
 * Telas: O06,O08 · situação: pronta */
export async function salvarColaborador(args: Args<'salvar_colaborador'>): Promise<Retorno<'salvar_colaborador'>> {
  return await chamar('salvar_colaborador', args)
}

/** Descrição curta, link do mapa, nota e avaliações do Google. CNPJ e razão social ficam em salvar_empresa.
 * Telas: H18,O08 · situação: pronta */
export async function salvarDadosPublicosLoja(args: Args<'salvar_dados_publicos_loja'>): Promise<Retorno<'salvar_dados_publicos_loja'>> {
  return await chamar('salvar_dados_publicos_loja', args)
}

/** Novo compromisso ou edição: titulo, tipo, data, hora, loja (PNZ, LEM, ALL), responsável. Compromisso de uma loja exige ver a loja; o das duas (ALL) exige ver as duas. Na edição, sem a chave loja mantém a loja.
 * Telas: O07 · situação: pronta */
export async function salvarEventoAgenda(args: Args<'salvar_evento_agenda'>): Promise<Retorno<'salvar_evento_agenda'>> {
  return await chamar('salvar_evento_agenda', args)
}

/** Nova tarefa para o colaborador, edição ou exclusão. O colaborador (ou o dono da tarefa) precisa ser de loja que o usuário vê; tarefa que não existe é recusada (tarefa_inexistente).
 * Telas: O06 · situação: pronta */
export async function salvarTarefa(args: Args<'salvar_tarefa'>): Promise<Retorno<'salvar_tarefa'>> {
  return await chamar('salvar_tarefa', args)
}
