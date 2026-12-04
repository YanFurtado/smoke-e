// Dados de exemplo do Fechamento de caixa (testes e capturas): o caixa de Arthur no Terminal 01 em 24/11/2026.
import type { ResumoCaixa } from './banco'

export const AGORA = '2026-11-24T18:05:00-03:00'

export const FORMAS = {
  dinheiro: 'f-dinheiro',
  pix: 'f-pix',
  debito: 'f-debito',
  credito: 'f-credito',
  credito_cliente: 'f-cred-cliente',
  prazo: 'f-prazo',
} as const

// Como o resumo_caixa da 1020: por forma o esperado (dinheiro = gaveta) vem sempre; a diferença só existe quando a forma foi informada.
export function resumoExemplo(mudar: Partial<ResumoCaixa> = {}): ResumoCaixa {
  return {
    caixa_id: 'cx-1',
    loja_id: 'loja-pnz',
    terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01' },
    caixa_de: 'Arthur',
    aberto_em: '2026-11-24T07:58:00-03:00',
    fechado_em: null,
    fechado_automaticamente: false,
    fundo_troco: 200,
    por_forma: [
      { forma_id: FORMAS.dinheiro, forma: 'Dinheiro', tipo: 'dinheiro', vendas: 1209.5, recebido_clientes: 50, total: 1259.5, soma_na_gaveta: true, informado: null, esperado: 734.5, diferenca: null },
      { forma_id: FORMAS.pix, forma: 'Pix', tipo: 'pix', vendas: 2016, recebido_clientes: 0, total: 2016, soma_na_gaveta: false, informado: null, esperado: 2016, diferenca: null },
      { forma_id: FORMAS.debito, forma: 'Débito', tipo: 'debito', vendas: 1142.8, recebido_clientes: 0, total: 1142.8, soma_na_gaveta: false, informado: null, esperado: 1142.8, diferenca: null },
      { forma_id: FORMAS.credito, forma: 'Crédito', tipo: 'credito', vendas: 1968.4, recebido_clientes: 0, total: 1968.4, soma_na_gaveta: false, informado: null, esperado: 1968.4, diferenca: null },
      { forma_id: FORMAS.credito_cliente, forma: 'Crédito do cliente', tipo: 'credito_cliente', vendas: 60, recebido_clientes: 0, total: 60, soma_na_gaveta: false, informado: null, esperado: 60, diferenca: null },
      { forma_id: FORMAS.prazo, forma: 'PRAZO', tipo: 'prazo', vendas: 280.35, recebido_clientes: 0, total: 280.35, soma_na_gaveta: false, informado: null, esperado: 280.35, diferenca: null },
    ],
    vendido_dav: 4806.7,
    vendido_nfce: 1939,
    qtd_vendas_dav: 38,
    qtd_vendas_nfce: 14,
    prazo_liquido: 280.35,
    recebido_clientes: 50,
    devolucoes: 25,
    devolucoes_dinheiro: 25,
    cancelamentos_dinheiro: 0,
    sangrias: 800,
    suprimentos: 100,
    total_recebido: 6361.7,
    dinheiro_gaveta: 734.5,
    divergencias: [],
    movimentos: [],
    vendas_abertas: 0,
    davs_sem_nota: 0,
    // Um DAV de R$ 45,00 cancelado no caixa; PRAZO: vendido 324,00, abatido 43,65 por devolução, líquido 280,35.
    davs_cancelados: 1,
    davs_cancelados_valor: 45,
    nfce_canceladas: 0,
    prazo_bruto: 324,
    prazo_abatido: 43.65,
    agora: AGORA,
    ...mudar,
  }
}

export const TERMINAL_INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House Tabacaria', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 },
  fundo_troco_sugerido: 200,
  aviso_meia_noite: false,
  agora: AGORA,
}
