// N06 · nota fictícia para testes, vitrine e capturas (a NFC-e 4.823 da prévia: R$ 95,00, Mariana Albuquerque).
import type { NotaParaCancelar } from './JanelaCancelarNfce'

export const NFCE_ID = '00000000-0000-4000-8000-000000004823'

export const NOTA: NotaParaCancelar = {
  id: NFCE_ID,
  serie: 1,
  numero: 4823,
  total: 95,
  cliente: 'Mariana Albuquerque',
  dhEmi: '2026-11-24T17:42:53-03:00',
  protocolo: '126260019482317',
}

/** Hora do servidor 17 min depois da emissão (17:42:51 na lista da N04): faltam 13 min dos 30 (provisório). */
export const AGORA_DENTRO_DO_PRAZO = '2026-11-24T17:59:51-03:00'
/** 31 min depois: prazo encerrado. */
export const AGORA_FORA_DO_PRAZO = '2026-11-24T18:13:53-03:00'

export const MOTIVO = 'Cliente desistiu da compra e o pagamento em Pix foi devolvido'
