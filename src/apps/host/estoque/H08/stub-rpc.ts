// Stub da foto do produto (H08). O contrato do banco tem a coluna produtos.foto_path ("Storage, bucket
// produtos"), e salvar_produto já grava o caminho, mas nenhuma migração cria o bucket nem as políticas.
// Pedido ao pdv-banco (via orquestrador):
//   - bucket "produtos" no Storage, leitura pública (a loja e o caixa mostram a foto, inclusive anon);
//   - insert/update/delete só para authenticated com a permissão produtos.editar
//     (interno.rls_tem_permissao('produtos.editar')), tipos image/jpeg, image/png, image/webp, até 2 MB.
// Enquanto o bucket não existir, o envio responde "Envio de foto ainda não liberado no servidor" e o
// resto do cadastro continua salvando normalmente quando a foto é retirada.
import { ErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export const BUCKET_FOTOS = 'produtos'
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp']
export const TAMANHO_MAX_FOTO = 2 * 1024 * 1024

/** Envia a foto escolhida e devolve o caminho para gravar em foto_path. */
export async function enviarFotoProduto(arquivo: File): Promise<string> {
  if (!TIPOS_FOTO.includes(arquivo.type)) throw new ErroRpc('foto_tipo', 'Foto em JPG, PNG ou WebP')
  if (arquivo.size > TAMANHO_MAX_FOTO) throw new ErroRpc('foto_grande', 'Foto com até 2 MB')
  const ext = arquivo.type === 'image/png' ? 'png' : arquivo.type === 'image/webp' ? 'webp' : 'jpg'
  const caminho = `${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false })
  if (error) {
    if (/bucket/i.test(error.message)) throw new ErroRpc('foto_sem_bucket', 'Envio de foto ainda não liberado no servidor', error.message)
    throw new ErroRpc('foto_envio', 'Não foi possível enviar a foto. Tente de novo', error.message)
  }
  return caminho
}

/** Endereço público da foto gravada (só monta a URL, não vai à rede). */
export function urlFotoProduto(caminho: string | null | undefined): string | null {
  if (!caminho) return null
  if (/^https?:|^blob:|^data:/.test(caminho)) return caminho
  return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(caminho).data.publicUrl
}
