// Página de amostras da bobina HTML (só desenvolvimento e capturas; fora do build).
import { estilosBobina, gerarBobinaHtml } from '../html/gerar-html'
import { montarCupomDav } from '../modelos/cupom-dav'
import { montarTesteImpressora } from '../modelos/teste-impressora'
import type { Documento } from '../documento/documento'

const venda = {
  loja: { fantasia: 'Smoke House Tabacaria', linhas: ['Loja PNZ · Petrolina-PE', 'CNPJ a informar'] },
  numero: 482,
  finalizadaEm: '2026-11-24T20:46:10Z',
  operador: 'Arthur',
  terminal: 1,
  cliente: { nome: 'Mariana Albuquerque', documento: '123.456.789-09' },
  itens: [
    { numero: 1, codigo: '006264', descricao: 'Seda Zomo King Size Brown', quantidade: 2, unitario: 5, total: 10 },
    { numero: 2, codigo: '004120', descricao: 'Papelito Marrom c/ Piteira + Bandeja', quantidade: 1, unitario: 15, total: 15 },
    { numero: 3, codigo: '002210', descricao: 'Isqueiro Clipper Largo Estampado', quantidade: 1, unitario: 14, total: 14 },
    { numero: 4, codigo: '005514', descricao: 'Essência Zomo Love 66 50 g', quantidade: 2, unitario: 18, total: 36 },
    { numero: 5, codigo: '007702', descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 1, unitario: 25, total: 25 },
  ],
  cancelados: [{ codigo: '004401', descricao: 'Carvão de coco Zomo 1 kg', quantidade: 1, unitario: 32, total: 32 }],
  subtotal: 100,
  desconto: 5,
  total: 95,
  pagamentos: [
    { nome: 'Pix', valor: 45 },
    { nome: 'Dinheiro', valor: 60 },
  ],
  troco: 10,
  observacao: 'embalar para presente',
}

const amostras: Array<[string, Documento]> = [
  ['Cupom DAV (D10)', montarCupomDav(venda)],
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
