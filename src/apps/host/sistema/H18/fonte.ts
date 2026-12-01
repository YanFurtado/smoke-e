// Onde a H18 lê e grava. Real: lojas, configuracoes, backups e integracoes (RLS) e as RPCs salvar_empresa,
// salvar_configuracoes e fazer_backup. Testes e vitrine trocam por memória com usarFonteH18().
import { chamar, ErroRpc, fazerBackup, paraErroRpc, salvarConfiguracoes, salvarEmpresa } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { agoraServidor, type FonteAutorizacao } from '@/lib/sessao'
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

/** O arquivo da cópia de segurança (sem as senhas), pronto para baixar. */
export interface ArquivoBackup {
  nome: string
  dados: Uint8Array
  tipo: string
}

export interface FonteH18 {
  carregar(lojaId: string): Promise<DadosH18>
  salvarEmpresa(lojaId: string, dados: Partial<EmpresaH18>, token: string | null): Promise<void>
  salvarConfig(lojaId: string, dados: Partial<ConfigH18>, token: string | null): Promise<void>
  /** Gera a cópia (RPC fazer_backup, com o token de quem autorizou, se pedir) e devolve o arquivo para baixar. */
  fazerBackup(token: string | null): Promise<ArquivoBackup>
  /** Impressoras do Windows (só no app instalado; no navegador, lista vazia). */
  impressoras(): Promise<string[]>
  /** Página de teste na impressora digitada (ainda não salva). A hora impressa é a do servidor, lida na hora de imprimir. */
  imprimirTeste(papel: PapelTeste, equipamentos: Pick<ConfigH18, 'impressora_cupom' | 'impressora_danfe' | 'gaveta'>, gravados: Pick<ConfigH18, 'impressora_cupom' | 'impressora_danfe' | 'gaveta'>): Promise<ResultadoImpressao>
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
  async fazerBackup(token) {
    // Contrato de hoje: fazer_backup() devolve o id da linha em backups; o arquivo fica no Storage (bucket "backups",
    // caminho em backups.arquivo_path). Com token (senha de quem tem backup.fazer), a RPC recebe p_token.
    const id = token ? await chamar('fazer_backup', { p_token: token } as never) : await fazerBackup()
    const db = supabase as unknown as Db
    const linha = await uma<{ arquivo_path: string | null }>(db.from('backups').select('arquivo_path').eq('id', String(id)).maybeSingle())
    if (!linha?.arquivo_path) throw new ErroRpc('backup_sem_arquivo', 'A cópia foi gerada, mas o arquivo não está disponível para baixar')
    const { data, error } = await supabase.storage.from('backups').download(linha.arquivo_path)
    if (error || !data) throw paraErroRpc(error ?? new Error('Arquivo da cópia não encontrado'))
    return { nome: linha.arquivo_path.split('/').pop() || `backup-${id}`, dados: new Uint8Array(await data.arrayBuffer()), tipo: data.type || 'application/octet-stream' }
  },
  async impressoras() {
    try {
      return await listarImpressorasDoWindows()
    } catch {
      return []
    }
  },
  async imprimirTeste(papel, equipamentos, gravados) {
    // A hora da página é a do servidor, lida agora (não a do login nem a do aparelho). Sem resposta, sai sem a linha da hora.
    const horaServidor = await agoraServidor().catch(() => undefined)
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
