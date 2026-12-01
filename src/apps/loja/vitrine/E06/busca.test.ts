import { describe, expect, test } from 'vitest'
import { catalogoExemplo, categoriasExemplo } from '../../_moldura/exemplos-rpc'
import { paraProdutoVitrine, type ProdutoVitrine } from '../../_moldura/produtos'
import { buscar, buscarProdutos, categoriasDosResultados, destacar, distancia, indexar, normalizar, rotuloDaMarca } from './busca'

const PRODUTOS = catalogoExemplo('PNZ').map((l) => paraProdutoVitrine(l, { descontoPixPct: 5 }))
const INDICE = indexar(PRODUTOS)
const nomes = (lista: ProdutoVitrine[]) => lista.map((p) => p.nome)

describe('E06 · regras da busca (as do site de hoje)', () => {
  test('E06 · texto sem acento, sem pontuação e em minúsculas', () => {
    expect(normalizar('  Narguilé  c/50 — KING-size ')).toBe('narguile c 50 king size')
    expect(normalizar('')).toBe('')
  })

  test('E06 · "seda" acha 18 produtos: 13 sedas, 4 caixas de seda e a piteira de papel (sinônimo)', () => {
    const { produtos, corrigido } = buscar(INDICE, 'seda')
    expect(produtos).toHaveLength(18)
    expect(corrigido).toBeNull()
    expect(produtos.filter((p) => p.categoria === 'Sedas')).toHaveLength(13)
    expect(produtos.filter((p) => p.categoria === 'Atacado')).toHaveLength(4)
    expect(nomes(produtos)).toContain('Piteira de papel Large bloco c/50')
  })

  test('E06 · destaque primeiro, depois a ordem do catálogo', () => {
    const { produtos } = buscar(INDICE, 'seda')
    expect(produtos[0].nome).toBe('Seda Zomo King Size Brown')
    expect(nomes(produtos).slice(0, 4)).toEqual(['Seda Zomo King Size Brown', 'Papelito Marrom c/ Piteira + Bandeja', 'OCB King Size Slim Premium', 'Seda Raw King Size Classic'])
  })

  test('E06 · sinônimos: "acendedor" acha os 3 isqueiros; "papel" acha as sedas; "kit" acha o presente', () => {
    expect(nomes(buscar(INDICE, 'acendedor').produtos).sort()).toEqual(['Isqueiro Clipper Grande', 'Isqueiro Zippo Clássico', 'Isqueiro maçarico Smoking'])
    expect(buscar(INDICE, 'papel').produtos.length).toBeGreaterThanOrEqual(13)
    expect(nomes(buscar(INDICE, 'kit').produtos)).toContain('Kit presente Smoke House')
    expect(buscar(INDICE, 'revenda').produtos.filter((p) => p.categoria === 'Atacado')).toHaveLength(4)
  })

  test('E06 · maiúscula e acento não importam', () => {
    expect(nomes(buscar(INDICE, 'NARGUILE').produtos)).toEqual(nomes(buscar(INDICE, 'narguilé').produtos))
    expect(buscar(INDICE, 'narguile').produtos).toHaveLength(2)
  })

  test('E06 · mais de uma palavra: todas precisam casar', () => {
    expect(nomes(buscar(INDICE, 'seda zomo').produtos)).toContain('Seda Zomo King Size Rosa')
    expect(buscar(INDICE, 'seda zomo').produtos.every((p) => p.marca === 'Zomo')).toBe(true)
    expect(buscar(INDICE, 'zomo vinho').produtos).toHaveLength(0)
  })

  test('E06 · erro de digitação: "sedda" acha as sedas e mostra "seda"; "isqueirro" vira "isqueiro"', () => {
    const r = buscar(INDICE, 'sedda')
    expect(r.produtos.length).toBeGreaterThanOrEqual(13)
    expect(r.corrigido).toBe('seda')
    const i = buscar(INDICE, 'isqueirro')
    expect(i.corrigido).toBe('isqueiro')
    expect(nomes(i.produtos)).toContain('Isqueiro Zippo Clássico')
  })

  test('E06 · palavra curta não tem tolerância (3 letras erradas não acham nada)', () => {
    expect(buscar(INDICE, 'ocv').produtos).toHaveLength(0)
    expect(buscar(INDICE, 'xilofone').produtos).toHaveLength(0)
    expect(buscar(INDICE, 'xilofone').corrigido).toBeNull()
  })

  test('E06 · texto vazio ou só pontuação não busca; palavra como "constructor" não quebra', () => {
    expect(buscar(INDICE, '   ').produtos).toEqual([])
    expect(buscar(INDICE, '!!!').produtos).toEqual([])
    expect(buscar(INDICE, 'constructor').produtos).toEqual([])
    expect(buscarProdutos([], 'seda').produtos).toEqual([])
  })

  test('E06 · esgotado vai depois dos disponíveis de mesmo peso', () => {
    const base = PRODUTOS.find((p) => p.nome === 'Seda Aleda KS Clássica Vermelha')!
    const lista = [
      { ...base, id: 'a', nome: 'Seda Alfa', disponivel: 0 },
      { ...base, id: 'b', nome: 'Seda Beta', disponivel: 5 },
    ]
    expect(nomes(buscarProdutos(lista, 'seda').produtos)).toEqual(['Seda Beta', 'Seda Alfa'])
  })

  test('E06 · distância de edição', () => {
    expect(distancia('seda', 'seda')).toBe(0)
    expect(distancia('sedda', 'seda')).toBe(1)
    expect(distancia('seda', 'zomo')).toBe(4)
    expect(distancia('a', 'abcd')).toBe(9)
  })
})

describe('E06 · destaque, categorias e marca', () => {
  test('E06 · trecho digitado em destaque, sem acento e em qualquer maiúscula', () => {
    expect(destacar('Seda Zomo King Size Brown', 'seda')).toEqual([
      { texto: 'Seda', destaque: true },
      { texto: ' Zomo King Size Brown', destaque: false },
    ])
    expect(destacar('Caixa c/50 Seda Zomo KS Brown', 'SEDA zomo').filter((t) => t.destaque).map((t) => t.texto)).toEqual(['Seda', 'Zomo'])
    expect(destacar('Acessórios', 'acessorios')).toEqual([{ texto: 'Acessórios', destaque: true }])
    expect(destacar('Isqueiro Zippo', 'x')).toEqual([{ texto: 'Isqueiro Zippo', destaque: false }])
    expect(destacar('', 'seda')).toEqual([{ texto: '', destaque: false }])
  })

  test('E06 · categorias com 2 ou mais resultados, da maior para a menor (13 sedas e 4 de atacado para "seda")', () => {
    const categorias = categoriasExemplo().map((c) => ({ id: c.id, nome: c.nome, slug: c.nome.toLowerCase() }))
    const { produtos } = buscar(INDICE, 'seda')
    expect(categoriasDosResultados(produtos, categorias).map((c) => [c.nome, c.quantidade])).toEqual([
      ['Sedas', 13],
      ['Atacado', 4],
    ])
    // a categoria com 1 produto só (a piteira) não vira chip
    expect(categoriasDosResultados(produtos, categorias).some((c) => c.nome === 'Piteiras')).toBe(false)
    expect(categoriasDosResultados([], categorias)).toEqual([])
  })

  test('E06 · nome curto para o bloco de cor da marca', () => {
    expect(rotuloDaMarca('Zomo')).toBe('Zomo')
    expect(rotuloDaMarca('Bem Bolado')).toBe('Bem Bolado')
    expect(rotuloDaMarca('Lion Rolling Circus')).toBe('Lion')
    expect(rotuloDaMarca('Linha Tattoo')).toBe('Tattoo')
    expect(rotuloDaMarca('Vinhos selecionados')).toBe('Vinhos')
  })
})
