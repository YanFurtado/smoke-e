/** 'Tattoo Supply' → 'tattoo-supply', 'Acessórios' → 'acessorios'. */
export function slugDe(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
