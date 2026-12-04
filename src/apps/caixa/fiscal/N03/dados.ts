// N03 · dados do DANFE: o XML da nota (bucket privado `fiscal`, URL assinada de 2 minutos pela função fiscal-arquivo) e a nota no banco.
// O navegador só lê o XML (que não tem certificado nem CSC: o QR Code já vem com o hash pronto) e nunca grava nada.
import { ErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { lerNota, type NotaEmitida } from '../_comum/emissao'

export { lerNota, type NotaEmitida }

/** URL assinada (2 min) do XML da NFC-e. */
export async function urlXml(nfceId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('fiscal-arquivo', { body: { nfce_id: nfceId, tipo: 'xml' } })
  if (error || !(data as { url?: string } | null)?.url) {
    throw new ErroRpc('xml_indisponivel', 'O XML da nota ainda não está guardado ou o serviço fiscal não respondeu. Tente de novo')
  }
  return (data as { url: string }).url
}

/** O texto do XML da nota. */
export async function lerXml(nfceId: string): Promise<string> {
  const url = await urlXml(nfceId)
  let resposta: Response
  try {
    resposta = await fetch(url)
  } catch {
    throw new ErroRpc('xml_indisponivel', 'Não foi possível baixar o XML da nota. Confira a conexão e tente de novo')
  }
  if (!resposta.ok) throw new ErroRpc('xml_indisponivel', 'Não foi possível baixar o XML da nota. Tente de novo')
  return await resposta.text()
}
