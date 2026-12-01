// Regras de tela da H22. O banco guarda só as opções de cada cartão (integracoes.configuracao, JSON sem segredos):
// certificado, senha, chave de API e token NUNCA são pedidos nem guardados aqui; entram no servidor por quem instala.
import type { NomeIcone } from '@/ui'

export type TipoIntegracao = 'central_fornecedor' | 'central_cliente' | 'pix' | 'contabilidade' | 'backup_nuvem' | 'mde'
export type SituacaoIntegracao = 'nao_configurada' | 'configurada' | 'erro' | 'aguardando'
export type Config = Record<string, string | number | boolean>

export interface Integracao {
  tipo: TipoIntegracao
  situacao: SituacaoIntegracao
  configuracao: Config
}

export interface ContaH22 {
  id: string
  nome: string
  tipo: 'caixa' | 'pix' | 'banco'
  ativa: boolean
}

export interface DefinicaoCartao {
  tipo: TipoIntegracao
  titulo: string
  icone: NomeIcone
  /** Cartão que ainda não existe de verdade: Configurar fica desligado. */
  aguarda?: string
}

export const CARTOES: DefinicaoCartao[] = [
  { tipo: 'central_fornecedor', titulo: 'Central do fornecedor', icone: 'caminhao' },
  { tipo: 'central_cliente', titulo: 'Central do cliente', icone: 'pessoas' },
  { tipo: 'pix', titulo: 'PIX', icone: 'moeda' },
  { tipo: 'contabilidade', titulo: 'Envio para a contabilidade', icone: 'doc' },
  { tipo: 'backup_nuvem', titulo: 'Backup na nuvem', icone: 'nuvem' },
  { tipo: 'mde', titulo: 'Notas fiscais (MD-e)', icone: 'nota', aguarda: 'Importação e manifestação das notas de compra' },
]

export const TIPOS_CHAVE_PIX = [
  { id: 'cnpj', rotulo: 'CNPJ' },
  { id: 'cpf', rotulo: 'CPF' },
  { id: 'email', rotulo: 'E-mail' },
  { id: 'telefone', rotulo: 'Telefone' },
  { id: 'aleatoria', rotulo: 'Chave aleatória' },
]

export const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

const dv = (d: string, pesos: number[]) => {
  const r = pesos.reduce((s, p, i) => s + Number(d[i]) * p, 0) % 11
  return r < 2 ? 0 : 11 - r
}
export function cnpjValido(v: string): boolean {
  const d = soDigitos(v)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  return dv(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dv(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13])
}
export function cpfValido(v: string): boolean {
  const d = soDigitos(v)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const calc = (n: number) => {
    const soma = Array.from({ length: n }, (_, i) => Number(d[i]) * (n + 1 - i)).reduce((a, b) => a + b, 0)
    const r = (soma * 10) % 11
    return r === 10 ? 0 : r
  }
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10])
}

export const emailValido = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())
export const horarioValido = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

/**
 * Chave PIX como vai para o banco, por tipo; null se não vale.
 * CPF e CNPJ só com dígitos; e-mail em minúsculas; telefone em E.164 (+55, DDD e celular de 9 dígitos);
 * chave aleatória com 36 caracteres (8-4-4-4-12, minúsculas, com hífens).
 */
export function normalizarChavePix(tipo: string, chave: string): string | null {
  const c = chave.trim()
  switch (tipo) {
    case 'cnpj':
      return cnpjValido(c) ? soDigitos(c) : null
    case 'cpf':
      return cpfValido(c) ? soDigitos(c) : null
    case 'email': {
      const e = c.toLowerCase()
      return emailValido(e) && e.length <= 77 ? e : null
    }
    case 'telefone': {
      let d = soDigitos(c)
      // Com +55 (ou 55 na frente de 12 ou 13 dígitos) o país já vem; senão são só DDD e número.
      if ((c.startsWith('+') && d.startsWith('55')) || ((d.length === 12 || d.length === 13) && d.startsWith('55'))) d = d.slice(2)
      // DDD de 11 a 99 e celular de 9 dígitos (o 9 na frente).
      return /^[1-9][1-9]9\d{8}$/.test(d) ? `+55${d}` : null
    }
    case 'aleatoria': {
      const h = c.toLowerCase().replace(/-/g, '')
      return /^[0-9a-f]{32}$/.test(h) && (c.length === 32 || c.length === 36) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : null
    }
    default:
      return null
  }
}

export const chavePixValida = (tipo: string, chave: string) => normalizarChavePix(tipo, chave) !== null

/** Contas que podem receber PIX: ativas e que não são o caixa da loja. */
export const contasQueRecebemPix = (contas: ContaH22[]) => contas.filter((c) => c.ativa && c.tipo !== 'caixa')

// ---------------------------------------------------------------- Situação do cartão

export const TEXTO_SITUACAO: Record<SituacaoIntegracao, string> = {
  configurada: 'Configurada',
  nao_configurada: 'Falta configurar',
  erro: 'Com erro',
  aguardando: 'Aguarda integração fiscal',
}
export const TOM_SITUACAO: Record<SituacaoIntegracao, 'positivo' | 'aviso' | 'erro' | 'apagado'> = {
  configurada: 'positivo',
  nao_configurada: 'aviso',
  erro: 'erro',
  aguardando: 'apagado',
}

// ---------------------------------------------------------------- Formulários (um por cartão)

export interface FormIntegracao {
  email: string
  pedido_automatico: boolean
  mostra_compras: boolean
  mostra_credito: boolean
  tipo_chave: string
  chave: string
  conta_id: string
  dia: string
  horario: string
  copias: string
}

export const formVazio = (): FormIntegracao => ({
  email: '',
  pedido_automatico: false,
  mostra_compras: true,
  mostra_credito: true,
  tipo_chave: 'cnpj',
  chave: '',
  conta_id: '',
  dia: '5',
  horario: '03:00',
  copias: '7',
})

const txt = (v: unknown) => (typeof v === 'string' ? v : '')

/** Lê a configuração gravada (campos ausentes ficam no padrão do formulário). */
export function formDe(tipo: TipoIntegracao, c: Config): FormIntegracao {
  const f = formVazio()
  switch (tipo) {
    case 'central_fornecedor':
      return { ...f, email: txt(c.email_pedidos), pedido_automatico: c.pedido_automatico_minimo === true }
    case 'central_cliente':
      return { ...f, mostra_compras: c.mostra_compras === undefined ? f.mostra_compras : c.mostra_compras === true, mostra_credito: c.mostra_credito === undefined ? f.mostra_credito : c.mostra_credito === true }
    case 'pix':
      return { ...f, tipo_chave: txt(c.tipo_chave) || f.tipo_chave, chave: txt(c.chave), conta_id: txt(c.conta_id) }
    case 'contabilidade':
      return { ...f, email: txt(c.email), dia: c.dia != null ? String(c.dia) : f.dia }
    case 'backup_nuvem':
      return { ...f, horario: txt(c.horario) || f.horario, copias: c.copias != null ? String(c.copias) : f.copias }
    default:
      return f
  }
}

export type ErrosForm = Partial<Record<keyof FormIntegracao, string>>

export function validar(tipo: TipoIntegracao, f: FormIntegracao, contas: ContaH22[]): ErrosForm {
  const e: ErrosForm = {}
  switch (tipo) {
    case 'central_fornecedor':
      if (f.email.trim() && !emailValido(f.email)) e.email = 'E-mail inválido'
      else if (!f.email.trim()) e.email = 'Informe o e-mail que recebe os pedidos'
      break
    case 'pix':
      if (!f.chave.trim()) e.chave = 'Informe a chave PIX'
      else if (!chavePixValida(f.tipo_chave, f.chave)) e.chave = `Chave PIX inválida para o tipo ${TIPOS_CHAVE_PIX.find((t) => t.id === f.tipo_chave)?.rotulo ?? ''}`.trim()
      if (!f.conta_id) e.conta_id = 'Escolha a conta que recebe o PIX'
      else if (!contasQueRecebemPix(contas).some((c) => c.id === f.conta_id)) e.conta_id = 'Escolha uma conta ativa que receba PIX'
      break
    case 'contabilidade': {
      if (!f.email.trim()) e.email = 'Informe o e-mail do contador'
      else if (!emailValido(f.email)) e.email = 'E-mail inválido'
      const dia = Number(f.dia)
      if (!/^\d{1,2}$/.test(f.dia.trim()) || dia < 1 || dia > 28) e.dia = 'De 1 a 28'
      break
    }
    case 'backup_nuvem': {
      if (!horarioValido(f.horario)) e.horario = 'Horário no formato 03:00'
      const n = Number(f.copias)
      if (!/^\d{1,2}$/.test(f.copias.trim()) || n < 1 || n > 30) e.copias = 'De 1 a 30 cópias'
      break
    }
    default:
      break
  }
  return e
}

/** O que vai em p_configuracao. Só opções: nunca senha, chave de API ou certificado. */
export function montarConfig(tipo: TipoIntegracao, f: FormIntegracao): Config {
  switch (tipo) {
    case 'central_fornecedor':
      return { email_pedidos: f.email.trim(), pedido_automatico_minimo: f.pedido_automatico }
    case 'central_cliente':
      return { mostra_compras: f.mostra_compras, mostra_credito: f.mostra_credito }
    case 'pix':
      return { tipo_chave: f.tipo_chave, chave: normalizarChavePix(f.tipo_chave, f.chave) ?? f.chave.trim(), conta_id: f.conta_id }
    case 'contabilidade':
      return { email: f.email.trim(), dia: Number(f.dia) }
    case 'backup_nuvem':
      return { horario: f.horario, copias: Number(f.copias) }
    default:
      return {}
  }
}

/** Situação que o banco vai dar (salvar_integracao): vazio = não configurada; mde fica aguardando. */
export function situacaoEsperada(tipo: TipoIntegracao, c: Config): SituacaoIntegracao {
  if (tipo === 'mde') return 'aguardando'
  return Object.keys(c).length === 0 ? 'nao_configurada' : 'configurada'
}

// ---------------------------------------------------------------- Linhas do cartão

export interface LinhaResumo {
  rotulo: string
  valor: string
  /** "a informar": cinza. */
  apagado?: boolean
}

const A_INFORMAR = 'a informar'
const ligado = (v: unknown) => (v === true ? 'Ligado' : 'Desligado')

export function linhasDoCartao(i: Integracao, contas: ContaH22[], ultimaCopia: string | null, agora: string): LinhaResumo[] {
  const c = i.configuracao
  const linha = (rotulo: string, valor: unknown, formatar?: (v: string) => string): LinhaResumo => {
    const t = valor == null || valor === '' ? '' : String(valor)
    return t ? { rotulo, valor: formatar ? formatar(t) : t } : { rotulo, valor: A_INFORMAR, apagado: true }
  }
  switch (i.tipo) {
    case 'central_fornecedor':
      return [linha('E-mail de pedidos', c.email_pedidos), { rotulo: 'Pedido automático no mínimo', valor: ligado(c.pedido_automatico_minimo) }]
    case 'central_cliente':
      return [
        { rotulo: 'Mostra as compras', valor: ligado(c.mostra_compras) },
        { rotulo: 'Mostra o crédito disponível', valor: ligado(c.mostra_credito) },
      ]
    case 'pix':
      return [
        linha('Tipo de chave', c.tipo_chave, (v) => TIPOS_CHAVE_PIX.find((t) => t.id === v)?.rotulo ?? v),
        linha('Conta', c.conta_id, (v) => {
          const conta = contas.find((x) => x.id === v)
          if (!conta) return A_INFORMAR
          return contasQueRecebemPix(contas).some((x) => x.id === v) ? conta.nome : `${conta.nome} (conta inválida)`
        }),
      ]
    case 'contabilidade':
      return [linha('E-mail do contador', c.email), linha('Dia do envio', c.dia, (v) => `${v} de cada mês`)]
    case 'backup_nuvem':
      return [
        linha('Horário', c.horario),
        linha('Cópias guardadas', c.copias),
        ultimaCopia ? { rotulo: 'Última cópia', valor: quandoCurto(ultimaCopia, agora) } : { rotulo: 'Última cópia', valor: 'nenhuma ainda', apagado: true },
      ]
    default:
      return []
  }
}

const FUSO = 'America/Recife'
function partes(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return { ano: p.year, mes: p.month, dia: p.day, hm: `${p.hour}:${p.minute}`, data: `${p.year}-${p.month}-${p.day}` }
}
const anterior = (data: string) => new Date(Date.UTC(Number(data.slice(0, 4)), Number(data.slice(5, 7)) - 1, Number(data.slice(8, 10)) - 1)).toISOString().slice(0, 10)

/** "hoje 03:00", "ontem 03:00", "28/11 03:00" (hora do servidor, fuso da loja). */
export function quandoCurto(iso: string, agora: string): string {
  const p = partes(iso)
  const a = partes(agora)
  if (!p || !a) return ''
  if (p.data === a.data) return `hoje ${p.hm}`
  if (p.data === anterior(a.data)) return `ontem ${p.hm}`
  return p.ano === a.ano ? `${p.dia}/${p.mes} ${p.hm}` : `${p.dia}/${p.mes}/${p.ano}`
}

// ---------------------------------------------------------------- O que falta de terceiros

export interface PendenciaTerceiro {
  id: string
  titulo: string
  /** Quem precisa entregar. */
  quem: string
  /** O que falta. */
  falta: string
  /** Onde isso entra (nunca no navegador). */
  onde: string
  /** Tela do HOST onde já se acompanha (caminho dentro do /host). */
  tela?: { rotulo: string; caminho: string }
}

export const PENDENCIAS_TERCEIROS: PendenciaTerceiro[] = [
  {
    id: 'nfce',
    titulo: 'NFC-e (SEFAZ-PE e SEFAZ-BA)',
    quem: 'Cliente e contador',
    falta: 'Certificado digital A1 de cada CNPJ e o CSC (com o id) de homologação e de produção',
    onde: 'Armazenados no servidor (arquivo privado e variável de ambiente), enviados pela tela Fiscal',
    tela: { rotulo: 'Abrir Fiscal', caminho: 'fiscal' },
  },
  {
    id: 'pix',
    titulo: 'PIX com QR Code',
    quem: 'Cliente (banco ou provedor de pagamento)',
    falta: 'Credenciais da API PIX (identificador e segredo do aplicativo) e o certificado da conta, se o banco exigir',
    onde: 'Variáveis de ambiente do servidor. Aqui só ficam o tipo e a chave PIX e a conta',
  },
  {
    id: 'tef',
    titulo: 'TEF e maquininha',
    quem: 'Cliente (credenciadora)',
    falta: 'Escolha da credenciadora e homologação do TEF com ela',
    onde: 'Aplicativo instalado no caixa (dispositivos); nada é guardado no navegador',
  },
  {
    id: 'whatsapp',
    titulo: 'WhatsApp',
    quem: 'Cliente',
    falta: 'Envio automático está fora do escopo: o sistema abre o wa.me com a mensagem pronta. Enviar sozinho exigiria a conta da API oficial do WhatsApp Business',
    onde: 'Pedido do site e cupom. Não há nada a configurar nesta tela',
  },
  {
    id: 'backup',
    titulo: 'Backup na nuvem',
    quem: 'Cliente e quem instala o servidor',
    falta: 'Conta do provedor de armazenamento (destino das cópias) e a rotina do servidor que gera o arquivo sem as senhas',
    onde: 'Servidor. Aqui só ficam o horário e quantas cópias guardar',
  },
]
