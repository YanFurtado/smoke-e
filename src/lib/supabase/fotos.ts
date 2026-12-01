// Fotos de produto (dono: pdv-banco). Bucket público "produtos" no Storage da VPS.
// Leitura pública (caixa, HOST e loja virtual); envio e troca só para quem tem produtos.editar (política no Storage).
import { supabase } from './cliente'

export const BUCKET_PRODUTOS = 'produtos'

/** URL pública da foto a partir de produtos.foto_path. Sem foto: null. URL completa passa direto. */
export function urlFotoProduto(caminho: string | null | undefined): string | null {
  if (!caminho) return null
  if (/^https?:\/\//i.test(caminho)) return caminho
  return supabase.storage.from(BUCKET_PRODUTOS).getPublicUrl(caminho.replace(/^\/+/, '')).data.publicUrl
}

/** Caminho padrão da foto de um produto (grave o retorno em foto_path pelo salvar_produto). */
export function caminhoFotoProduto(produtoId: string, extensao: 'jpg' | 'png' | 'webp' = 'webp'): string {
  return `${produtoId}/foto-${Date.now()}.${extensao}`
}

/** Envia a foto (H08 › Acrescentar/Trocar foto) e devolve o caminho para foto_path. Recusa do Storage vira Error com a mensagem. */
export async function enviarFotoProduto(produtoId: string, arquivo: File | Blob): Promise<string> {
  const tipo = arquivo.type
  const ext = tipo === 'image/png' ? 'png' : tipo === 'image/jpeg' ? 'jpg' : 'webp'
  const caminho = caminhoFotoProduto(produtoId, ext)
  const { error } = await supabase.storage.from(BUCKET_PRODUTOS).upload(caminho, arquivo, { contentType: tipo || 'image/webp', upsert: true })
  if (error) throw new Error(/row-level security|unauthorized|403/i.test(error.message) ? 'Você não tem permissão para trocar a foto' : 'Não foi possível enviar a foto')
  return caminho
}
