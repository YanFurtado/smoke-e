// Stub da H25 para o que depende da migração 0810 (pdv/pedidos-banco/fiscal-0800.sql), ainda não aplicada.
// Pedido ao pdv-banco (via orquestrador):
//   - tabela public.tabelas_rtc_versoes (versao, versao_app, data_versao_db, sincronizado_em), leitura para
//     authenticated: a tela mostra "Versão da tabela V0074 · 26/11/2026";
//   - fiscal_config.producao_liberada_em / producao_liberada_por, devolvidos por config_fiscal: sem eles a
//     tela trava Produção ("só homologação até o contador aprovar");
//   - salvar_config_fiscal sem o campo 'csc' em texto claro (o CSC vai cifrado pela Edge Function fiscal-segredos).
// Enquanto a tabela não existir, versaoTabelas devolve null e a tela mostra "Tabela ainda não sincronizada".
import { supabase } from '@/lib/supabase/cliente'

export interface VersaoTabelas {
  versao: string
  dataVersao: string | null
  sincronizadoEm: string
}

export async function versaoTabelas(): Promise<VersaoTabelas | null> {
  // A tabela ainda não está em tipos.ts: a leitura passa por um cliente sem tipo.
  const cliente = supabase as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        order: (c: string, o: { ascending: boolean }) => {
          limit: (n: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>
        }
      }
    }
  }
  const { data, error } = await cliente
    .from('tabelas_rtc_versoes')
    .select('versao, data_versao_db, sincronizado_em')
    .order('sincronizado_em', { ascending: false })
    .limit(1)
  if (error || !data?.length) return null
  const v = data[0]
  return { versao: String(v.versao), dataVersao: (v.data_versao_db as string | null) ?? null, sincronizadoEm: String(v.sincronizado_em) }
}
