/** Cores das lojas nos gráficos (as do protótipo): PNZ verde, LEM amarelo. O nome da loja sempre vem escrito junto. */
export const COR_LOJA: Record<string, string> = { PNZ: '#34925e', LEM: '#ffbe00' }

export function corDaLoja(codigo: string): string {
  return COR_LOJA[codigo] ?? '#0e0f0d'
}
