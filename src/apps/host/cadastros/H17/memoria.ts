// Fonte em memória da H17 (testes e vitrine), com as formas do desenho e as recusas do banco.
import { ErroRpc } from '@/lib/rpc'
import type { ContaH17, DadosForma, FonteH17, FormaH17 } from './fonte'

export const CONTAS_EXEMPLO: ContaH17[] = [
  { id: 'ct-caixa', nome: 'Caixa da loja', tipo: 'caixa', ativa: true },
  { id: 'ct-pix', nome: 'Conta PIX', tipo: 'pix', ativa: true },
  { id: 'ct-banco', nome: 'Banco do Nordeste', tipo: 'banco', ativa: true },
]

const f = (id: string, o: Partial<FormaH17>): FormaH17 => ({
  id,
  tipo: 'outro',
  nome: '',
  maquininha: null,
  conta_id: null,
  taxa_pct: 0,
  recebe_em_dias: 0,
  aceita_troco: false,
  permite_parcelar: false,
  max_parcelas: 1,
  ativa: true,
  fixa: false,
  ordem: 50,
  criado_em: '2026-08-01T10:00:00-03:00',
  ...o,
})

export function formasExemplo(): FormaH17[] {
  return [
    f('fp-din', { tipo: 'dinheiro', nome: 'Dinheiro', conta_id: 'ct-caixa', aceita_troco: true, ordem: 1 }),
    f('fp-pix', { tipo: 'pix', nome: 'PIX', conta_id: 'ct-pix', ordem: 2 }),
    f('fp-deb', { tipo: 'debito', nome: 'Débito', maquininha: 'Maquininha Terminal 01', taxa_pct: 1.39, recebe_em_dias: 1, ordem: 3 }),
    f('fp-cre', { tipo: 'credito', nome: 'Crédito à vista', maquininha: 'Maquininha Terminal 01', taxa_pct: 3.19, recebe_em_dias: 30, ordem: 4 }),
    f('fp-crp', { tipo: 'credito', nome: 'Crédito parcelado', maquininha: 'Maquininha Terminal 01', taxa_pct: 4.59, recebe_em_dias: 30, permite_parcelar: true, max_parcelas: 3, ordem: 5 }),
    f('fp-vale', { tipo: 'vale', nome: 'Vale-presente', conta_id: 'ct-caixa', ativa: false, ordem: 6 }),
    f('fp-prazo', { tipo: 'prazo', nome: 'PRAZO', fixa: true, ordem: 90 }),
    f('fp-cc', { tipo: 'credito_cliente', nome: 'Crédito do cliente', fixa: true, ordem: 91 }),
  ]
}

export interface OpcoesMemoriaH17 {
  pedeSenha?: boolean
  atraso?: number
}

export interface FonteMemoriaH17 extends FonteH17 {
  estado: { formas: FormaH17[]; tokens: string[] }
  chamadas: { id: string | null; dados: Partial<DadosForma>; token: string | null }[]
}

export function criarFonteMemoriaH17(o: OpcoesMemoriaH17 = {}): FonteMemoriaH17 {
  let seq = 0
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const m: FonteMemoriaH17 = {
    estado: { formas: formasExemplo(), tokens: [] },
    chamadas: [],
    async formas() {
      await esperar()
      return m.estado.formas.map((x) => ({ ...x })).sort((a, b) => a.ordem - b.ordem)
    },
    async contas() {
      await esperar()
      return CONTAS_EXEMPLO
    },
    autorizacao: {
      async autorizadores() {
        return [{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }]
      },
      async autorizar(_acao, _id, senha) {
        if (senha !== '1234') throw new ErroRpc('senha_incorreta', 'Senha do administrador incorreta')
        const t = `tok-${++seq}`
        m.estado.tokens.push(t)
        return t
      },
    },
    async salvar(id, _loja, dados, token) {
      await esperar()
      m.chamadas.push({ id, dados, token })
      if (o.pedeSenha && !token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'config.formas_pagamento')
      if (o.pedeSenha && token && !m.estado.tokens.includes(token)) throw new ErroRpc('token_invalido', 'Autorização inválida. Peça a senha de novo')
      const atual = id ? m.estado.formas.find((x) => x.id === id) : undefined
      if (id && !atual) throw new ErroRpc('forma_inexistente', 'Forma de pagamento não encontrada')
      if (atual?.fixa) {
        if (dados.ativa != null) atual.ativa = dados.ativa
        return atual.id
      }
      const nova = { ...(atual ?? f(`fp-novo-${++seq}`, { criado_em: '2026-11-30T10:00:00-03:00' })), ...dados } as FormaH17
      nova.nome = (nova.nome ?? '').trim()
      if (!['credito', 'debito', 'pix', 'dinheiro', 'vale', 'outro'].includes(nova.tipo)) throw new ErroRpc('tipo_invalido', 'Tipo: Crédito, Débito, PIX, Dinheiro, Vale ou Outro (boleto e carnê não existem)')
      if (!nova.nome) throw new ErroRpc('nome_obrigatorio', 'Informe o nome no caixa')
      if (['credito', 'debito', 'pix'].includes(nova.tipo) && !nova.conta_id && !nova.maquininha?.trim()) throw new ErroRpc('conta_obrigatoria', 'Crédito, Débito e PIX pedem a maquininha ou a conta')
      if (nova.taxa_pct < 0 || nova.taxa_pct > 30) throw new ErroRpc('taxa_invalida', 'Taxa entre 0 e 30%')
      if (m.estado.formas.some((x) => x.id !== nova.id && x.nome.toLowerCase() === nova.nome.toLowerCase() && (x.conta_id ?? null) === (nova.conta_id ?? null))) {
        throw new ErroRpc('forma_repetida', 'Já existe forma com esse nome e conta')
      }
      if (!nova.permite_parcelar) nova.max_parcelas = 1
      if (atual) Object.assign(atual, nova)
      else m.estado.formas.push(nova)
      return nova.id
    },
  }
  return m
}
