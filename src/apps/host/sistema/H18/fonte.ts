// Onde a H18 lê e grava. Real: lojas, configuracoes, backups e integracoes (RLS) e as RPCs salvar_empresa,
// salvar_configuracoes e fazer_backup. Testes e vitrine trocam por memória com usarFonteH18().
import { fazerBackup, paraErroRpc, salvarConfiguracoes, salvarEmpresa } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { FonteAutorizacao } from '@/lib/sessao'
import { aplicarEquipamentosDaLoja, imprimir, listarImpressorasDoWindows, montarTesteImpressora, type ResultadoImpressao } from '@/lib/dispositivos'

export type Regime = 'simples_nacional' | 'simples_excesso' | 'normal'

export interface EmpresaH18 {
  razao_social: string | null
  nome_fantasia: string
  cnpj: string | null
  ie: string | null
  regime: Regime
  tabela_ibpt: string | null
}

export interface ConfigH18 {
  fechamento_cego: boolean
  fundo_troco_sugerido: number
  desconto_max_sem_senha: number
  cancelar_item_pede_senha: boolean
  cancelar_cupom_pede_senha: boolean
  importar_dav_ao_finalizar: boolean
  venda_prazo_ligada: boolean
  prazo_vencimento_dias: number
  prazo_max_parcelas: number
  multa_pct: number
  juros_mes_pct: number
  impressora_cupom: string | null
  impressora_danfe: string | null
  gaveta: string | null
}

export interface BackupH18 {
  /** Última cópia baixada (null: nunca, ou sem backup.fazer para ler). */
  ultimo: { criado_em: string; por: string | null } | null
  /** Backup na nuvem (configurado em Integrações). */
  nuvem: { horario: string | null; copias: number | null; situacao: string } | null
}

export interface DadosH18 {
  empresa: EmpresaH18
  config: ConfigH18
  backup: BackupH18
}

export type PapelTeste = 'cupom' | 'danfe'

export interface FonteH18 {
  carregar(lojaId: string): Promise<DadosH18>
  salvarEmpresa(lojaId: string, dados: Partial<EmpresaH18>, token: string | null): Promise<void>
  salvarConfig(lojaId: string, dados: Partial<ConfigH18>, token: string | null): Promise<void>
  fazerBackup(): Promise<void>
  /** Impressoras do Windows (só no app instalado; no navegador, lista vazia). */
  impressoras(): Promise<string[]>
  /** Página de teste na impressora digitada (ainda não salva). */
  imprimirTeste(papel: PapelTeste, equipamentos: Pick<ConfigH18, 'impressora_cupom' | 'impressora_danfe' | 'gaveta'>, gravados: Pick<ConfigH18, 'impressora_cupom' | 'impressora_danfe' | 'gaveta'>, horaServidor?: string): Promise<ResultadoImpressao>
  autorizacao?: FonteAutorizacao
}

type Consulta = PromiseLike<{ data: unknown; error: unknown }>
type Filtro = { eq: (c: string, v: string) => Filtro & Consulta; order: (c: string, o?: object) => Filtro & Consulta; limit: (n: number) => Consulta; maybeSingle: () => Consulta }
interface Db {
  from: (t: string) => { select: (c: string) => Filtro }
}

async function uma<T>(c: Consulta): Promise<T | null> {
  const { data, error } = await c
  if (error) throw paraErroRpc(error)
  return (data ?? null) as T | null
}

const num = (v: unknown) => Number(v)

export const fonteReal: FonteH18 = {
  async carregar(lojaId) {
    const db = supabase as unknown as Db
    const [loja, cfg] = await Promise.all([
      uma<EmpresaH18>(db.from('lojas').select('razao_social,nome_fantasia,cnpj,ie,regime,tabela_ibpt').eq('id', lojaId).maybeSingle()),
      uma<ConfigH18>(
        db
          .from('configuracoes')
          .select('fechamento_cego,fundo_troco_sugerido,desconto_max_sem_senha,cancelar_item_pede_senha,cancelar_cupom_pede_senha,importar_dav_ao_finalizar,venda_prazo_ligada,prazo_vencimento_dias,prazo_max_parcelas,multa_pct,juros_mes_pct,impressora_cupom,impressora_danfe,gaveta')
          .eq('loja_id', lojaId)
          .maybeSingle(),
      ),
    ])
    if (!loja || !cfg) throw paraErroRpc(new Error('Loja sem configuração'))
    // Backup: só quem tem backup.fazer lê (RLS); falha aqui não impede a tela.
    let ultimo: BackupH18['ultimo'] = null
    let nuvem: BackupH18['nuvem'] = null
    try {
      const b = await uma<{ criado_em: string; criado_por: string | null }[]>(
        db.from('backups').select('criado_em,criado_por').eq('situacao', 'concluido').order('criado_em', { ascending: false }).limit(1),
      )
      if (b && b[0]) {
        const u = b[0].criado_por ? await uma<{ nome: string }>(db.from('usuarios').select('nome').eq('id', b[0].criado_por).maybeSingle()) : null
        ultimo = { criado_em: b[0].criado_em, por: u?.nome ?? null }
      }
    } catch {
      ultimo = null
    }
    try {
      const i = await uma<{ configuracao: Record<string, unknown>; situacao: string }>(
        db.from('integracoes').select('configuracao,situacao').eq('loja_id', lojaId).eq('tipo', 'backup_nuvem').maybeSingle(),
      )
      if (i) nuvem = { horario: (i.configuracao?.horario as string) ?? null, copias: i.configuracao?.copias != null ? Number(i.configuracao.copias) : null, situacao: i.situacao }
    } catch {
      nuvem = null
    }
    return {
      empresa: loja,
      config: {
        ...cfg,
        fundo_troco_sugerido: num(cfg.fundo_troco_sugerido),
        desconto_max_sem_senha: num(cfg.desconto_max_sem_senha),
        multa_pct: num(cfg.multa_pct),
        juros_mes_pct: num(cfg.juros_mes_pct),
      },
      backup: { ultimo, nuvem },
    }
  },
  async salvarEmpresa(lojaId, dados, token) {
    await salvarEmpresa({ p_loja_id: lojaId, p_dados: dados as never, ...(token ? { p_token: token } : {}) })
  },
  async salvarConfig(lojaId, dados, token) {
    await salvarConfiguracoes({ p_loja_id: lojaId, p_config: dados as never, ...(token ? { p_token: token } : {}) })
  },
  async fazerBackup() {
    await fazerBackup()
  },
  async impressoras() {
    try {
      return await listarImpressorasDoWindows()
    } catch {
      return []
    }
  },
  async imprimirTeste(papel, equipamentos, gravados, horaServidor) {
    // Testa o que está digitado, sem salvar: aplica, imprime e volta ao que está gravado na loja.
    aplicarEquipamentosDaLoja(equipamentos)
    try {
      return await imprimir(montarTesteImpressora({ horaServidor }), { papel })
    } finally {
      aplicarEquipamentosDaLoja(gravados)
    }
  },
}

let atual: FonteH18 = fonteReal
export const fonteH18 = (): FonteH18 => atual
export function usarFonteH18(f?: FonteH18) {
  atual = f ?? fonteReal
}
