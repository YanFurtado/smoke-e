// N06 · Cancelar NFC-e (dono: pdv-fiscal). Abre pelo menu ⋯ das Notas emitidas (N04, mesma área):
//
//   import { JanelaCancelarNfce } from '@/apps/caixa/fiscal/N06'
//   <JanelaCancelarNfce aberta={!!nota} nota={nota} aoFechar={() => setNota(null)} aoCancelada={() => recarregar()} />
//
// Prazo de 30 min PROVISÓRIO (o banco decide pela fiscal_config.cancelamento_prazo_min e pela hora do servidor).
export { JanelaCancelarNfce, type JanelaCancelarNfceProps, type NotaParaCancelar } from './JanelaCancelarNfce'
export { PRAZO_PROVISORIO_MIN, prazoRestante, formatarPrazo } from './regras'
