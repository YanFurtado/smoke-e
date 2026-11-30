// Página de teste da impressora (botão "Imprimir teste" em Equipamentos).
// Mostra régua de colunas, acentos, negrito, tamanho dobrado, código de barras e QR Code.

import { COLUNAS_80MM, criarDocumento, type Documento } from '../documento/documento'
import { dataHora } from './formatar'

export function montarTesteImpressora(opcoes: { colunas?: number; terminal?: string; horaServidor?: string } = {}): Documento {
  const colunas = opcoes.colunas ?? COLUNAS_80MM
  const regua = Array.from({ length: colunas }, (_, i) => String((i + 1) % 10)).join('')
  const doc = criarDocumento({ colunas, titulo: 'Teste da impressora' })
  doc.centro().negrito().linha('SMOKE HOUSE').negrito(false).linha('Teste da impressora térmica')
  if (opcoes.terminal) doc.linha(opcoes.terminal)
  if (opcoes.horaServidor) doc.linha(dataHora(opcoes.horaServidor))
  doc.esquerda().separador()
  doc.linha(regua)
  doc.linha(`${colunas} colunas na fonte normal`)
  doc.separador()
  doc.linha('Acentos: áàâã éê í óôõ ú ç ÁÀÂÃ ÉÊ Í ÓÔÕ Ú Ç')
  doc.linha('Símbolos: 2 × 5,00 · nº 10 · 1ª via · 30°')
  doc.negrito().linha('Negrito ligado').negrito(false)
  doc.tamanho(2).linha('Tamanho 2').tamanho(1)
  doc.colunas('Texto à esquerda', 'à direita')
  doc.separador()
  doc.centro().linha('CODE128').codigoBarras('T000482', { altura: 60 })
  doc.linha('QR Code').qrcode('https://www.sefaz.pe.gov.br/nfce/consulta', { modulo: 4 })
  doc.esquerda().separador().centro().linha('Fim do teste').normal()
  doc.avancar(2).cortar()
  return doc.documento()
}
