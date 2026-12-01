// Fonte em memória da H18 (testes e vitrine), com os dados do desenho e as recusas do banco.
import { ErroRpc } from '@/lib/rpc'
import type { ConfigH18, DadosH18, EmpresaH18, FonteH18, PapelTeste } from './fonte'
import { cnpjValido } from './regras'

export function dadosExemplo(): DadosH18 {
  return {
    empresa: { razao_social: 'Smoke House Tabacaria Ltda', nome_fantasia: 'Smoke House', cnpj: null, ie: null, regime: 'simples_nacional', tabela_ibpt: '26.1.A · até 31/01/2027' },
    config: {
      fechamento_cego: false,
      fundo_troco_sugerido: 150,
      desconto_max_sem_senha: 5,
      cancelar_item_pede_senha: false,
      cancelar_cupom_pede_senha: false,
      importar_dav_ao_finalizar: false,
      venda_prazo_ligada: true,
      prazo_vencimento_dias: 30,
      prazo_max_parcelas: 3,
      multa_pct: 2,
      juros_mes_pct: 1,
      impressora_cupom: 'ELGIN i9',
      impressora_danfe: null,
      gaveta: 'pino2',
    },
    backup: { ultimo: { criado_em: '2026-11-20T18:02:00-03:00', por: 'Lucas' }, nuvem: { horario: '03:00', copias: 7, situacao: 'configurada' } },
  }
}

export interface OpcoesMemoriaH18 {
  /** Muda campos da configuração de partida (ex.: só o cancelamento de item pede senha). */
  config?: Partial<ConfigH18>
  pedeSenha?: boolean
  backupPronto?: boolean
  impressoraFalha?: boolean
  atraso?: number
}

export interface FonteMemoriaH18 extends FonteH18 {
  dados: DadosH18
  chamadas: { nome: string; args: unknown[] }[]
}

export function criarFonteMemoriaH18(o: OpcoesMemoriaH18 = {}): FonteMemoriaH18 {
  const tokens: string[] = []
  let seq = 0
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const exigir = (token: string | null, chave = 'config.editar') => {
    if (!o.pedeSenha) return
    if (!token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', chave)
    if (!tokens.includes(token)) throw new ErroRpc('token_invalido', 'Autorização inválida. Peça a senha de novo')
    tokens.splice(tokens.indexOf(token), 1)
  }
  const m: FonteMemoriaH18 = {
    dados: (() => {
      const d = dadosExemplo()
      Object.assign(d.config, o.config)
      return d
    })(),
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
      return structuredClone(m.dados)
    },
    async salvarEmpresa(_loja, dados: Partial<EmpresaH18>, token) {
      await esperar()
      m.chamadas.push({ nome: 'salvarEmpresa', args: [dados, token] })
      exigir(token)
      if (dados.cnpj && !cnpjValido(dados.cnpj)) throw new ErroRpc('cnpj_invalido', 'CNPJ inválido')
      Object.assign(m.dados.empresa, dados)
    },
    async salvarConfig(_loja, dados: Partial<ConfigH18>, token) {
      await esperar()
      m.chamadas.push({ nome: 'salvarConfig', args: [dados, token] })
      exigir(token)
      const c = { ...m.dados.config, ...dados }
      if (c.prazo_vencimento_dias < 1 || c.prazo_vencimento_dias > 120 || c.prazo_max_parcelas > 3 || c.multa_pct > 2 || c.juros_mes_pct > 10) {
        throw new ErroRpc('valor_fora_do_limite', 'Valor fora do limite permitido (vencimento 1 a 120 dias, até 3 parcelas, multa até 2%, juros até 10%)')
      }
      m.dados.config = c
    },
    async fazerBackup(token) {
      await esperar()
      m.chamadas.push({ nome: 'fazerBackup', args: [token] })
      if (!o.backupPronto) throw new ErroRpc('nao_implementado', 'nao_implementado: fazer_backup (precisa de função de borda que gere o arquivo sem as senhas)')
      exigir(token, 'backup.fazer')
      m.dados.backup.ultimo = { criado_em: '2026-11-30T10:00:00-03:00', por: 'Lucas' }
      // O arquivo leva os dados da loja, nunca as senhas.
      const { empresa, config } = m.dados
      return { nome: 'smokehouse-backup-2026-11-30-1000.json', dados: new TextEncoder().encode(JSON.stringify({ empresa, config })), tipo: 'application/json' }
    },
    async impressoras() {
      return []
    },
    async imprimirTeste(papel: PapelTeste, equipamentos) {
      await esperar()
      m.chamadas.push({ nome: 'imprimirTeste', args: [papel, equipamentos] })
      if (o.impressoraFalha) throw new Error('Impressora desligada ou sem papel')
      return { saida: 'navegador' as const }
    },
  }
  return m
}
