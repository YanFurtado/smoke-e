/*
  Tipos de compromisso da agenda (tabela agenda_eventos): nome na tela e as cores da etiqueta. O02 mostra os próximos,
  O07 mostra o mês. Contraste de cada par (texto sobre fundo) acima de 4,5:1.
*/
import { cx } from '@/ui'

export type TipoEvento = 'captacao' | 'reuniao' | 'fornecedor' | 'pagamento' | 'campanha' | 'folga'

export const TIPOS_EVENTO: { valor: TipoEvento; rotulo: string; texto: string; fundo: string; ponto: string }[] = [
  { valor: 'captacao', rotulo: 'Captação de conteúdo', texto: '#4b2f8a', fundo: '#ebe5f7', ponto: '#6b46c1' },
  { valor: 'reuniao', rotulo: 'Reunião', texto: '#1f4f8f', fundo: '#e1ebf8', ponto: '#2f6db5' },
  { valor: 'fornecedor', rotulo: 'Fornecedor', texto: '#7a5600', fundo: '#fbefc8', ponto: '#a87700' },
  { valor: 'pagamento', rotulo: 'Pagamento', texto: '#a3201f', fundo: '#fbe3e3', ponto: '#c62f32' },
  { valor: 'campanha', rotulo: 'Campanha', texto: '#21603d', fundo: '#e0efe6', ponto: '#2b7d50' },
  { valor: 'folga', rotulo: 'Folga/escala', texto: '#17626b', fundo: '#dcf0f1', ponto: '#1d7f8a' },
]

export function dadosDoTipo(tipo: string) {
  return TIPOS_EVENTO.find((t) => t.valor === tipo) ?? { valor: tipo as TipoEvento, rotulo: tipo, texto: '#4f524b', fundo: '#efede7', ponto: '#6a6d66' }
}

/** Etiqueta do tipo: "Reunião", "Pagamento"… */
export function PilulaTipo({ tipo, className }: { tipo: string; className?: string }) {
  const t = dadosDoTipo(tipo)
  return (
    <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', className)} style={{ color: t.texto, background: t.fundo }}>
      {t.rotulo.split('/')[0].replace(' de conteúdo', '')}
    </span>
  )
}
