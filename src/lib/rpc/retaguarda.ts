// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { Chamado, InicioHoje, Relatorio } from './tipos-retorno'

void ErroRpc
void primeira

/** Abre chamado para um usuário ou perfil. Direção conferida no servidor pelo perfil de quem abre: vendedor (operador de caixa) → só supervisor; supervisor → vendedor ou gerente; os demais → qualquer um. Destino ativo e diferente de quem abre (destino_proprio, destino_invalido, destino_nao_permitido); loja conferida (sem_acesso_loja). Grava a abertura no histórico.
 * Telas: H20,D11 · situação: pronta */
export async function abrirChamado(args: Args<'abrir_chamado'>): Promise<Retorno<'abrir_chamado'>> {
  return await chamar('abrir_chamado', args)
}

/** Em andamento ou concluído, com resposta. Exige chamados.usar e ser de quem abriu ou recebeu. A resposta e cada mudança de situação entram no histórico (chamado_eventos), sem sobrescrever. Concluído não volta (chamado_concluido); concluir grava quem concluiu.
 * Telas: H20 · situação: pronta */
export async function atualizarChamado(args: Args<'atualizar_chamado'>): Promise<Retorno<'atualizar_chamado'>> {
  return await chamar('atualizar_chamado', args)
}

/** Marca o fornecedor como excluído e tira dos produtos ligados.
 * Telas: H21 · situação: pronta */
export async function excluirFornecedor(args: Args<'excluir_fornecedor'>): Promise<Retorno<'excluir_fornecedor'>> {
  return await chamar('excluir_fornecedor', args)
}

/** Gera o arquivo de backup sem as senhas (função de borda). Já confere backup.fazer (senha do administrador): quem não pode recebe a recusa de senha antes do nao_implementado.
 * Telas: H18 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function fazerBackup(args?: Args<'fazer_backup'>): Promise<Retorno<'fazer_backup'>> {
  return await chamar('fazer_backup', args)
}

/** Cartão Hoje (vendido, vendas, caixas abertos, produtos para repor), vendas por forma, chamados pendentes do usuário e pedidos do site abertos.
 * Telas: H02 · situação: pronta */
export async function inicioHoje(args: Args<'inicio_hoje'>): Promise<InicioHoje> {
  return (await chamar('inicio_hoje', args)) as unknown as InicioHoje
}

/** Cada usuário vê só os chamados dele (abertos e em andamento, ou concluídos no período), com a última resposta, quem concluiu (concluido_por) e o histórico (eventos: quem, quando e o quê).
 * Telas: H20,H01 · situação: pronta */
export async function meusChamados(args?: Args<'meus_chamados'>): Promise<Chamado[]> {
  return (await chamar('meus_chamados', args)) as unknown as Chamado[]
}

/** Prontos: vendas_periodo (forma de cada venda; faturado e quantidade de pagamentos por forma; totais.total, total_caixa e total_site, pois o pedido do site concluído não tem caixa), produtos_vendidos (margem), sangrias_suprimentos, entrada_saida_estoque, historico_custo, transferencias, precos_alterados. Fechamento usa resumo_caixa. Os demais devolvem nao_implementado.
 * Telas: H23,H24 · situação: parcial */
export async function relatorio(args: Args<'relatorio'>): Promise<Relatorio> {
  return (await chamar('relatorio', args)) as unknown as Relatorio
}

/** Grava as regras da loja (só os campos enviados). Limites: vencimento 1-120, parcelas 1-3, multa até 2%, juros até 10%. Equipamentos: gaveta pino2, pino5 ou nenhuma; impressoras em windows:NOME (nome solto vira isso), rede:IP[:porta], serial:COM[@baud] ou sistema (gaveta_invalida, impressora_invalida); a coluna também tem check.
 * Telas: H18,D11 · situação: pronta */
export async function salvarConfiguracoes(args: Args<'salvar_configuracoes'>): Promise<Retorno<'salvar_configuracoes'>> {
  return await chamar('salvar_configuracoes', args)
}

/** Razão social, fantasia, CNPJ (dígitos conferidos), IE, regime, IBPT e endereço da loja.
 * Telas: H18 · situação: pronta */
export async function salvarEmpresa(args: Args<'salvar_empresa'>): Promise<Retorno<'salvar_empresa'>> {
  return await chamar('salvar_empresa', args)
}

/** Razão social, CNPJ (dígitos conferidos, sem repetir), contato, telefone (10 ou 11 dígitos com DDD), e-mail, cidade, UF (as 27).
 * Telas: H21,H12 · situação: pronta */
export async function salvarFornecedor(args: Args<'salvar_fornecedor'>): Promise<Retorno<'salvar_fornecedor'>> {
  return await chamar('salvar_fornecedor', args)
}

/** Grava as opções do cartão (central_fornecedor, central_cliente, pix, contabilidade, backup_nuvem), só as chaves permitidas de cada tipo, validadas (e-mail, chave PIX por tipo com telefone em E.164, conta ativa da loja, horário, dia 1-28, cópias 1-30), mescladas com o que já estava gravado. Recusa mde e qualquer campo com cara de segredo (campo_secreto). A conexão real fica com cada integração.
 * Telas: H22 · situação: pronta */
export async function salvarIntegracao(args: Args<'salvar_integracao'>): Promise<Retorno<'salvar_integracao'>> {
  return await chamar('salvar_integracao', args)
}
