// Fonte em memória da H22 (testes e vitrine), com os cartões do desenho e a regra de situação do banco.
import { ErroRpc } from '@/lib/rpc'
import type { DadosH22, FonteH22 } from './fonte'
import { situacaoEsperada, type Config, type TipoIntegracao } from './regras'

export const AGORA_EXEMPLO = '2026-11-30T10:00:00-03:00'

export function dadosExemplo(): DadosH22 {
  return {
    integracoes: [
      { tipo: 'central_fornecedor', situacao: 'configurada', configuracao: { email_pedidos: 'compras@smokehouse.com.br', pedido_automatico_minimo: true } },
      { tipo: 'central_cliente', situacao: 'configurada', configuracao: { mostra_compras: true, mostra_credito: true } },
      { tipo: 'pix', situacao: 'configurada', configuracao: { tipo_chave: 'cnpj', chave: '11222333000181', conta_id: 'conta-pix' } },
      { tipo: 'contabilidade', situacao: 'nao_configurada', configuracao: { dia: 5 } },
      { tipo: 'backup_nuvem', situacao: 'configurada', configuracao: { horario: '03:00', copias: 7 } },
      { tipo: 'mde', situacao: 'aguardando', configuracao: {} },
    ],
    contas: [
      { id: 'conta-caixa', nome: 'Caixa da loja', tipo: 'caixa', ativa: true },
      { id: 'conta-pix', nome: 'Conta PIX', tipo: 'pix', ativa: true },
      { id: 'conta-banco', nome: 'Banco do Brasil', tipo: 'banco', ativa: true },
      { id: 'conta-velha', nome: 'Conta antiga', tipo: 'banco', ativa: false },
    ],
    ultimaCopia: '2026-11-30T03:00:00-03:00',
    agora: AGORA_EXEMPLO,
  }
}

export interface OpcoesMemoriaH22 {
  pedeSenha?: boolean
  atraso?: number
  falhaCarregar?: boolean
  dados?: DadosH22
}

export interface FonteMemoriaH22 extends FonteH22 {
  dados: DadosH22
  chamadas: { nome: string; args: unknown[] }[]
}

export function criarFonteMemoriaH22(o: OpcoesMemoriaH22 = {}): FonteMemoriaH22 {
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const tokens: string[] = []
  let seq = 0
  const m: FonteMemoriaH22 = {
    dados: o.dados ?? dadosExemplo(),
    chamadas: [],
    autorizacao: {
      async autorizadores() {
        return [{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }]
      },
      async autorizar(_a, _id, senha) {
        if (senha !== '1234') throw new ErroRpc('senha_incorreta', 'Senha do administrador incorreta')
        const t = `tok-${++seq}`
        tokens.push(t)
        return t
      },
    },
    async carregar() {
      await esperar()
      m.chamadas.push({ nome: 'carregar', args: [] })
      if (o.falhaCarregar) throw new ErroRpc('erro_servidor', 'Sem conexão com o servidor')
      return structuredClone(m.dados)
    },
    async salvar(_loja, tipo: TipoIntegracao, config: Config, token) {
      await esperar()
      m.chamadas.push({ nome: 'salvar', args: [tipo, config, token] })
      if (o.pedeSenha) {
        if (!token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'integracoes.editar')
        if (!tokens.includes(token)) throw new ErroRpc('token_invalido', 'Autorização inválida. Peça a senha de novo')
        tokens.splice(tokens.indexOf(token), 1)
      }
      const i = m.dados.integracoes.find((x) => x.tipo === tipo)
      if (!i) throw new ErroRpc('integracao_inexistente', 'Integração desconhecida')
      i.configuracao = config
      i.situacao = situacaoEsperada(tipo, config)
    },
  }
  return m
}
