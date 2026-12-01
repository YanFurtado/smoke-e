// D04b · Alerta de estoque baixo (P14): faixa discreta acima do total ("Seda Zomo King Size Rosa ficou com 2 na
// frente · mínimo 6"). A venda continua: não abre janela, não pega o foco, some na próxima leitura.
import { Aviso, cx } from '@/ui'

export interface FaixaEstoqueBaixoProps {
  /** Texto de lancar_item (alerta_estoque), já pronto. Sem texto, nada aparece. */
  alerta: string | null
  className?: string
}

export function FaixaEstoqueBaixo({ alerta, className }: FaixaEstoqueBaixoProps) {
  if (!alerta) return null
  return (
    <Aviso tom="aviso" titulo="Estoque baixo" className={cx('shrink-0', className)}>
      {alerta}
    </Aviso>
  )
}
