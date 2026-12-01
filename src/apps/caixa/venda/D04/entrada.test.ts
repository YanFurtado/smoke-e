import { interpretarEntrada, produtoExato, QUANTIDADE_INVALIDA } from './entrada'

describe('D04 · o que foi digitado na busca da venda', () => {
  it('VE-03 · código de barras e cadastro', () => {
    expect(interpretarEntrada('7898950236264')).toEqual({ tipo: 'codigo', quantidade: 1, codigo: '7898950236264' })
    expect(interpretarEntrada(' 6264 ')).toEqual({ tipo: 'codigo', quantidade: 1, codigo: '6264' })
  })

  it('VE-03 · "2*produto" lança 2; "2*" espera o leitor', () => {
    expect(interpretarEntrada('2*6264')).toEqual({ tipo: 'codigo', quantidade: 2, codigo: '6264' })
    expect(interpretarEntrada('12 * 7898950236264')).toEqual({ tipo: 'codigo', quantidade: 12, codigo: '7898950236264' })
    expect(interpretarEntrada('3*essencia')).toEqual({ tipo: 'nome', quantidade: 3, texto: 'essencia' })
    expect(interpretarEntrada('2*')).toEqual({ tipo: 'so_quantidade', quantidade: 2 })
  })

  it('VE-03 · "0,5*" e "0*" recusados', () => {
    for (const t of ['0,5*6264', '0.5*6264', '0*6264', '*6264', 'a*6264', '-1*6264', '2*3*6264']) {
      expect(interpretarEntrada(t)).toEqual({ tipo: 'erro', mensagem: QUANTIDADE_INVALIDA })
    }
  })

  it('VE-03 · "-2" cancela o item 2', () => {
    expect(interpretarEntrada('-2')).toEqual({ tipo: 'cancelar', item: 2 })
    expect(interpretarEntrada('-0')).toMatchObject({ tipo: 'erro' })
  })

  it('nome vai para a busca; vazio não faz nada', () => {
    expect(interpretarEntrada('essencia')).toEqual({ tipo: 'nome', quantidade: 1, texto: 'essencia' })
    expect(interpretarEntrada('   ')).toEqual({ tipo: 'vazia' })
  })

  it('produtoExato: só quando um único produto bate', () => {
    expect(produtoExato([{ exato: false }, { exato: true, id: 1 }])).toEqual({ exato: true, id: 1 })
    expect(produtoExato([{ exato: true }, { exato: true }])).toBeNull()
    expect(produtoExato([{ exato: false }])).toBeNull()
  })
})
