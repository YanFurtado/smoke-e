// Fonte em memória da H21 (testes e vitrine), com os dados do desenho e as recusas do banco.
import { ErroRpc } from '@/lib/rpc'
import type { FonteH21 } from './fonte'
import { cnpjValido, soDigitos, type Fornecedor, type FormFornecedor } from './regras'

export function fornecedoresExemplo(): Fornecedor[] {
  const f = (id: string, razao_social: string, cnpj: string, contato: string, cidade: string, uf: string, extra: Partial<Fornecedor> = {}): Fornecedor => ({
    id,
    razao_social,
    cnpj,
    contato,
    telefone: null,
    email: null,
    cidade,
    uf,
    ...extra,
  })
  return [
    f('f1', 'Zomo Distribuidora de Tabacaria Ltda', '12345678000195', 'Rogério', 'São Paulo', 'SP'),
    f('f2', 'Papelito Indústria de Papéis Ltda', '23456789000195', 'Fernanda', 'Blumenau', 'SC'),
    f('f3', 'Clipper Isqueiros do Brasil Ltda', '34567890000130', 'Marcelo', 'Barueri', 'SP'),
    f('f4', 'Vale Fumo Distribuidora ME', '45678901000175', 'Joelma', 'Petrolina', 'PE', { telefone: '8738621450', email: 'joelma@valefumo.com.br' }),
    f('f5', 'Bem Bolado Acessórios Ltda', '56789012000100', 'Thiago', 'Rio de Janeiro', 'RJ'),
    f('f6', 'Squadafum Comércio de Vidros Ltda', '67890123000116', 'Paula', 'Curitiba', 'PR'),
    f('f7', 'Nordeste Tabacos e Conveniência Ltda', '78901234000105', 'Sérgio', 'Juazeiro', 'BA'),
  ]
}

export interface OpcoesMemoriaH21 {
  fornecedores?: Fornecedor[]
  /** Produtos ligados por fornecedor. */
  produtos?: Record<string, number>
  atraso?: number
  falhaCarregar?: boolean
}

export interface FonteMemoriaH21 extends FonteH21 {
  lista: Fornecedor[]
  produtos: Record<string, number>
  chamadas: { nome: string; args: unknown[] }[]
}

export function criarFonteMemoriaH21(o: OpcoesMemoriaH21 = {}): FonteMemoriaH21 {
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  let seq = 100
  const m: FonteMemoriaH21 = {
    lista: o.fornecedores ?? fornecedoresExemplo(),
    produtos: o.produtos ?? { f4: 38 },
    chamadas: [],
    async listar() {
      await esperar()
      m.chamadas.push({ nome: 'listar', args: [] })
      if (o.falhaCarregar) throw new ErroRpc('erro_servidor', 'Sem conexão com o servidor')
      return structuredClone(m.lista)
    },
    async produtosLigados(id) {
      return m.produtos[id] ?? 0
    },
    async salvar(id, d: FormFornecedor) {
      await esperar()
      m.chamadas.push({ nome: 'salvar', args: [id, d] })
      const doc = soDigitos(d.cnpj) || null
      if (!d.razao_social.trim()) throw new ErroRpc('razao_social_obrigatoria', 'Informe a razão social')
      if (doc && !cnpjValido(doc)) throw new ErroRpc('cnpj_invalido', 'CNPJ inválido')
      if (doc && m.lista.some((x) => x.cnpj === doc && x.id !== id)) throw new ErroRpc('cnpj_repetido', 'Já existe um fornecedor com esse CNPJ')
      const linha = {
        razao_social: d.razao_social.trim(),
        cnpj: doc,
        contato: d.contato.trim() || null,
        telefone: soDigitos(d.telefone) || null,
        email: d.email.trim() || null,
        cidade: d.cidade.trim() || null,
        uf: d.uf || null,
      }
      if (!id) {
        const novo = `n${++seq}`
        m.lista.push({ id: novo, ...linha })
        return novo
      }
      const i = m.lista.findIndex((x) => x.id === id)
      if (i < 0) throw new ErroRpc('fornecedor_inexistente', 'Fornecedor não encontrado')
      m.lista[i] = { id, ...linha }
      return id
    },
    async excluir(id) {
      await esperar()
      m.chamadas.push({ nome: 'excluir', args: [id] })
      const i = m.lista.findIndex((x) => x.id === id)
      if (i < 0) throw new ErroRpc('fornecedor_inexistente', 'Fornecedor não encontrado')
      m.lista.splice(i, 1)
      delete m.produtos[id]
    },
  }
  return m
}
