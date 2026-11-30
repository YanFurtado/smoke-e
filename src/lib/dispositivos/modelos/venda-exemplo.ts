// Venda de exemplo, a mesma da bobina do FigCraft (D10). Usada nos testes e nas amostras.
import type { DadosCupomDav } from './cupom-dav'

export const VENDA_EXEMPLO: DadosCupomDav = {
  loja: { fantasia: 'Smoke House Tabacaria', linhas: ['Loja PNZ · Petrolina-PE', 'CNPJ a informar'] },
  numero: 482,
  finalizadaEm: '2026-11-24T20:46:10Z', // 17:46 em Recife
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
