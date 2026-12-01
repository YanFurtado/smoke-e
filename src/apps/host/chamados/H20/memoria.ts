// Fonte em memória da H20 (testes e vitrine), com os mesmos dados do desenho e as recusas do banco.
import { ErroRpc } from '@/lib/rpc'
import type { FonteH20, NovoChamado } from './fonte'
import type { Chamado, PerfilH20, PessoaH20, SituacaoChamado } from './regras'

export const AGORA_EXEMPLO = '2026-11-30T10:00:00-03:00'

export const PERFIS_EXEMPLO: PerfilH20[] = [
  { id: 'perfil-adm', codigo: 'administrador', nome: 'Administrador' },
  { id: 'perfil-ger', codigo: 'gerente', nome: 'Gerente' },
  { id: 'perfil-sup', codigo: 'supervisor_caixa', nome: 'Supervisor de caixa' },
  { id: 'perfil-op', codigo: 'operador_caixa', nome: 'Operador de caixa' },
  { id: 'perfil-fat', codigo: 'faturista', nome: 'Faturista' },
]

export const PESSOAS_EXEMPLO: PessoaH20[] = [
  { id: 'u-lucas', nome: 'Lucas', perfil_id: 'perfil-adm', ativo: true },
  { id: 'u-marcos', nome: 'Marcos', perfil_id: 'perfil-ger', ativo: true },
  { id: 'u-carla', nome: 'Carla', perfil_id: 'perfil-sup', ativo: true },
  { id: 'u-ana', nome: 'Ana', perfil_id: 'perfil-op', ativo: true },
  { id: 'u-arthur', nome: 'Arthur', perfil_id: 'perfil-op', ativo: true },
  { id: 'u-bia', nome: 'Bia', perfil_id: 'perfil-op', ativo: false },
]

const c = (id: string, categoria: string, titulo: string, aberto_por: string, para: string, criado_em: string, situacao: SituacaoChamado = 'aberto', extra: Partial<Chamado> = {}): Chamado => ({
  id,
  categoria,
  titulo,
  descricao: null,
  situacao,
  aberto_por,
  para,
  criado_em,
  concluido_em: null,
  resposta: null,
  ...extra,
})

export function chamadosExemplo(): Chamado[] {
  return [
    c('c1', 'Estoque', 'Essência Zomo Strong Mint zerada na frente de loja', 'Arthur', 'Lucas', '2026-11-30T09:12:00-03:00', 'aberto', {
      descricao: 'Cliente pediu a Strong Mint e a frente está zerada. O fundo tem 14. Pode transferir?',
    }),
    c('c2', 'Caixa', 'Divergência de R$ 12,00 no caixa de Ana ontem', 'Carla', 'Lucas', '2026-11-29T22:47:00-03:00'),
    c('c3', 'Cliente', 'Rafael Coelho pediu aumento do limite a prazo', 'Carla', 'Lucas', '2026-11-22T16:05:00-03:00'),
    c('c4', 'Sistema', 'Impressora do Terminal 02 cortando o cupom', 'Ana', 'Lucas', '2026-11-21T11:30:00-03:00', 'em_andamento'),
    c('c5', 'Estoque', 'Conferir a entrada da nota 18.442 do fornecedor', 'Lucas', 'Marcos', '2026-11-20T15:10:00-03:00', 'em_andamento'),
  ]
}

/** 12 concluídos no último mês, para paginar (10 por página) e somar por categoria. */
export function concluidosExemplo(): Chamado[] {
  const cats = ['Estoque', 'Caixa', 'Cliente', 'Sistema', 'Estoque', 'Caixa', 'Estoque', 'Outro', 'Cliente', 'Estoque', 'Sistema', 'Caixa']
  return cats.map((cat, i) => {
    const criado = `2026-11-${String(28 - i).padStart(2, '0')}T09:00:00-03:00`
    const concl = new Date(new Date(criado).getTime() + (30 + i * 25) * 60000).toISOString()
    return c(`k${i + 1}`, cat, `${cat}: chamado resolvido ${i + 1}`, i % 2 ? 'Ana' : 'Carla', 'Lucas', criado, 'concluido', { concluido_em: concl, resposta: 'Resolvido.' })
  })
}

export interface OpcoesMemoriaH20 {
  abertos?: Chamado[]
  concluidos?: Chamado[]
  /** Quem está logado (para o "abri" do chamado novo). */
  eu?: string
  atraso?: number
  falhaCarregar?: boolean
}

export interface FonteMemoriaH20 extends FonteH20 {
  abertosLista: Chamado[]
  concluidosLista: Chamado[]
  chamadas: { nome: string; args: unknown[] }[]
}

export function criarFonteMemoriaH20(o: OpcoesMemoriaH20 = {}): FonteMemoriaH20 {
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  let seq = 100
  const m: FonteMemoriaH20 = {
    abertosLista: o.abertos ?? chamadosExemplo(),
    concluidosLista: o.concluidos ?? concluidosExemplo(),
    chamadas: [],
    async agora() {
      return AGORA_EXEMPLO
    },
    async abertos() {
      await esperar()
      m.chamadas.push({ nome: 'abertos', args: [] })
      if (o.falhaCarregar) throw new ErroRpc('erro_servidor', 'Sem conexão com o servidor')
      return structuredClone(m.abertosLista).sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1))
    },
    async concluidos(de, ate) {
      await esperar()
      m.chamadas.push({ nome: 'concluidos', args: [de, ate] })
      const dia = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600000).toISOString().slice(0, 10)
      return structuredClone(m.concluidosLista).filter((x) => x.concluido_em && dia(x.concluido_em) >= de && dia(x.concluido_em) <= ate)
    },
    async pessoasEPerfis() {
      return { pessoas: structuredClone(PESSOAS_EXEMPLO), perfis: structuredClone(PERFIS_EXEMPLO) }
    },
    async abrir(_loja, n: NovoChamado) {
      await esperar()
      m.chamadas.push({ nome: 'abrir', args: [n] })
      if (!n.titulo.trim()) throw new ErroRpc('titulo_obrigatorio', 'Informe o assunto')
      if (!n.categoria.trim()) throw new ErroRpc('categoria_obrigatoria', 'Escolha a categoria')
      if (!n.paraUsuario && !n.paraPerfil) throw new ErroRpc('destino_obrigatorio', 'Escolha para quem é o chamado')
      const para = n.paraUsuario ? PESSOAS_EXEMPLO.find((p) => p.id === n.paraUsuario)?.nome : PERFIS_EXEMPLO.find((p) => p.id === n.paraPerfil)?.nome
      const id = `n${++seq}`
      m.abertosLista.push(c(id, n.categoria, n.titulo.trim(), o.eu ?? 'Lucas', para ?? '', AGORA_EXEMPLO, 'aberto', { descricao: n.descricao }))
      return id
    },
    async atualizar(id, situacao, resposta) {
      await esperar()
      m.chamadas.push({ nome: 'atualizar', args: [id, situacao, resposta] })
      const i = m.abertosLista.findIndex((x) => x.id === id)
      if (i < 0) throw new ErroRpc('chamado_inexistente', 'Chamado não encontrado')
      const x = m.abertosLista[i]
      x.situacao = situacao
      x.resposta = resposta ?? x.resposta
      if (situacao === 'concluido') {
        x.concluido_em = AGORA_EXEMPLO
        m.abertosLista.splice(i, 1)
        m.concluidosLista.unshift(x)
      }
    },
  }
  return m
}
