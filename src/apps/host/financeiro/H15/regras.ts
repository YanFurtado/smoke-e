// Regras de apresentação da H15 · Dar baixa. Multa 2%, juros 1% a.m. por dia, a ordem multa → juros → principal
// (da parcela mais antiga para a mais nova), o desconto, a dispensa e o que sobra em aberto vêm do banco
// (simular_baixa e dar_baixa, BD-06). Aqui só se lê o que a tela digitou, se escolhe rótulo e se confere a soma das formas.
import type { ParcelaSimulada, Retorno, SimulacaoBaixa } from '@/lib/rpc'
import type { TomSituacao } from '@/ui'
import { lerValor, num, type Parcela, type ReciboLinha } from '../H14/regras'

export { lerValor, num }

export type FormaBaixa = Retorno<'formas_pagamento_caixa'>[number]

/** PRAZO e Crédito do cliente não recebem dinheiro: o banco recusa nas baixas. */
const FORA_DA_BAIXA = ['prazo', 'credito_cliente']
export const formasDaBaixa = (lista: FormaBaixa[]) => lista.filter((f) => !FORA_DA_BAIXA.includes(f.tipo))

/**
 * "Entra em ...": onde o dinheiro cai (dinheiro no Caixa da loja, PIX na conta PIX, cartão no banco).
 * Interino: pela espécie da forma. O nome da conta de cada forma pede campo novo em formas_pagamento_caixa.
 */
export function entraEm(tipo: string): string {
  if (tipo === 'dinheiro') return 'Caixa da loja'
  if (tipo === 'pix') return 'Conta PIX'
  if (tipo === 'credito' || tipo === 'debito') return 'Banco'
  return 'Conta da forma'
}

export const centavos = (n: number) => Math.round(n * 100) / 100

/** numeric pode vir como texto do PostgREST. */
export function lerSimulacao(s: SimulacaoBaixa): SimulacaoBaixa {
  return {
    ...s,
    parcelas: (s.parcelas ?? []).map((p) => ({
      ...p,
      dias_atraso: num(p.dias_atraso),
      principal: num(p.principal),
      multa: num(p.multa),
      juros: num(p.juros),
      multa_dispensada: num(p.multa_dispensada),
      juros_dispensado: num(p.juros_dispensado),
      multa_paga: num(p.multa_paga),
      juros_pago: num(p.juros_pago),
      principal_pago: num(p.principal_pago),
      desconto: num(p.desconto),
      principal_depois: num(p.principal_depois),
      resta: num(p.resta),
    })),
    valor_parcelas: num(s.valor_parcelas),
    multa: num(s.multa),
    juros: num(s.juros),
    desconto: num(s.desconto),
    total_devido: num(s.total_devido),
    valor_pago: num(s.valor_pago),
    sobra: num(s.sobra),
    desconto_sobra: num(s.desconto_sobra),
    fica_em_aberto: num(s.fica_em_aberto),
  }
}

/** Total hoje da linha: principal + multa + juros que valem para esta baixa (com a dispensa, só o principal). */
export const totalDaParcela = (p: ParcelaSimulada) => centavos(p.principal + p.multa + p.juros)

/** O que a baixa leva desta parcela: multa e juros pagos mais o principal abatido. */
export const pagoNaParcela = (p: ParcelaSimulada) => centavos(p.multa_paga + p.juros_pago + p.principal_pago)

export interface ComoFica {
  /** Computador e tablet: "Quitada" ou "Paga R$ 186,44 · resta R$ 18,76". */
  rotulo: string
  /** Celular: "Quitada" ou "Resta R$ 18,76". */
  curto: string
  tom: TomSituacao
}

export function comoFica(p: ParcelaSimulada, reais: (n: number) => string): ComoFica {
  if (p.quitada) return { rotulo: 'Quitada', curto: 'Quitada', tom: 'positivo' }
  const paga = pagoNaParcela(p)
  const resta = reais(num(p.resta))
  return {
    rotulo: paga > 0 ? `Paga ${reais(paga)} · resta ${resta}` : `Nada pago · resta ${resta}`,
    curto: `Resta ${resta}`,
    tom: 'aviso',
  }
}

/** Multa e juros que a dispensa tirou da conta (aparece como nota abaixo do total). */
export const totalDispensado = (s: SimulacaoBaixa) => centavos(s.parcelas.reduce((t, p) => t + p.multa_dispensada + p.juros_dispensado, 0))

// ── URL: /host/financeiro/receber/<cliente>/baixa?p=<id>,<id> ───────────────────────────────

export const caminhoFicha = (clienteId: string) => `/host/financeiro/receber/${clienteId}`
export const caminhoBaixa = (clienteId: string, tituloIds: string[]) => `${caminhoFicha(clienteId)}/baixa?p=${tituloIds.join(',')}`
export const idsDaUrl = (p: string | null): string[] => [...new Set((p ?? '').split(',').map((x) => x.trim()).filter(Boolean))].sort()

// ── Formas (dividir o pagamento) ────────────────────────────────────────────────────────────

export interface LinhaForma {
  chave: string
  formaId: string
  /** O que está escrito no campo ("200,00"). */
  texto: string
  /** O operador mexeu no valor: a linha única deixa de acompanhar o valor pago. */
  editado: boolean
}

export interface ConferenciaFormas {
  /** Soma das linhas (null se alguma estiver vazia ou inválida). */
  soma: number | null
  /** A soma dá exatamente o valor pago e todas as linhas têm forma e valor maior que zero. */
  ok: boolean
  /** Positivo = falta; negativo = passa. */
  diferenca: number | null
}

export function conferirFormas(linhas: LinhaForma[], pago: number | null): ConferenciaFormas {
  if (pago == null) return { soma: null, ok: false, diferenca: null }
  if (pago === 0) return { soma: 0, ok: true, diferenca: 0 }
  const valores = linhas.map((l) => (l.formaId ? lerValor(l.texto) : null))
  if (linhas.length === 0 || valores.some((v) => v == null || v <= 0)) {
    const parcial = valores.reduce<number>((t, v) => t + (v ?? 0), 0)
    return { soma: null, ok: false, diferenca: centavos(pago - parcial) }
  }
  const soma = centavos(valores.reduce<number>((t, v) => t + (v ?? 0), 0))
  const diferenca = centavos(pago - soma)
  return { soma, ok: diferenca === 0, diferenca }
}

/** p_pagamentos do dar_baixa. */
export const pagamentosDaBaixa = (linhas: LinhaForma[], pago: number): { forma_id: string; valor: number }[] =>
  pago === 0 ? [] : linhas.map((l) => ({ forma_id: l.formaId, valor: lerValor(l.texto) ?? 0 }))

// ── Baixa em dobro: chave de idempotência e resultado incerto ───────────────────────────────

/** Chave nova por baixa aberta (uuid). // promover: igual à da H07. */
export function novoUuid(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/**
 * A baixa pode ter sido gravada mesmo com erro? Sim quando a resposta não chegou (sem_conexao, erro_servidor ou erro que
 * não é do contrato). Recusa de regra (saldo, senha, soma das formas...) garante que nada foi gravado.
 */
export function resultadoIncerto(e: unknown): boolean {
  // Sem importar ErroRpc em tempo de execução: este arquivo também roda no e2e (Node), onde o cliente do Supabase não existe.
  const codigo = e instanceof Error ? (e as { codigo?: unknown }).codigo : undefined
  if (typeof codigo !== 'string') return true // não é erro do contrato: nada garante que a baixa não foi gravada
  return codigo === 'sem_conexao' || codigo === 'erro_servidor'
}

/** Espera antes da segunda leitura (o servidor pode terminar a baixa depois que o gateway deu 504). Os testes zeram. */
export const esperas = { releitura: 4000 }

/** O que da parcela muda quando uma baixa é gravada, mesmo uma baixa só de multa e juros. */
export interface FotoParcela {
  titulo_id: string
  situacao: string
  pago: number
  multa: number
  juros: number
  total_hoje: number
}

export const fotografar = (parcelas: Parcela[]): FotoParcela[] =>
  parcelas.map((p) => ({ titulo_id: p.titulo_id, situacao: p.situacao, pago: p.pago, multa: p.multa, juros: p.juros, total_hoje: p.total_hoje }))

/**
 * Comparando as parcelas de antes com as de agora: alguma sumiu (quitada) ou mudou pago, multa, juros ou total de hoje?
 * Então houve baixa, mesmo sem a resposta. Uma baixa só de multa e juros (ex.: R$ 8,76) não muda pago nem situação, mas
 * zera multa e juros e muda o total de hoje: por isso os quatro campos.
 */
export function baixaApareceu(antes: FotoParcela[], depois: Parcela[]): boolean {
  return antes.some((a) => {
    const d = depois.find((x) => x.titulo_id === a.titulo_id)
    return (
      !d ||
      d.situacao !== 'aberto' ||
      centavos(d.pago) !== centavos(a.pago) ||
      centavos(d.multa) !== centavos(a.multa) ||
      centavos(d.juros) !== centavos(a.juros) ||
      centavos(d.total_hoje) !== centavos(a.total_hoje)
    )
  })
}

/** Quantos recibos o usuário tem na ficha (recibos_cliente). Baixa nova = um a mais, até a baixa só de encargos. */
export const contarRecibos = (recibos: ReciboLinha[], usuario: string) => recibos.filter((r) => r.usuario === usuario).length

/** O recibo mais novo do usuário (a lista vem do mais novo para o mais antigo). */
export const reciboMaisNovo = (recibos: ReciboLinha[], usuario: string): number | null => {
  const r = recibos.find((x) => x.usuario === usuario)
  return r ? Number(r.numero) : null
}

/** Desconto em % do total sem desconto, como o banco confere (desconto ÷ total devido sem desconto). Só para avisar. */
export function descontoPct(s: SimulacaoBaixa): number {
  const bruto = s.total_devido + s.desconto
  return bruto > 0 ? (s.desconto / bruto) * 100 : 0
}
