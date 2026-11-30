// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'

void ErroRpc
void primeira

/** Justificativa com 15+ caracteres, prazo da UF, token de fiscal.cancelar_nfce; evento 110111/110112.
 * Telas: N06 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function cancelarNfce(args: Args<'cancelar_nfce'>): Promise<Retorno<'cancelar_nfce'>> {
  return await chamar('cancelar_nfce', args)
}

/** Ambiente, CSC (só se existe), certificado (validade), séries por terminal, opção IBS/CBS, versão RTC e contingências pendentes.
 * Telas: H25 · situação: pronta */
export async function configFiscal(args: Args<'config_fiscal'>): Promise<Retorno<'config_fiscal'>> {
  return await chamar('config_fiscal', args)
}

/** Inutiliza faixa de números da série (rejeição abandonada, P15).
 * Telas: N07,H25 · NÃO IMPLEMENTADA (o banco responde nao_implementado) */
export async function inutilizarNumeracao(args: Args<'inutilizar_numeracao'>): Promise<Retorno<'inutilizar_numeracao'>> {
  return await chamar('inutilizar_numeracao', args)
}

/** Só service_role: grava o retorno da SEFAZ (autorizada, contingência, rejeitada…).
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

/** Ambiente (1 produção, 2 homologação), CSC e id, opção IBS/CBS (dentro_das, por_fora). O certificado A1 vai pelo serviço fiscal.
 * Telas: H25 · situação: pronta */
export async function salvarConfigFiscal(args: Args<'salvar_config_fiscal'>): Promise<Retorno<'salvar_config_fiscal'>> {
  return await chamar('salvar_config_fiscal', args)
}
