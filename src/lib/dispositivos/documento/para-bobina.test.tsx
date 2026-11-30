import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Bobina } from '@/ui/Bobina'
import { montarCupomDav } from '../modelos/cupom-dav'
import { VENDA_EXEMPLO } from '../modelos/venda-exemplo'
import { criarDocumento } from './documento'
import { paraLinhasBobina } from './para-bobina'

describe('DV-02 · pré-visualização na <Bobina> do src/ui', () => {
  it('cupom DAV: título forte, pares, TOTAL em parForte e divisores', () => {
    const linhas = paraLinhasBobina(montarCupomDav(VENDA_EXEMPLO))
    expect(linhas[0]).toEqual({ tipo: 'forte', texto: 'SMOKE HOUSE TABACARIA' })
    expect(linhas[1]).toEqual({ tipo: 'centro', texto: 'Loja PNZ · Petrolina-PE' })
    expect(linhas[3]).toEqual({ tipo: 'divisor' })
    expect(linhas).toContainEqual({ tipo: 'par', esquerda: 'Caixa de Arthur', direita: 'Terminal 01' })
    expect(linhas).toContainEqual({ tipo: 'parForte', esquerda: 'TOTAL', direita: 'R$ 95,00' })
    expect(linhas).toContainEqual('001 Seda Zomo King Size Brown')
    expect(linhas).toContainEqual({ tipo: 'forte', texto: 'PARABÉNS POR SUA COMPRA!' })
  })

  it('renderiza no componente, com QR Code e código de barras em SVG', () => {
    const doc = criarDocumento().centro().linha('NFC-e').qrcode('https://exemplo').codigoBarras('T000482').documento()
    const { container, getByRole } = render(<Bobina linhas={paraLinhasBobina(doc)} />)
    expect(getByRole('document')).toHaveTextContent('NFC-e')
    expect(container.querySelectorAll('svg')).toHaveLength(2)
    expect(container).toHaveTextContent('T000482')
  })
})
