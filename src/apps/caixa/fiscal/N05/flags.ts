// N05 · emissão em contingência offline: LIGADA ou DESLIGADA, e o motivo escrito na tela.
//
// Padrão: DESLIGADA. Emitir uma nota em contingência (tpEmis 9) quando a SEFAZ não responde significa assinar o XML na hora e só transmitir
// depois, e isso tem consequências fiscais (prazo de 24 h, nota que a SEFAZ pode recusar depois, numeração gasta) que o contador precisa
// aprovar no roteiro fiscal. Enquanto não aprovar, o caixa NÃO oferece "Emitir em contingência": a venda espera na N07 ("Consultar na SEFAZ"
// e "Emitir de novo") como hoje. A função fiscal-emitir já sabe emitir em contingência (corpo `contingencia: { motivo }`); o que está
// desligado é o botão.
//
// A flag é uma variável de build (VITE_FISCAL_CONTINGENCIA_OFFLINE=ligada). O lugar certo é uma coluna de fiscal_config com a tela do HOST ›
// Fiscal: isso é pedido ao orquestrador (a pasta supabase/ e o HOST não são desta tela).
// Nota: certificado e CSC nunca passam por aqui nem pelo navegador do caixa; a assinatura é do serviço fiscal no servidor.

export interface EmissaoOffline {
  ligada: boolean
  /** Por que está desligada (ou o que vale quando ligada): escrito na tela. */
  motivo: string
}

export const MOTIVO_DESLIGADA =
  'Emissão em contingência desligada: o contador ainda não aprovou o roteiro fiscal da contingência (prazo de 24 h, nota recusada depois, numeração). Sem resposta da SEFAZ, a venda espera na tela de rejeição e a nota é emitida de novo quando ela voltar.'

export const MOTIVO_LIGADA = 'Emissão em contingência ligada: a nota sai assinada com tpEmis 9 e precisa ser transmitida em até 24 h.'

/** `valor` é o que veio do ambiente do build (padrão: desligada). Só o texto "ligada" liga. */
export function emissaoOffline(valor: string | undefined = import.meta.env.VITE_FISCAL_CONTINGENCIA_OFFLINE as string | undefined): EmissaoOffline {
  const ligada = (valor ?? '').trim().toLowerCase() === 'ligada'
  return { ligada, motivo: ligada ? MOTIVO_LIGADA : MOTIVO_DESLIGADA }
}
