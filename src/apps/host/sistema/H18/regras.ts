// Regras de tela da H18 (as de verdade estão em salvar_empresa e salvar_configuracoes). Um só Salvar alterações:
// o formulário inteiro é um rascunho; ao salvar, cada seção manda só o que mudou e o erro volta para a seção.
import type { ConfigH18, DadosH18, EmpresaH18, Regime } from './fonte'

export const REGIMES: { id: Regime; rotulo: string }[] = [
  { id: 'simples_nacional', rotulo: 'Simples Nacional' },
  { id: 'simples_excesso', rotulo: 'Simples Nacional, excesso de sublimite' },
  { id: 'normal', rotulo: 'Regime normal' },
]

export const GAVETAS = [
  { id: 'pino2', rotulo: 'Na impressora do cupom (pino 2)' },
  { id: 'pino5', rotulo: 'Na impressora do cupom (pino 5)' },
  { id: 'nenhuma', rotulo: 'Sem gaveta' },
]

export function soDigitos(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '')
}

/** Dígitos verificadores do CNPJ (mesma conta de interno.cnpj_valido). */
export function cnpjValido(cnpj: string): boolean {
  const d = soDigitos(cnpj)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = pesos.reduce((s, p, i) => s + Number(d[i]) * p, 0)
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13])
}

export function mascaraCnpj(s: string): string {
  const d = soDigitos(s).slice(0, 14)
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

/** Rascunho do formulário: números como foram digitados ("150,00"). */
export interface Form {
  razao_social: string
  nome_fantasia: string
  cnpj: string
  ie: string
  regime: Regime
  fechamento_cego: boolean
  fundo_troco: string
  desconto_max: string
  cancelar_pede_senha: boolean
  importar_dav: boolean
  venda_prazo: boolean
  vencimento: string
  parcelas: number
  multa: string
  juros: string
  impressora_cupom: string
  impressora_danfe: string
  gaveta: string
}

const dec = (n: number, casas = 2) => n.toFixed(casas).replace('.', ',')
const semZeros = (n: number) => String(Number(n)).replace('.', ',')

export function formDe(d: DadosH18): Form {
  const e = d.empresa
  const c = d.config
  return {
    razao_social: e.razao_social ?? '',
    nome_fantasia: e.nome_fantasia ?? '',
    cnpj: e.cnpj ? mascaraCnpj(e.cnpj) : '',
    ie: e.ie ?? '',
    regime: e.regime,
    fechamento_cego: c.fechamento_cego,
    fundo_troco: dec(c.fundo_troco_sugerido),
    desconto_max: semZeros(c.desconto_max_sem_senha),
    cancelar_pede_senha: c.cancelar_item_pede_senha || c.cancelar_cupom_pede_senha,
    importar_dav: c.importar_dav_ao_finalizar,
    venda_prazo: c.venda_prazo_ligada,
    vencimento: String(c.prazo_vencimento_dias),
    parcelas: c.prazo_max_parcelas,
    multa: semZeros(c.multa_pct),
    juros: semZeros(c.juros_mes_pct),
    impressora_cupom: c.impressora_cupom ?? '',
    impressora_danfe: c.impressora_danfe ?? '',
    gaveta: c.gaveta || 'pino2',
  }
}

export function lerNumero(t: string): number | null {
  const s = t.trim().replace(/\./g, (m, i, all: string) => (all.includes(',') ? '' : m)).replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Number(s)
}

export type Secao = 'empresa' | 'regras' | 'equipamentos'
export type CampoErro = keyof Form | 'geral'
export type Erros = Partial<Record<Secao, Partial<Record<CampoErro, string>>>>

export function validar(f: Form): Erros {
  const e: Erros = {}
  const por = (s: Secao, c: CampoErro, m: string) => ((e[s] ??= {})[c] = m)
  if (!f.nome_fantasia.trim()) por('empresa', 'nome_fantasia', 'Informe o nome fantasia (sai no cupom e nos relatórios)')
  if (f.cnpj.trim() && !cnpjValido(f.cnpj)) por('empresa', 'cnpj', 'CNPJ inválido')
  const fundo = lerNumero(f.fundo_troco)
  if (fundo == null) por('regras', 'fundo_troco', 'Valor em reais, ex.: 150,00')
  const desc = lerNumero(f.desconto_max)
  if (desc == null || desc > 100) por('regras', 'desconto_max', 'De 0 a 100%')
  const venc = Number(f.vencimento)
  if (!/^\d+$/.test(f.vencimento.trim()) || venc < 1 || venc > 120) por('regras', 'vencimento', 'De 1 a 120 dias')
  const multa = lerNumero(f.multa)
  if (multa == null || multa > 2) por('regras', 'multa', 'Máximo 2%')
  const juros = lerNumero(f.juros)
  if (juros == null || juros > 10) por('regras', 'juros', 'Máximo 10% ao mês')
  return e
}

export function temErro(e: Erros): boolean {
  return Object.values(e).some((s) => s && Object.values(s).some(Boolean))
}

/** O que mudou na Empresa (para salvar_empresa). */
export function mudancasEmpresa(f: Form, d: EmpresaH18): Partial<EmpresaH18> {
  const r: Partial<EmpresaH18> = {}
  if (f.razao_social.trim() !== (d.razao_social ?? '')) r.razao_social = f.razao_social.trim() || null
  if (f.nome_fantasia.trim() !== (d.nome_fantasia ?? '')) r.nome_fantasia = f.nome_fantasia.trim()
  if (soDigitos(f.cnpj) !== soDigitos(d.cnpj)) r.cnpj = soDigitos(f.cnpj) || null
  if (f.ie.trim() !== (d.ie ?? '')) r.ie = f.ie.trim() || null
  if (f.regime !== d.regime) r.regime = f.regime
  return r
}

/** O que mudou em Regras do caixa e Equipamentos (para salvar_configuracoes). */
export function mudancasConfig(f: Form, c: ConfigH18): { regras: Partial<ConfigH18>; equipamentos: Partial<ConfigH18> } {
  const regras: Partial<ConfigH18> = {}
  const equipamentos: Partial<ConfigH18> = {}
  const set = <K extends keyof ConfigH18>(alvo: Partial<ConfigH18>, k: K, v: ConfigH18[K]) => {
    if (v !== c[k]) alvo[k] = v
  }
  set(regras, 'fechamento_cego', f.fechamento_cego)
  const fundo = lerNumero(f.fundo_troco)
  if (fundo != null) set(regras, 'fundo_troco_sugerido', fundo)
  const desc = lerNumero(f.desconto_max)
  if (desc != null) set(regras, 'desconto_max_sem_senha', desc)
  // Um interruptor só na tela ("Cancelar item ou cupom pede senha") para as duas colunas.
  set(regras, 'cancelar_item_pede_senha', f.cancelar_pede_senha)
  set(regras, 'cancelar_cupom_pede_senha', f.cancelar_pede_senha)
  set(regras, 'importar_dav_ao_finalizar', f.importar_dav)
  set(regras, 'venda_prazo_ligada', f.venda_prazo)
  if (/^\d+$/.test(f.vencimento.trim())) set(regras, 'prazo_vencimento_dias', Number(f.vencimento))
  set(regras, 'prazo_max_parcelas', f.parcelas)
  const multa = lerNumero(f.multa)
  if (multa != null) set(regras, 'multa_pct', multa)
  const juros = lerNumero(f.juros)
  if (juros != null) set(regras, 'juros_mes_pct', juros)
  set(equipamentos, 'impressora_cupom', f.impressora_cupom.trim() || null)
  set(equipamentos, 'impressora_danfe', f.impressora_danfe.trim() || null)
  set(equipamentos, 'gaveta', f.gaveta || null)
  return { regras, equipamentos }
}

export function qtdMudancas(f: Form, d: DadosH18): number {
  const m = mudancasConfig(f, d.config)
  const regras = { ...m.regras }
  if ('cancelar_cupom_pede_senha' in regras && 'cancelar_item_pede_senha' in regras) delete regras.cancelar_cupom_pede_senha
  return Object.keys(mudancasEmpresa(f, d.empresa)).length + Object.keys(regras).length + Object.keys(m.equipamentos).length
}

/** Erro do banco → seção e campo. */
export function ondeFica(codigo: string, alvo: 'empresa' | 'config'): [Secao, CampoErro] {
  if (alvo === 'empresa') return codigo === 'cnpj_invalido' ? ['empresa', 'cnpj'] : ['empresa', 'geral']
  return ['regras', 'geral']
}
