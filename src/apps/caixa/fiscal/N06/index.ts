// N06 · Cancelar NFC-e (dono: pdv-fiscal). Abre pelo menu ⋯ das Notas emitidas (N04, mesma área):
//
//   import { JanelaCancelarNfce } from '@/apps/caixa/fiscal/N06'
//   <JanelaCancelarNfce aberta={!!nota} nota={nota} aoFechar={() => setNota(null)} aoCancelada={() => recarregar()} />
//
// Prazo: o da loja quando o banco expuser a leitura (stub-rpc.ts); até lá 30 min provisório. O banco decide pela
// fiscal_config.cancelamento_prazo_min e pela hora do servidor.
export { JanelaCancelarNfce, type JanelaCancelarNfceProps, type NotaParaCancelar } from './JanelaCancelarNfce'
export { AVISO_ANTES_DE_CANCELAR, AVISO_VENDA_NAO_ESTORNADA, PRAZO_PROVISORIO_MIN, prazoRestante, formatarPrazo } from './regras'
