import { describe, expect, it } from 'vitest'
import { ErroRpc } from '@/lib/rpc'
import { acharMovimentoGravado, respostaIncerta, type MovimentoLido } from './envio'

const mov = (mudar: Partial<MovimentoLido> = {}): MovimentoLido => ({ id: 'm1', tipo: 'sangria', valor: 800, justificativa: 'Depósito no banco', destino: 'conta_banco', ...mudar })
const esperado = { tipo: 'sangria' as const, valor: 800, justificativa: 'Depósito no banco', destino: 'conta_banco' }

describe('D20 · envio sem p_uuid_local', () => {
  it('CX-02 · só a resposta que não diz se gravou é incerta (sem conexão, erro do servidor, falha que não veio do banco)', () => {
    expect(respostaIncerta(new ErroRpc('sem_conexao', 'x'))).toBe(true)
    expect(respostaIncerta(new ErroRpc('erro_servidor', 'x'))).toBe(true)
    expect(respostaIncerta(new TypeError('Failed to fetch'))).toBe(true)
    for (const codigo of ['valor_invalido', 'sangria_maior_que_gaveta', 'justificativa_obrigatoria', 'caixa_fechado', 'conta_invalida', 'valor_acima_conta', 'senha_supervisor', 'senha_administrador', 'sem_permissao', 'sessao_expirada']) {
      expect(respostaIncerta(new ErroRpc(codigo, 'x'))).toBe(false)
    }
  })

  it('CX-02 · acha o movimento deste envio: novo (não existia ao abrir) e com os mesmos dados', () => {
    expect(acharMovimentoGravado([mov({ id: 'novo' })], new Set(), esperado)?.id).toBe('novo')
  })

  it('CX-02 · um movimento igual que já existia ao abrir a janela não é deste envio', () => {
    expect(acharMovimentoGravado([mov({ id: 'antigo' })], new Set(['antigo']), esperado)).toBeUndefined()
    expect(acharMovimentoGravado([mov({ id: 'antigo' }), mov({ id: 'novo' })], new Set(['antigo']), esperado)?.id).toBe('novo')
  })

  it('CX-02 · tipo, valor em centavos, justificativa (sem espaços nas pontas) e destino têm que bater', () => {
    const antes = new Set<string>()
    expect(acharMovimentoGravado([mov({ tipo: 'suprimento' })], antes, esperado)).toBeUndefined()
    expect(acharMovimentoGravado([mov({ valor: 800.01 })], antes, esperado)).toBeUndefined()
    expect(acharMovimentoGravado([mov({ justificativa: 'Outro' })], antes, esperado)).toBeUndefined()
    expect(acharMovimentoGravado([mov({ destino: 'pagamento_fornecedor' })], antes, esperado)).toBeUndefined()
    expect(acharMovimentoGravado([mov({ valor: 0.1 + 0.2 })], antes, { ...esperado, valor: 0.3 })).toBeDefined()
    expect(acharMovimentoGravado([mov({ justificativa: '  Depósito no banco ' })], antes, esperado)).toBeDefined()
    // suprimento: sem destino
    expect(acharMovimentoGravado([mov({ tipo: 'suprimento', destino: null })], antes, { tipo: 'suprimento', valor: 800, justificativa: 'Depósito no banco', destino: null })).toBeDefined()
  })
})
