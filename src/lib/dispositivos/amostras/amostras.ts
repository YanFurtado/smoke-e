// Página de amostras da bobina HTML (só desenvolvimento e capturas; fora do build).
import { estilosBobina, gerarBobinaHtml } from '../html/gerar-html'
import { montarCupomDav } from '../modelos/cupom-dav'
import { montarTesteImpressora } from '../modelos/teste-impressora'
import type { Documento } from '../documento/documento'
import { VENDA_EXEMPLO } from '../modelos/venda-exemplo'

const amostras: Array<[string, Documento]> = [
  ['Cupom DAV (D10)', montarCupomDav(VENDA_EXEMPLO)],
  ['Teste da impressora', montarTesteImpressora({ terminal: 'Terminal 01', horaServidor: '2026-11-30T19:10:00Z' })],
]

const estilos = document.createElement('style')
// só as regras da bobina (sem @media screen da página de impressão, que é para o iframe)
estilos.textContent = estilosBobina(amostras[0][1]).split('@media screen')[0].replace(/html, body[^}]*}/, '')
document.head.appendChild(estilos)

const alvo = document.getElementById('amostras')!
for (const [titulo, doc] of amostras) {
  const fig = document.createElement('figure')
  fig.innerHTML = `<figcaption>${titulo}</figcaption><div class="papel">${gerarBobinaHtml(doc)}</div>`
  alvo.appendChild(fig)
}
