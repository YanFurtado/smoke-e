// Regras de apresentação e validação da H05. O banco valida de novo em salvar_cliente (0500_clientes.sql);
// aqui é para o erro aparecer no campo antes de ir ao servidor. Nenhum saldo, limite ou prazo é calculado aqui.
import type { FichaCliente } from '@/lib/rpc'
import {
  CAMPO_DO_ERRO as CAMPO_DO_ERRO_F2,
  cnpjValido,
  cpfValido,
  dataParaIso,
  mascaraData,
  mascaraDocumento,
  mascaraTelefone,
  soDigitos,
} from '@/apps/caixa/clientes/D14/formato'
import { dataISO } from '@/apps/caixa/clientes/D15/formato'

export interface FormularioCliente {
  nome: string
  documento: string
  nascimento: string
  telefone: string
  email: string
  cidade: string
  uf: string
  aceitaOfertas: boolean
  sempreVip: boolean
  bloqueado: boolean
  observacao: string
}

export type CampoCliente = 'nome' | 'documento' | 'nascimento' | 'telefone' | 'email'
export type ErrosCliente = Partial<Record<CampoCliente, string>>

export const FORMULARIO_NOVO: FormularioCliente = {
  nome: '',
  documento: '',
  nascimento: '',
  telefone: '',
  email: '',
  cidade: '',
  uf: 'BA',
  aceitaOfertas: false,
  sempreVip: false,
  bloqueado: false,
  observacao: '',
}

/** Do que o banco devolveu (ficha_cliente) para os campos da tela, já com máscara. */
export function deFicha(f: FichaCliente): FormularioCliente {
  return {
    nome: f.nome,
    documento: mascaraDocumento(f.documento ?? ''),
    nascimento: f.nascimento ? dataISO(f.nascimento) : '',
    telefone: mascaraTelefone(f.telefone ?? ''),
    email: f.email ?? '',
    cidade: f.cidade ?? '',
    uf: f.uf ?? '',
    aceitaOfertas: f.aceita_ofertas,
    sempreVip: f.sempre_vip,
    bloqueado: f.bloqueado,
    observacao: f.observacao ?? '',
  }
}

/** Há alteração não salva? (compara só o que a pessoa digita; espaços nas pontas não contam.) */
export function mudou(a: FormularioCliente, b: FormularioCliente): boolean {
  const t = (x: string) => x.trim()
  return (
    t(a.nome) !== t(b.nome) ||
    soDigitos(a.documento) !== soDigitos(b.documento) ||
    t(a.nascimento) !== t(b.nascimento) ||
    soDigitos(a.telefone) !== soDigitos(b.telefone) ||
    t(a.email) !== t(b.email) ||
    t(a.cidade) !== t(b.cidade) ||
    a.uf !== b.uf ||
    a.aceitaOfertas !== b.aceitaOfertas ||
    a.sempreVip !== b.sempreVip ||
    a.bloqueado !== b.bloqueado ||
    t(a.observacao) !== t(b.observacao)
  )
}

/** Instante do servidor → 'AAAA-MM-DD' no fuso da loja (a "hoje" da validação do nascimento). */
export function dataDeHoje(agoraIso: string | null): string | null {
  if (!agoraIso) return null
  const d = new Date(agoraIso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/**
 * Validações da especificação (Editar cliente): nome; CPF 11 / CNPJ 14 com os dígitos conferidos; documento ou telefone
 * com DDD; e-mail válido; nascimento como data real no passado (hoje = o do servidor). "Nome sem repetir" e
 * "documento sem repetir" só o banco sabe: vêm como recusa do salvar_cliente e caem no campo certo.
 */
export function validar(f: FormularioCliente, hoje: string | null): ErrosCliente {
  const erros: ErrosCliente = {}
  const doc = soDigitos(f.documento)
  const tel = soDigitos(f.telefone)
  if (!f.nome.trim()) erros.nome = 'Informe o nome'
  if (doc.length === 11) {
    if (!cpfValido(doc)) erros.documento = 'CPF com dígito errado'
  } else if (doc.length === 14) {
    if (!cnpjValido(doc)) erros.documento = 'CNPJ com dígito errado'
  } else if (doc.length > 0) {
    erros.documento = 'CPF com 11 ou CNPJ com 14 dígitos'
  }
  if (tel.length > 0 && tel.length !== 10 && tel.length !== 11) erros.telefone = 'Telefone com DDD'
  if (!doc && !tel) erros.documento = 'Informe o documento ou o telefone com DDD'
  if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) erros.email = 'E-mail inválido'
  if (f.nascimento.trim()) {
    const iso = dataParaIso(f.nascimento)
    if (!iso) erros.nascimento = 'Data no formato dd/mm/aaaa'
    else if (hoje && iso >= hoje) erros.nascimento = 'O nascimento precisa ser uma data no passado'
  }
  return erros
}

/** Campo de cada recusa do banco (codigo do ErroRpc). */
export const CAMPO_DO_ERRO: Record<string, CampoCliente> = { ...CAMPO_DO_ERRO_F2, nome_repetido: 'nome' }

/** p_dados de salvar_cliente: todos os campos, sempre (o banco troca o que vier). */
export function paraDados(f: FormularioCliente): Record<string, string | boolean> {
  return {
    nome: f.nome.trim(),
    documento: soDigitos(f.documento),
    nascimento: f.nascimento.trim() ? (dataParaIso(f.nascimento) ?? '') : '',
    telefone: soDigitos(f.telefone),
    email: f.email.trim(),
    cidade: f.cidade.trim(),
    uf: f.uf,
    aceita_ofertas: f.aceitaOfertas,
    sempre_vip: f.sempreVip,
    bloqueado: f.bloqueado,
    observacao: f.observacao.trim(),
  }
}

export { mascaraData, mascaraDocumento, mascaraTelefone, soDigitos }

export const ORIGEM_CREDITO: Record<string, string> = {
  sobra_troca: 'Sobra de troca',
  devolucao: 'Devolução em crédito',
  estorno_cancelamento: 'Estorno de venda cancelada',
  lancamento_caixa: 'Lançamento no caixa',
  ajuste_host: 'Ajuste no HOST',
  uso_pagamento: 'Uso no pagamento',
}

export const MOTIVOS_EXCLUSAO: { id: string; rotulo: string }[] = [
  { id: 'cadastro_duplicado', rotulo: 'Cadastro duplicado' },
  { id: 'cliente_pediu', rotulo: 'Cliente pediu a exclusão' },
  { id: 'cadastro_erro', rotulo: 'Cadastro com erro' },
  { id: 'outro', rotulo: 'Outro' },
]

export interface SituacaoParcela {
  rotulo: string
  tom: 'positivo' | 'erro' | 'apagado'
}

/** Situação da parcela na lista: paga, vencida (aberta com atraso), em aberto ou de venda cancelada. */
export function situacaoDaParcela(p: { situacao: string; dias_atraso: number; venda_cancelada: boolean }): SituacaoParcela {
  if (p.venda_cancelada) return { rotulo: 'Venda cancelada', tom: 'apagado' }
  if (p.situacao === 'quitado') return { rotulo: 'Paga', tom: 'positivo' }
  if (p.situacao === 'aberto') return p.dias_atraso > 0 ? { rotulo: 'Vencida', tom: 'erro' } : { rotulo: 'Em aberto', tom: 'positivo' }
  return { rotulo: p.situacao, tom: 'apagado' }
}

/** "DAV 004433" ou "NFC-e 000.331". */
export function rotuloVenda(tipo: string, numero: number | null): string {
  if (numero == null) return tipo === 'nfce' ? 'NFC-e' : 'DAV'
  const p = String(numero).padStart(6, '0')
  return tipo === 'nfce' ? `NFC-e ${p.slice(0, 3)}.${p.slice(3)}` : `DAV ${p}`
}

/** Valor digitado ("1.234,56" ou "50") → número com até duas casas; vazio ou ruim → null. */
export function lerValor(texto: string): number | null {
  const limpo = texto.trim().replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d{1,2})?$/.test(limpo) ? Number(limpo) : null
}

export const CAMINHO_LISTA = '/host/clientes'
export const voltarParaLista = (id?: string | null) => (id && id !== 'novo' ? `${CAMINHO_LISTA}?c=${encodeURIComponent(id)}` : CAMINHO_LISTA)
