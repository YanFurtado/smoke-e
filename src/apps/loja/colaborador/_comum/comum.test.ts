import { beforeEach, describe, expect, test } from 'vitest'
import { aparenciaDaCor } from './Avatar'
import { destinoSeguro } from './caminhos'
import { ESTOQUE_EXEMPLO } from './exemplos'
import { ordemDeUrgencia, pedeAtencao, situacaoDoEstoque } from './estoque'
import { dataCompleta, diaNoFuso, mesmoMes, nomeDoMes, quando, saudacao, sincronizarRelogio, ultimosDias, zerarRelogio } from './formato'
import { linkDeVenda } from './link'
import { gravarSessao, lembrarPerfil, lerPerfis, lerSessao, MAX_PERFIS, CHAVE_SESSAO } from './sessao'

beforeEach(() => {
  localStorage.clear()
  zerarRelogio()
})

describe('área do colaborador · datas pela hora do servidor, no fuso da loja', () => {
  const agora = new Date('2026-11-25T17:30:00-03:00')

  test('"hoje", "ontem" e a data curta', () => {
    expect(quando('2026-11-25T16:24:00-03:00', agora)).toBe('hoje, 16:24')
    expect(quando('2026-11-24T09:52:00-03:00', agora)).toBe('ontem, 09:52')
    expect(quando('2026-11-23T09:56:00-03:00', agora)).toBe('23/11, 09:56')
    expect(quando(null, agora)).toBe('—')
  })

  test('22:30 de Recife já é o dia seguinte em UTC, mas continua sendo hoje na loja', () => {
    expect(diaNoFuso('2026-11-26T01:30:00Z')).toBe('2026-11-25')
    expect(quando('2026-11-26T01:30:00Z', new Date('2026-11-26T02:00:00Z'))).toBe('hoje, 22:30')
  })

  test('o relógio do aparelho errado não muda o "hoje": vale o do servidor', () => {
    sincronizarRelogio('2026-11-25T17:30:00-03:00')
    // o aparelho está em 2026 de outro mês; a diferença guardada acerta
    expect(quando('2026-11-25T16:24:00-03:00')).toBe('hoje, 16:24')
    expect(nomeDoMes()).toBe('novembro')
  })

  test('saudação pela hora de Recife', () => {
    expect(saudacao(new Date('2026-11-25T08:00:00-03:00'))).toBe('Bom dia')
    expect(saudacao(new Date('2026-11-25T12:00:00-03:00'))).toBe('Boa tarde')
    expect(saudacao(new Date('2026-11-25T18:00:00-03:00'))).toBe('Boa noite')
  })

  test('mês e data completa', () => {
    expect(mesmoMes('2026-11-03T10:00:00-03:00', agora)).toBe(true)
    expect(mesmoMes('2026-10-31T23:00:00-03:00', agora)).toBe(false)
    expect(dataCompleta('2026-11-25T16:24:00-03:00')).toBe('25/11/2026')
  })

  test('últimos 14 dias terminam hoje', () => {
    const dias = ultimosDias(14, agora)
    expect(dias).toHaveLength(14)
    expect(dias[0]).toBe('2026-11-12')
    expect(dias[13]).toBe('2026-11-25')
  })
})

describe('área do colaborador · estoque da Frente', () => {
  test('esgotado, baixo, em dia e sem estoque nunca estocado', () => {
    const por = (nome: string) => situacaoDoEstoque(ESTOQUE_EXEMPLO.find((p) => p.descricao.startsWith(nome))!)
    expect(por('Isqueiro Zippo')).toBe('esgotado')
    expect(por('Bandeja Raw')).toBe('baixo')
    expect(por('Seda Zomo King Size Brown')).toBe('ok')
    expect(por('Caixa de fósforos')).toBe('sem_estoque')
  })

  test('tudo reservado (frente 4, reservado 4) é esgotado, não "sem estoque"', () => {
    expect(situacaoDoEstoque({ frente: 4, reservado: 4, disponivel: 0, minimo: 0 })).toBe('esgotado')
  })

  test('só esgotado e baixo pedem atenção; a ordem é esgotados e depois os que mais faltam', () => {
    expect(pedeAtencao('esgotado')).toBe(true)
    expect(pedeAtencao('baixo')).toBe(true)
    expect(pedeAtencao('ok')).toBe(false)
    expect(pedeAtencao('sem_estoque')).toBe(false)
    const ordem = ESTOQUE_EXEMPLO.filter((p) => pedeAtencao(situacaoDoEstoque(p))).sort(ordemDeUrgencia).map((p) => p.descricao)
    expect(ordem.slice(0, 3)).toEqual(['Isqueiro Zippo Clássico', 'Vinho branco suave 750 ml', 'Vinho tinto seco 750 ml'])
    expect(ordem.slice(3)).toEqual(['Bandeja Raw média', 'Papelito Marrom c/ Piteira + Bandeja'])
  })
})

describe('área do colaborador · sessão, link e cores', () => {
  test('só vale destino dentro da área do colaborador', () => {
    expect(destinoSeguro('/loja/colaborador/pedidos?pedido=PNZ-1048')).toBe('/loja/colaborador/pedidos?pedido=PNZ-1048')
    expect(destinoSeguro('/loja/colaborador')).toBe('/loja/colaborador')
    expect(destinoSeguro('//evil.com')).toBeNull()
    expect(destinoSeguro('https://evil.com/loja/colaborador')).toBeNull()
    expect(destinoSeguro('/loja/colaboradorx')).toBeNull()
    expect(destinoSeguro(undefined)).toBeNull()
  })

  test('link de venda no formato da E15', () => {
    expect(linkDeVenda('pnz', 'carla', 'https://smokehouse.exemplo')).toBe('https://smokehouse.exemplo/loja/pnz/v/carla')
  })

  test('a lista de quem entrou guarda no máximo 4, o mais recente primeiro, sem repetir', () => {
    ;['a1', 'b2', 'c3', 'd4', 'e5'].forEach((slug) => lembrarPerfil({ slug, nome: slug.toUpperCase(), sigla: 'pnz' }))
    lembrarPerfil({ slug: 'c3', nome: 'C3', sigla: 'pnz' })
    const perfis = lerPerfis()
    expect(perfis).toHaveLength(MAX_PERFIS)
    expect(perfis.map((p) => p.slug)).toEqual(['c3', 'e5', 'd4', 'b2'])
  })

  test('a cor do perfil sobrevive quando só o nome é atualizado', () => {
    lembrarPerfil({ slug: 'joao', nome: 'João', sigla: 'pnz', cor: 'y' })
    lembrarPerfil({ slug: 'joao', nome: 'João', sigla: 'pnz' })
    expect(lerPerfis()[0].cor).toBe('y')
  })

  test('sessão com validade no passado ou sem token não vale', () => {
    gravarSessao({ token: 't', expiraEm: new Date(Date.now() - 1).toISOString(), id: 'i', nome: 'N', slug: 's1', sigla: 'pnz' })
    expect(lerSessao()).toBeNull()
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ token: '', expiraEm: new Date(Date.now() + 1e6).toISOString(), id: 'i', nome: 'N', slug: 's1', sigla: 'pnz' }))
    expect(lerSessao()).toBeNull()
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ token: 't', expiraEm: new Date(Date.now() + 1e6).toISOString(), id: 'i', nome: 'N', slug: 's1', sigla: 'xyz' }))
    expect(lerSessao()).toBeNull()
  })

  test('cores do avatar: verde da marca, "y", "p" e hex', () => {
    expect(aparenciaDaCor(null).className).toContain('bg-loja-verde')
    expect(aparenciaDaCor('y').className).toContain('bg-loja-amarelo')
    expect(aparenciaDaCor('p').className).toContain('bg-loja-erro')
    expect(aparenciaDaCor('#ffbe00').style).toMatchObject({ backgroundColor: '#ffbe00', color: '#0e0f0d' })
    expect(aparenciaDaCor('#000000').style).toMatchObject({ color: '#ffffff' })
    expect(aparenciaDaCor('qualquer coisa').className).toContain('bg-loja-verde')
  })
})
