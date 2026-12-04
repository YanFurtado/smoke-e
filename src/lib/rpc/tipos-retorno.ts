// Formas dos retornos em JSON (jsonb) e das RPCs de uma linha. Dono: pdv-banco.
// O nome de cada tipo vem do "retorno=" no comentário da função; o gerador (scripts/db/gerar-rpc.mjs) usa estes nomes.
// Datas e horas chegam como string ISO; dinheiro como number (numeric do Postgres).

export type Uuid = string
export type DataISO = string // 'AAAA-MM-DD'
export type DataHoraISO = string

// ── Acesso ──────────────────────────────────────────────────────────────────
export interface MinhaSessao {
  usuario: { id: Uuid; nome: string; login: string; email: string | null; principal: boolean }
  perfil: { id: Uuid; codigo: string; nome: string; eh_administrador: boolean; autoriza_caixa: boolean; limite_desconto: number }
  loja_id: Uuid | null
  lojas: { id: Uuid; codigo: string; nome: string; cidade: string; uf: string }[]
  terminal_fixo: { id: Uuid; numero: number; nome: string; loja_id: Uuid; serie_nfce: number } | null
  permissoes: string[]
  agora: DataHoraISO
}

export interface TerminalInfo {
  terminal: { id: Uuid; numero: number; nome: string; serie_nfce: number; ativo: boolean }
  loja: { id: Uuid; codigo: string; nome: string; nome_fantasia: string; uf: string }
  usuario_fixo: { id: Uuid; nome: string; ativo: boolean } | null
  caixa: { id: Uuid; aberto_em: DataHoraISO; usuario_id: Uuid; usuario_nome: string; fundo_troco: number } | null
  fundo_troco_sugerido: number
  aviso_meia_noite: boolean
  agora: DataHoraISO
}

// ── Estoque ─────────────────────────────────────────────────────────────────
export interface ProdutoDetalhe {
  id: Uuid
  codigo: number
  codigo_formatado: string
  descricao: string
  codigo_barras: string | null
  referencia: string | null
  /** Sedas: tamanho (King Size, 1 1/4...) e tipo de papel (Brown, Branco...). O servidor sempre manda; opcional aqui para não quebrar os exemplos antigos. */
  tamanho?: string | null
  tipo_papel?: string | null
  categoria_id: Uuid | null
  categoria: string | null
  marca_id: Uuid | null
  marca: string | null
  unidade: 'UN' | 'CX' | 'PCT' | 'KIT' | 'PAR'
  fornecedor_id: Uuid | null
  fornecedor: string | null
  custo: number
  preco_venda: number
  preco_atacado: number | null
  qtd_min_atacado: number | null
  desconto_max_pct: number
  margem_pct: number
  lucro: number
  markup_pct: number
  localizacao: string | null
  foto_path: string | null
  ncm: string | null
  cest: string | null
  cfop: string | null
  origem: number
  csosn: string | null
  cst_ibscbs: string | null
  cclass_trib: string | null
  visivel_site: boolean
  site_destaque: boolean
  site_promocao: boolean
  ativo: boolean
  frente: number
  fundo: number
  reservado: number
  minimo_frente: number
  minimo_fundo: number
  criado_em: DataHoraISO
  criado_por_nome: string | null
  atualizado_em: DataHoraISO
  atualizado_por_nome: string | null
  historico_custo: { criado_em: DataHoraISO; custo_anterior: number | null; custo_novo: number; origem: string; documento: string | null; usuario: string | null }[]
  ultimos_movimentos: { criado_em: DataHoraISO; tipo: string; local: 'frente' | 'fundo'; quantidade: number; saldo_antes: number; saldo_depois: number; motivo: string | null; documento: string | null; usuario: string | null }[]
}

export interface XmlCompraLido {
  cnpj_emitente: string
  fornecedor_nome: string | null
  fornecedor_id: Uuid | null
  numero: string
  serie: string | null
  chave: string | null
  data_emissao: DataISO | null
  valor_total: number
  ja_importada: boolean
  itens: {
    n_item: number
    codigo_fornecedor: string
    gtin: string | null
    descricao: string
    unidade: string
    quantidade: number
    valor_unitario: number
    fracionada: boolean
    produto_id: Uuid | null
    produto: string | null
    /** Como o produto foi achado: pelo código de barras, pelo código do fornecedor em nota anterior, ou não achado. */
    ligacao: 'gtin' | 'fornecedor' | null
    /** Custo atual do produto ligado (null sem ligação). */
    custo_atual: number | null
  }[]
}

// ── Vendas ──────────────────────────────────────────────────────────────────
export interface LancarItem {
  item_id: Uuid
  preco_unitario: number
  total_venda: number
  qtd_itens: number
  disponivel_frente: number
  minimo_frente: number
  /** P14: "Seda X ficou com 2 na frente · mínimo 6" ou null */
  alerta_estoque: string | null
}

export interface FinalizarVenda {
  venda_id: Uuid
  tipo: 'dav' | 'nfce'
  numero: number
  serie: number
  total: number
  troco: number
  sobra_credito: number
  nfce_id: Uuid | null
}

export interface VendaItem {
  id: Uuid
  produto_id: Uuid
  codigo: number
  descricao: string
  unidade: string
  quantidade: number
  preco_tabela: number
  preco_unitario: number
  total: number
  cancelado: boolean
  criado_em: DataHoraISO
}

export interface VendaDetalhe {
  id: Uuid
  loja_id: Uuid
  terminal_id: Uuid | null
  caixa_id: Uuid | null
  tipo: 'dav' | 'nfce'
  origem: 'caixa' | 'site'
  numero: number | null
  serie: number
  situacao: 'aberta' | 'finalizada' | 'aguardando_autorizacao' | 'cancelada' | 'importada'
  cliente_id: Uuid | null
  cpf_na_nota: string | null
  observacao: string | null
  qtd_itens: number
  subtotal: number
  desconto_itens: number
  desconto_valor: number
  acrescimo_valor: number
  total: number
  credito_troca: number
  troco: number
  devolvido_valor: number
  aberta_em: DataHoraISO
  finalizada_em: DataHoraISO | null
  cancelada_em: DataHoraISO | null
  origem_dav_id: Uuid | null
  nfce_importada_id: Uuid | null
  loja: { codigo: string; nome: string; nome_fantasia: string; razao_social: string | null; cnpj: string | null; ie: string | null; endereco: string | null; numero: string | null; bairro: string | null; cidade: string; uf: string; telefone: string | null; provisorio: boolean }
  terminal: { numero: number; nome: string } | null
  operador: string | null
  caixa_de: string | null
  cliente: { id: Uuid; nome: string; telefone: string | null; documento: string | null } | null
  itens: VendaItem[]
  pagamentos: { id: Uuid; forma_id: Uuid; forma: string; tipo: string; valor: number; parcelas: number; ativo: boolean }[]
  titulos: { id: Uuid; parcela: number; total_parcelas: number; vencimento: DataISO; valor: number; principal_aberto: number; situacao: string }[]
  cancelamento: { motivo: string; observacao: string | null; dinheiro_devolvido: number; credito_devolvido: number; autorizador: string | null; criado_em: DataHoraISO } | null
  devolucoes: { id: Uuid; numero: number; valor_total: number; criado_em: DataHoraISO }[]
  nfce: { id: Uuid; serie: number; numero: number; chave: string | null; protocolo: string | null; situacao: string } | null
  ticket_troca: string | null
  data_limite_troca: DataISO | null
}

export interface PreviaCancelamento {
  pode_cancelar: boolean
  bloqueio: string | null
  produtos: { descricao: string; quantidade: number }[]
  sai_do_historico: boolean
  dinheiro_devolver: number
  /** Crédito que volta ao cliente: o crédito do cliente pago + o crédito de troca usado na venda. */
  credito_volta: number
  /** A parte de credito_volta que veio de troca (volta como crédito do cliente; a troca já está usada). */
  credito_troca_volta: number
  credito_troca_modo: 'credito_do_cliente' | null
  prazo_cancelado: number
  estornos: { forma: string; tipo: string; valor: number }[]
}

/** registrar_devolucao (D19). `repetida` só vem quando o mesmo p_uuid_local já tinha sido registrado. */
export interface DevolucaoRegistrada {
  id: Uuid
  valor: number
  abatido: number
  reembolsado: number
  repetida?: boolean
}

// ── Caixa ───────────────────────────────────────────────────────────────────
export interface ResumoCaixa {
  caixa_id: Uuid
  loja_id: Uuid
  terminal: { id: Uuid; numero: number; nome: string }
  caixa_de: string
  aberto_em: DataHoraISO
  fechado_em: DataHoraISO | null
  fechado_automaticamente: boolean
  fundo_troco: number
  por_forma: {
    forma_id: Uuid
    forma: string
    tipo: string
    vendas: number
    recebido_clientes: number
    total: number
    soma_na_gaveta: boolean
    informado: number | null
    /** O que o sistema espera nessa forma: o total dela; no dinheiro, a gaveta (dinheiro_gaveta), como a divergência (1020) */
    esperado?: number
    /** Fechamento cego: informado − esperado (negativo = faltou). null quando a forma não foi informada ou o caixa não é cego (1020) */
    diferenca?: number | null
  }[]
  vendido_dav: number
  vendido_nfce: number
  qtd_vendas_dav: number
  qtd_vendas_nfce: number
  prazo_liquido: number
  recebido_clientes: number
  devolucoes: number
  devolucoes_dinheiro: number
  cancelamentos_dinheiro: number
  sangrias: number
  suprimentos: number
  total_recebido: number
  dinheiro_gaveta: number
  /** Fechamento cego (1020): soma do que o operador informou, do que o sistema esperava (dinheiro = gaveta) e a diferença, só nas formas informadas
   * que contam no total recebido (sem PRAZO e crédito do cliente). null fora do fechamento cego. */
  informado_total?: number | null
  esperado_total?: number | null
  diferenca_total?: number | null
  divergencias: { id: Uuid; forma_id: Uuid; forma: string; valor_sistema: number; valor_contado: number; diferenca: number; motivo: string; observacao: string | null; usuario: string; criado_em: DataHoraISO }[]
  movimentos: { id: Uuid; tipo: 'sangria' | 'suprimento' | 'credito_cliente'; valor: number; justificativa: string | null; destino: string | null; usuario: string; criado_em: DataHoraISO }[]
  vendas_abertas: number
  davs_sem_nota: number
  /** NFC-e do caixa aguardando autorização da SEFAZ (P15); com alguma, o caixa não fecha */
  nfce_aguardando?: number
  /** DAVs finalizados e depois cancelados neste caixa (quantidade e valor) */
  davs_cancelados?: number
  davs_cancelados_valor?: number
  nfce_canceladas?: number
  /** PRAZO vendido no caixa, o abatido por devolução/troca e o líquido (prazo_liquido = bruto − abatido) */
  prazo_bruto?: number
  prazo_abatido?: number
  agora: DataHoraISO
}

// ── Clientes ────────────────────────────────────────────────────────────────
export type Etiqueta = 'vip' | 'recorrente' | 'sumido' | 'inativo' | 'novo' | 'aniversario'

export interface FichaCliente {
  id: Uuid
  nome: string
  telefone: string | null
  documento: string | null
  email: string | null
  nascimento: DataISO | null
  cidade: string | null
  uf: string | null
  aceita_ofertas: boolean
  observacao: string | null
  sempre_vip: boolean
  bloqueado: boolean
  cliente_desde: DataISO
  etiquetas: Etiqueta[]
  compras: number
  total_gasto: number
  ticket_medio: number
  ultima_compra: DataHoraISO | null
  ultimas_compras: { venda_id: Uuid; tipo: string; numero: number; finalizada_em: DataHoraISO; total: number }[]
  top_produtos: { produto_id: Uuid; descricao: string; quantidade: number }[]
  credito_saldo: number
  prazo: { limite: number; em_aberto: number; disponivel: number; bloqueado: boolean; vencido: boolean }
  aniversario: { dias: number; completa: number } | null
}

export interface HistoricoCliente {
  compras: number
  total_gasto: number
  ticket_medio: number
  itens_comprados: number
  compra_a_cada_dias: number | null
  ultima_compra: DataHoraISO | null
  meses: {
    mes: string
    total: number
    compras: { venda_id: Uuid; tipo: string; numero: number; finalizada_em: DataHoraISO; total: number; desconto: number; operador: string | null; pagamento: string | null; itens: { codigo: number; descricao: string; quantidade: number; preco_unitario: number; total: number }[] }[]
  }[]
  top_produtos: { descricao: string; quantidade: number; total: number }[]
  gasto_por_mes: { mes: string; total: number }[]
  como_paga: { forma: string; valor: number }[]
}

// ── Prazo ───────────────────────────────────────────────────────────────────
export interface ParcelaSimulada {
  titulo_id: Uuid
  parcela: number
  total_parcelas: number
  vencimento: DataISO
  venda_id: Uuid
  dias_atraso: number
  principal: number
  multa: number
  juros: number
  multa_dispensada: number
  juros_dispensado: number
  multa_paga: number
  juros_pago: number
  principal_pago: number
  desconto: number
  principal_depois: number
  quitada: boolean
  resta: number
}

export interface SimulacaoBaixa {
  parcelas: ParcelaSimulada[]
  valor_parcelas: number
  multa: number
  juros: number
  desconto: number
  total_devido: number
  valor_pago: number
  sobra: number
  desconto_sobra: number
  fica_em_aberto: number
}

export interface Recibo {
  id: Uuid
  numero: number
  data: DataHoraISO
  operador: string
  cliente: { id: Uuid; nome: string; documento: string | null; telefone: string | null } | null
  parcelas: {
    titulo_id: Uuid; parcela: number; total_parcelas: number; vencimento: DataISO
    compra: { venda_id: Uuid; tipo: string; numero: number; data: DataHoraISO; total: number; produtos: { descricao: string; quantidade: number; total: number }[] }
    multa: number; juros: number; principal: number; desconto: number; multa_dispensada: number; juros_dispensado: number; principal_depois: number; falta_da_compra: number
  }[]
  formas: { forma: string; valor: number }[]
  valor_pago: number
  desconto: number
  dispensou_multa_juros: boolean
  saldo_devedor: number
  desfeito: boolean
  motivo_desfazer?: string
  desfeito_por?: string
  substitui_numero: number | null
  substituido_por_numero: number | null
  loja: { nome_fantasia: string; cnpj: string | null; cidade: string; uf: string }
}

/** meus_chamados (H20): um chamado com quem concluiu e o histórico. */
export interface ChamadoEvento {
  id: Uuid
  tipo: 'abertura' | 'resposta' | 'em_andamento' | 'concluido' | 'reaberto'
  texto: string | null
  usuario_id: Uuid
  usuario: string
  em: DataHoraISO
}

export interface Chamado {
  id: Uuid
  categoria: string
  titulo: string
  descricao: string | null
  situacao: 'aberto' | 'em_andamento' | 'concluido'
  aberto_por: string
  para: string
  criado_em: DataHoraISO
  concluido_em: DataHoraISO | null
  /** Última resposta (as anteriores estão em `eventos`). */
  resposta: string | null
  /** Nome de quem concluiu; null enquanto não concluído. */
  concluido_por: string | null
  /** Histórico em ordem de gravação: abertura, respostas, andamento, conclusão, reabertura. */
  eventos: ChamadoEvento[]
}

/** ficha_prazo (H14): cabeçalho da ficha a prazo. Em aberto e vencido somam todas as lojas; `disponivel` vem pronto do servidor (0 se bloqueado). */
export interface FichaPrazo {
  cliente_id: Uuid
  nome: string
  limite: number
  em_aberto: number
  vencido: number
  /** Bloqueado só para venda a prazo. */
  bloqueado_prazo: boolean
  /** "Vendas bloqueadas, fale com o gerente": a venda recusa qualquer forma. */
  bloqueado_vendas: boolean
  /** Um dos dois bloqueios. */
  bloqueado: boolean
  /** limite − em aberto (nunca negativo); 0 se bloqueado. */
  disponivel: number
  situacao: 'bloqueado' | 'em_atraso' | 'em_dia'
  agora: DataHoraISO
}

export interface ExtratoCliente {
  cliente: { id: Uuid; nome: string; telefone: string | null; documento: string | null; limite: number; bloqueado: boolean }
  compras: {
    venda_id: Uuid; tipo: string; numero: number; data: DataHoraISO; total: number; cancelada: boolean
    produtos: { descricao: string; quantidade: number; preco_unitario: number; total: number }[]
    loja_id: Uuid
    parcelas: { titulo_id: Uuid; loja_id: Uuid; parcela: number; total_parcelas: number; vencimento: DataISO; valor: number; principal_aberto: number; situacao: string; dias_atraso: number; multa: number; juros: number; total_hoje: number }[]
  }[]
  total_hoje: number
  agora: DataHoraISO
}

// ── Loja (e-commerce) ───────────────────────────────────────────────────────
/** Item como o servidor gravou na venda do pedido (preço do cadastro, não o do navegador). */
export interface PedidoCriadoItem {
  produto_id: Uuid
  codigo: number
  descricao: string
  unidade: string
  quantidade: number
  preco_unitario: number
  total: number
}

export interface PedidoCriado {
  pedido_id: Uuid
  codigo: string
  total: number
  mensagem_whatsapp: string
  whatsapp_loja: string | null
  /** Hora do servidor em que o pedido foi gravado (igual na repetição por uuid_local). */
  criado_em: DataHoraISO
  /** Soma dos itens, antes de promoção, Pix e taxa. total = subtotal − desconto_promocao − desconto_pix + taxa_entrega. */
  subtotal: number
  desconto_promocao: number
  desconto_pix: number
  taxa_entrega: number
  itens: PedidoCriadoItem[]
}

export interface PedidoSite {
  id: Uuid
  loja_id: Uuid
  loja: string
  numero: number
  codigo: string
  venda_id: Uuid
  venda_numero: number | null
  colaborador_id: Uuid | null
  colaborador: string | null
  origem: 'site' | 'link' | 'balcao'
  cliente_nome: string
  cliente_whatsapp: string
  tipo_entrega: 'entrega' | 'retirada'
  horario: string | null
  bairro: string | null
  rua: string | null
  numero_endereco: string | null
  complemento: string | null
  referencia: string | null
  taxa_entrega: number
  forma_pagamento: 'pix' | 'credito' | 'debito' | 'carteira' | 'dinheiro'
  parcelas: number
  troco_para: number | null
  observacao: string | null
  subtotal: number
  desconto_promocao: number
  desconto_pix: number
  total: number
  situacao: 'novo' | 'confirmado' | 'separado' | 'pronto' | 'a_caminho' | 'concluido' | 'cancelado'
  pago: boolean
  criado_em: DataHoraISO
  concluido_em: DataHoraISO | null
  itens: { produto_id: Uuid; descricao: string; quantidade: number; preco_unitario: number; total: number }[]
  eventos: { de: string | null; para: string; criado_em: DataHoraISO; por: string | null }[]
  mensagem_whatsapp?: string
}

export interface ColaboradorInicio {
  colaborador: { id: Uuid; nome: string; slug: string; meta_mensal: number; cor: string | null }
  loja: { codigo: string; nome: string; whatsapp: string | null }
  vendido_mes: number
  comissao_mes: number
  pedidos_ativos: number
  pedidos_sem_dono: number
  tarefas: { id: Uuid; texto: string; feita: boolean }[]
  agora: DataHoraISO
}

export interface ColaboradorComissoes {
  taxa_pct: number
  a_receber: number
  qtd_a_receber: number
  paga: number
  qtd_paga: number
  prevista: number
  qtd_prevista: number
  total_mes: number
  extrato: { data: DataHoraISO; pedido: string; cliente: string; valor: number; comissao: number; situacao: 'paga' | 'a_receber' | 'prevista' }[]
}

export interface DonosVisaoGeral {
  de: DataISO
  ate: DataISO
  faturamento: number
  vendas: number
  ticket_medio: number
  por_loja: { codigo: string; total: number; vendas: number }[]
  por_origem: { origem: 'caixa' | 'site'; tipo: 'dav' | 'nfce'; total: number; vendas: number }[]
  por_dia: { dia: DataISO; loja: string; total: number }[]
  top_produtos: { descricao: string; quantidade: number; total: number }[]
  pedidos_abertos: number
  proximos_eventos: { id: Uuid; titulo: string; tipo: string; data: DataISO; hora: string | null; responsavel: string | null }[]
}

export interface DonosFinanceiro {
  de: DataISO
  ate: DataISO
  receita_bruta: number
  descontos: number
  receita: number
  custo_produtos: number
  despesas: number
  despesas_por_categoria: { categoria: string; total: number }[]
  /** Contas abertas, as de vencimento mais próximo primeiro, até 500. */
  a_pagar: { id: Uuid; descricao: string; categoria: string; loja: string; valor: number; vencimento: DataISO }[]
  /** Quantas contas abertas existem de fato (sem o limite de 500 da lista): a tela avisa quando passa do que mostra. */
  a_pagar_total: number
  comissoes_a_pagar: number
}

// ── Retaguarda ──────────────────────────────────────────────────────────────
export interface InicioHoje {
  vendido: number
  vendas: number
  caixas_abertos: number
  produtos_repor: number
  por_forma: { forma: string; tipo: string; valor: number }[]
  chamados_pendentes: number
  pedidos_site_abertos: number
  fiscal: string
  agora: DataHoraISO
}

export interface Relatorio {
  codigo: string
  titulo: string
  de: DataISO
  ate: DataISO
  gerado_em: DataHoraISO
  usuario: string
  loja: { codigo: string; nome_fantasia: string; cnpj: string | null }
  linhas: Record<string, unknown>[]
  totais?: Record<string, number>
  por_forma?: { forma: string; valor: number }[]
}

// ── Venda offline ───────────────────────────────────────────────────────────
/** registrar_venda_offline: o wrapper lança ErroRpc quando pendente (a venda ficou em vendas_offline_pendentes). */
export interface VendaOffline extends FinalizarVenda {
  duplicada: boolean
  pendente: boolean
  erro: string | null
}

// ── Fiscal (0810) ───────────────────────────────────────────────────────────
/** fiscal_preparar_emissao: pacote para o nfe-service (sem segredos). O formato do payload é o contrato de supabase/functions/fiscal-comum/contrato.ts. */
export interface PreparoEmissao {
  nfce_id: Uuid
  loja_id: Uuid
  loja_codigo: string
  serie: number
  numero: number
  payload: Record<string, unknown>
}
