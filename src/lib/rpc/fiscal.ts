// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { PreparoEmissao } from './tipos-retorno'

void ErroRpc
void primeira

/** P15: desiste da NFC-e rejeitada (senha do supervisor): a venda é cancelada (estoque e crédito voltam; DAV importado volta a finalizado) e o número fica para inutilizar (fiscal_preparar_inutilizacao). Só vale com a nota rejeitada: pendente é recusada (nfce_pendente, "Consulte a nota na SEFAZ antes de abandonar"), porque a SEFAZ pode ter autorizado sem a resposta chegar. Recusa também rejeição por duplicidade (cStat 204 ou 539: nfce_duplicidade) e nota denegada (nfce_denegada).
 * Telas: N07 · situação: pronta */
export async function abandonarNfceRejeitada(args: Args<'abandonar_nfce_rejeitada'>): Promise<Retorno<'abandonar_nfce_rejeitada'>> {
  return await chamar('abandonar_nfce_rejeitada', args)
}

/** Justificativa com 15+ caracteres, prazo da UF, token de fiscal.cancelar_nfce; evento 110111/110112.
 * Telas: N06 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function cancelarNfce(args: Args<'cancelar_nfce'>): Promise<Retorno<'cancelar_nfce'>> {
  return await chamar('cancelar_nfce', args)
}

/** Configuração fiscal da loja: ambiente, produção liberada (quando e por quem), CSC e certificado (só se existem; nunca o valor), séries por terminal, IBS/CBS, contingências e NFC-e aguardando autorização.
 * Telas: H25 · situação: pronta */
export async function configFiscal(args: Args<'config_fiscal'>): Promise<Retorno<'config_fiscal'>> {
  return await chamar('config_fiscal', args)
}

/** Chamada pela função fiscal-segredos com o JWT de quem está logado antes de gravar CSC ou certificado: confere fiscal.configurar (ou token) e grava em autorizacoes quem trocou.
 * Telas: H25,fiscal-segredos · situação: pronta */
export async function fiscalAutorizarSegredos(args: Args<'fiscal_autorizar_segredos'>): Promise<Retorno<'fiscal_autorizar_segredos'>> {
  return await chamar('fiscal_autorizar_segredos', args)
}

/** Confere (sem gastar o token e sem gravar) se quem está logado pode trocar o CSC ou o certificado: fiscal.configurar direto ou token válido. Devolve {ok, via, usuario_id} para a função de borda repassar a fiscal_gravar_segredos.
 * Telas: H25,fiscal-segredos · situação: pronta */
export async function fiscalConferirSegredos(args: Args<'fiscal_conferir_segredos'>): Promise<Retorno<'fiscal_conferir_segredos'>> {
  return await chamar('fiscal_conferir_segredos', args)
}

/** Só service_role: grava certificado e CSC já cifrados (v1:); validade e titular do certificado vão para fiscal_config. Com p_usuario_id, p_acao (csc ou certificado) e p_token, registra a autorização de quem trocou na mesma transação da gravação (sem permissão nem token válido, não grava nada); sem p_usuario_id segue como antes.
 * Telas: H25,servico-fiscal · situação: pronta · só service_role */
export async function fiscalGravarSegredos(args: Args<'fiscal_gravar_segredos'>): Promise<Retorno<'fiscal_gravar_segredos'>> {
  return await chamar('fiscal_gravar_segredos', args)
}

/** Só service_role: grava CST, cClassTrib e NCM vigentes com a versão e atualiza a versão em uso.
 * Telas: H25,servico-fiscal · situação: pronta · só service_role */
export async function fiscalGravarTabelasRtc(args: Args<'fiscal_gravar_tabelas_rtc'>): Promise<Retorno<'fiscal_gravar_tabelas_rtc'>> {
  return await chamar('fiscal_gravar_tabelas_rtc', args)
}

/** Payload da NFC-e para o nfe-service (sem segredos), com IBS/CBS por item e hora do servidor. Marca transmitindo_desde e recusa (nfce_transmitindo) uma segunda emissão enquanto a primeira não responde, até fiscal_config.transmissao_expira_seg.
 * Telas: N01,N02,N05,N07 · situação: pronta */
export async function fiscalPrepararEmissao(args: Args<'fiscal_preparar_emissao'>): Promise<PreparoEmissao> {
  return (await chamar('fiscal_preparar_emissao', args)) as unknown as PreparoEmissao
}

/** Consulta ou cancelamento (110111/110112): justificativa 15+, prazo da UF pela hora do servidor, token de fiscal.cancelar_nfce. Devolve o pacote para o serviço. A consulta e o cancelamento devolvem cancelamento_prazo_min, cancelamento_prazo_base (emissao ou autorizacao, parametrizável), cancelavel_ate e agora, para o operador ver o prazo sem fiscal.configurar. Não cancela quando a venda (ou o DAV e as cópias NFC-e dela) tem devolução ou troca não desfeita: venda_com_devolucao_ou_troca.
 * Telas: N04,N06 · situação: pronta */
export async function fiscalPrepararEvento(args: Args<'fiscal_preparar_evento'>): Promise<Retorno<'fiscal_preparar_evento'>> {
  return await chamar('fiscal_preparar_evento', args)
}

/** Inutilização de faixa já tirada da série, sem nota autorizada, pendente ou em contingência; token de fiscal.inutilizar. Recusa número cuja venda ainda está aguardando autorização (faixa_aguardando).
 * Telas: N07,H25 · situação: pronta */
export async function fiscalPrepararInutilizacao(args: Args<'fiscal_preparar_inutilizacao'>): Promise<Retorno<'fiscal_preparar_inutilizacao'>> {
  return await chamar('fiscal_preparar_inutilizacao', args)
}

/** Só service_role: retorno do evento; cancelamento registrado marca a NFC-e cancelada. Cancelamento registrado marca a NFC-e cancelada e cancela a venda ligada na mesma transação (estoque volta à Frente, crédito volta, parcelas a prazo cancelam, registro em cancelamentos; sem caixa aberto também), com o usuário e o autorizador do evento. Repetir a resposta não faz de novo.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function fiscalRegistrarEvento(args: Args<'fiscal_registrar_evento'>): Promise<Retorno<'fiscal_registrar_evento'>> {
  return await chamar('fiscal_registrar_evento', args)
}

/** Só service_role: retorno da inutilização; homologada marca as NFC-e rejeitadas da faixa como inutilizadas.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function fiscalRegistrarInutilizacao(args: Args<'fiscal_registrar_inutilizacao'>): Promise<Retorno<'fiscal_registrar_inutilizacao'>> {
  return await chamar('fiscal_registrar_inutilizacao', args)
}

/** Só service_role: grava os tributos aproximados (Lei 12.741) devolvidos pelo serviço por item.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function fiscalRegistrarTributos(args: Args<'fiscal_registrar_tributos'>): Promise<Retorno<'fiscal_registrar_tributos'>> {
  return await chamar('fiscal_registrar_tributos', args)
}

/** Só service_role: segredos cifrados da loja (certificado, senha v1:, CSC v1:, id do CSC) para o nfe-service.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function fiscalSegredosLoja(args: Args<'fiscal_segredos_loja'>): Promise<Retorno<'fiscal_segredos_loja'>> {
  return await chamar('fiscal_segredos_loja', args)
}

/** Inutiliza faixa de números da série (rejeição abandonada, P15).
 * Telas: N07,H25 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function inutilizarNumeracao(args: Args<'inutilizar_numeracao'>): Promise<Retorno<'inutilizar_numeracao'>> {
  return await chamar('inutilizar_numeracao', args)
}

/** Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número. Nota autorizada, cancelada, inutilizada ou denegada não é rebaixada por resposta atrasada. cstat e xmotivo valem como vieram (sem coalesce). p_dh_emi e p_dh_recbto são as horas do XML autorizado. Limpa transmitindo_desde. Nota que passa de autorizada para cancelada (consulta à SEFAZ) fecha o evento de cancelamento pendente e estorna a venda com o usuário e o autorizador do evento.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function nfceAtualizar(args: Args<'nfce_atualizar'>): Promise<Retorno<'nfce_atualizar'>> {
  return await chamar('nfce_atualizar', args)
}

/** Só service_role: notas pendentes e em contingência para transmitir.
 * Telas: servico-fiscal · situação: pronta · só service_role */
export async function nfcePendentes(args?: Args<'nfce_pendentes'>): Promise<Retorno<'nfce_pendentes'>> {
  return await chamar('nfce_pendentes', args)
}

/** Série do terminal e o próximo número (só mostra; o número é tirado em finalizar_venda/importar_dav_nfce).
 * Telas: N01,N08 · situação: pronta */
export async function proximaNfce(args: Args<'proxima_nfce'>): Promise<Retorno<'proxima_nfce'>[number]> {
  return primeira(await chamar('proxima_nfce', args))
}

/** Alíquotas efetivas de IBS e CBS do Simples (PGDAS-D) da competência.
 * Telas: H25 · situação: pronta */
export async function salvarAliquotaSn(args: Args<'salvar_aliquota_sn'>): Promise<Retorno<'salvar_aliquota_sn'>> {
  return await chamar('salvar_aliquota_sn', args)
}

/** Ambiente (produção só depois de liberar_producao pelo administrador), id do CSC, opção IBS/CBS, CRT, cAtivSN, datas e chaves do IBS/CBS, ST retido, prazo de cancelamento. CSC e certificado não passam por aqui (fiscal_gravar_segredos, cifrado v1:). Também cancelamento_prazo_base (emissao ou autorizacao) e transmissao_expira_seg (30 a 900).
 * Telas: H25 · situação: pronta */
export async function salvarConfigFiscal(args: Args<'salvar_config_fiscal'>): Promise<Retorno<'salvar_config_fiscal'>> {
  return await chamar('salvar_config_fiscal', args)
}

/** PROVISÓRIO (aguarda o contador): NFC-e denegada deixava a venda aguardando e o caixa sem fechar. Senha do administrador (fiscal.tratar_denegada): cancela a venda (estoque e crédito voltam), registra a denegação em eventos_fiscais e NÃO inutiliza o número (usado pela SEFAZ).
 * Telas: N07,N04 · situação: parcial */
export async function tratarNfceDenegada(args: Args<'tratar_nfce_denegada'>): Promise<Retorno<'tratar_nfce_denegada'>> {
  return await chamar('tratar_nfce_denegada', args)
}
