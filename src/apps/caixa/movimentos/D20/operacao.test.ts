import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ErroRpc } from '@/lib/rpc'
import { centavosDaChave, classificar, esquecerOperacoesPendentes, novoUuid, OperacaoUnica, pedeSenhaDeNovo, respostaIncerta, VALIDADE_PENDENTE_MS } from './operacao'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const perdida = new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
const recusa = (codigo: string) => new ErroRpc(codigo, 'x')

beforeEach(() => esquecerOperacoesPendentes())

describe('D20/D21 · uuid da operação (p_uuid_local, migração 1010)', () => {
  it('CX-02 · novoUuid é um uuid v4 e muda a cada chamada', () => {
    const a = novoUuid()
    expect(a).toMatch(UUID)
    expect(novoUuid()).not.toBe(a)
  })

  it('CX-02 · só a resposta que não diz se gravou é incerta (sem conexão, erro do servidor, falha que não veio do banco)', () => {
    expect(respostaIncerta(new ErroRpc('sem_conexao', 'x'))).toBe(true)
    expect(respostaIncerta(new ErroRpc('erro_servidor', 'x'))).toBe(true)
    expect(respostaIncerta(new TypeError('Failed to fetch'))).toBe(true)
    for (const codigo of ['valor_invalido', 'sangria_maior_que_gaveta', 'justificativa_obrigatoria', 'caixa_fechado', 'conta_invalida', 'valor_acima_conta', 'senha_supervisor', 'senha_administrador', 'token_usado', 'sem_permissao', 'sessao_expirada', 'uuid_local_em_uso']) {
      expect(respostaIncerta(recusa(codigo))).toBe(false)
    }
  })

  it('CX-02 · classificar: incerta, uuid em uso por outros dados, ou recusa', () => {
    expect(classificar(perdida)).toBe('incerta')
    expect(classificar(recusa('uuid_local_em_uso'))).toBe('em_uso')
    expect(classificar(recusa('caixa_fechado'))).toBe('recusada')
  })

  it('CX-02 · as recusas do token de uso único pedem a senha de novo', () => {
    for (const codigo of ['token_usado', 'token_expirado', 'token_invalido']) expect(pedeSenhaDeNovo(recusa(codigo))).toBe(true)
    expect(pedeSenhaDeNovo(recusa('senha_supervisor'))).toBe(false)
    expect(pedeSenhaDeNovo(perdida)).toBe(false)
  })

  it('CX-02 · centavos inteiros na chave: 0,1 + 0,2 e 0,3 são o mesmo valor', () => {
    expect(centavosDaChave(0.1 + 0.2)).toBe(centavosDaChave(0.3))
    expect(centavosDaChave(800)).toBe(80000)
  })

  it('CX-02 · a mesma operação tem o mesmo uuid em toda nova tentativa (recusa, senha, resposta perdida)', () => {
    const op = new OperacaoUnica()
    const u = op.uuid('A')
    expect(op.uuid('A')).toBe(u)
    op.falhou(recusa('senha_supervisor'))
    expect(op.uuid('A')).toBe(u)
    op.falhou(perdida)
    expect(op.uuid('A')).toBe(u)
  })

  it('CX-02 · depois do sucesso o uuid é novo, mesmo com os mesmos dados', () => {
    const op = new OperacaoUnica()
    const u = op.uuid('A')
    op.encerrar()
    expect(op.uuid('A')).not.toBe(u)
  })

  it('CX-02 · o operador mudou um valor depois de uma recusa: uuid novo (nada foi gravado)', () => {
    const op = new OperacaoUnica()
    const u = op.uuid('A')
    op.falhou(recusa('sangria_maior_que_gaveta'))
    expect(op.uuid('B')).not.toBe(u)
  })

  it('CX-02 · o operador mudou um valor depois de resposta perdida: o uuid fica (o banco pode ter gravado o antigo)', () => {
    const op = new OperacaoUnica()
    const u = op.uuid('A')
    op.falhou(perdida)
    expect(op.uuid('B')).toBe(u)
    // e a dúvida continua até o banco responder: voltar para A ou ir para C não troca o uuid
    expect(op.uuid('C')).toBe(u)
    // o banco disse que o uuid é de outros dados (já gravou o antigo): a operação seguinte é outra
    op.falhou(recusa('uuid_local_em_uso'))
    expect(op.uuid('C')).not.toBe(u)
  })

  it('CX-02 · uma recusa com resposta certa depois da dúvida a resolve: nada foi gravado, o valor novo pode ter uuid novo', () => {
    const op = new OperacaoUnica()
    const u = op.uuid('A')
    op.falhou(perdida)
    expect(op.uuid('A')).toBe(u)
    op.falhou(recusa('caixa_fechado')) // a repetição é conferida antes de qualquer regra: se tivesse gravado, voltaria o movimento
    expect(op.uuid('B')).not.toBe(u)
  })

  it('CX-02 · sessão expirada, sem permissão e erro de rede da biblioteca não resolvem a dúvida', () => {
    for (const codigo of ['sessao_expirada', 'sem_permissao', 'rpc_inexistente', 'referencia_invalida', 'repetido']) {
      esquecerOperacoesPendentes()
      const op = new OperacaoUnica()
      const u = op.uuid('A')
      op.falhou(perdida)
      op.falhou(recusa(codigo))
      expect(op.uuid('B')).toBe(u)
    }
  })

  it('CX-02 · janela fechada com resposta perdida: quem digita a mesma operação de novo reaproveita o uuid', () => {
    const primeira = new OperacaoUnica()
    const u = primeira.uuid('A')
    primeira.falhou(perdida)
    const segunda = new OperacaoUnica()
    expect(segunda.uuid('A')).toBe(u)
    // outra operação não herda nada
    expect(new OperacaoUnica().uuid('B')).not.toBe(u)
  })

  it('CX-02 · gravou: a operação sai da lista de pendentes', () => {
    const primeira = new OperacaoUnica()
    const u = primeira.uuid('A')
    primeira.falhou(perdida)
    const segunda = new OperacaoUnica()
    expect(segunda.uuid('A')).toBe(u)
    segunda.encerrar()
    expect(new OperacaoUnica().uuid('A')).not.toBe(u)
  })

  it('CX-02 · a recusa certa também tira a operação da lista de pendentes', () => {
    const primeira = new OperacaoUnica()
    const u = primeira.uuid('A')
    primeira.falhou(perdida)
    const segunda = new OperacaoUnica()
    segunda.uuid('A')
    segunda.falhou(recusa('valor_invalido'))
    expect(new OperacaoUnica().uuid('A')).not.toBe(u)
  })

  it('CX-02 · passados 10 minutos, os mesmos dados são outra operação (a segunda sangria igual não é engolida)', () => {
    const agora = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const primeira = new OperacaoUnica()
    const u = primeira.uuid('A')
    primeira.falhou(perdida)
    agora.mockReturnValue(1000 + VALIDADE_PENDENTE_MS)
    expect(new OperacaoUnica().uuid('A')).toBe(u)
    agora.mockReturnValue(1001 + VALIDADE_PENDENTE_MS)
    expect(new OperacaoUnica().uuid('A')).not.toBe(u)
    agora.mockRestore()
  })
})
