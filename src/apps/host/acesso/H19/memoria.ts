// Fonte em memória da H19 (testes e vitrine): mesmos dados de exemplo do FigCraft e as mesmas recusas do
// banco (nome repetido, administrador protegido, caixa aberto, senha do administrador com token de uso único).
import { ErroRpc } from '@/lib/rpc'
import type { FonteH19 } from './fonte'
import type { AjustesUsuario, DadosH19, PerfilH19, PermissaoH19, UsuarioH19 } from './tipos'

type Linha = [chave: string, area: string, descricao: string, admin?: 1]

// Catálogo igual ao de supabase/migrations/0100_empresa_acesso.sql.
const CATALOGO: Linha[] = [
  ['caixa.abrir', 'caixa', 'Abrir caixa'],
  ['caixa.fechar', 'caixa', 'Fechar caixa'],
  ['caixa.vender', 'caixa', 'Vender no DAV (Frente de caixa)'],
  ['nfce.vender', 'caixa', 'Vender no NFC-e (Cupom fiscal)'],
  ['caixa.sangria', 'caixa', 'Sangria'],
  ['caixa.suprimento', 'caixa', 'Suprimento'],
  ['caixa.divergencia', 'caixa', 'Lançar divergência no fechamento'],
  ['caixa.desfazer_divergencia', 'caixa', 'Desfazer divergência (HOST › Caixas, mesmo dia)'],
  ['caixa.configuracoes', 'caixa', 'Configurações do caixa'],
  ['caixa.credito_cliente', 'caixa', 'Lançar crédito do cliente no caixa', 1],
  ['venda.cancelar_item', 'venda', 'Cancelar item (quando a configuração pede senha)'],
  ['venda.cancelar_cupom', 'venda', 'Cancelar cupom em andamento (quando pede senha)'],
  ['venda.desconto_acima_limite', 'venda', 'Desconto ou preço abaixo do limite sem senha'],
  ['venda.ver_emitidas', 'venda', 'DAVs emitidos e notas emitidas'],
  ['venda.cancelar_finalizada', 'venda', 'Cancelar venda finalizada'],
  ['venda.alterar_pagamento', 'venda', 'Alterar forma de pagamento de venda finalizada'],
  ['venda.prazo', 'venda', 'Vender a prazo'],
  ['venda.prazo_cliente_vencido', 'venda', 'Liberar prazo para cliente com parcela vencida'],
  ['venda.troca', 'venda', 'Troca'],
  ['venda.devolucao', 'venda', 'Devolução'],
  ['venda.devolucao_autorizar', 'venda', 'Autorizar devolução (quando a configuração pede senha)'],
  ['venda.troca_fora_prazo', 'venda', 'Troca ou devolução fora do prazo'],
  ['venda.importar_nfce', 'venda', 'Importar DAV no NFC-e'],
  ['clientes.ver', 'clientes', 'Ver clientes (F1 e HOST › Clientes)'],
  ['clientes.editar', 'clientes', 'Cadastrar e editar cliente'],
  ['clientes.credito_ajustar', 'clientes', 'Ajustar crédito do cliente', 1],
  ['clientes.limite_prazo', 'clientes', 'Alterar limite e bloqueio a prazo', 1],
  ['clientes.excluir', 'clientes', 'Excluir cliente', 1],
  ['clientes.regras_etiquetas', 'clientes', 'Regras das etiquetas', 1],
  ['estoque.ver', 'estoque', 'Ver estoque (HOST › Estoque)'],
  ['produtos.editar', 'estoque', 'Cadastrar e editar produto'],
  ['estoque.entrada', 'estoque', 'Entrada manual de estoque'],
  ['estoque.saida', 'estoque', 'Saída manual de estoque'],
  ['estoque.transferir', 'estoque', 'Transferir entre Frente e Fundo'],
  ['estoque.desfazer_transferencia', 'estoque', 'Desfazer transferência', 1],
  ['estoque.importar_xml', 'estoque', 'Importar XML de compra'],
  ['estoque.rastrear', 'estoque', 'Rastrear produto'],
  ['financeiro.receber_ver', 'financeiro', 'Contas a receber (ver)'],
  ['financeiro.baixa', 'financeiro', 'Dar baixa em parcelas'],
  ['financeiro.desfazer_baixa', 'financeiro', 'Desfazer baixa (mesmo dia)', 1],
  ['financeiro.dispensar_juros', 'financeiro', 'Dispensar multa e juros'],
  ['financeiro.desconto_baixa', 'financeiro', 'Desconto na baixa acima do limite'],
  ['financeiro.pagar', 'financeiro', 'Contas a pagar'],
  ['financeiro.caixa_geral', 'financeiro', 'Caixa geral e fluxo de caixa'],
  ['host.acessar', 'host', 'Entrar no HOST'],
  ['host.inicio', 'host', 'HOST › Início'],
  ['host.caixas', 'host', 'HOST › Caixas'],
  ['config.editar', 'host', 'HOST › Configurações', 1],
  ['config.formas_pagamento', 'host', 'Formas de pagamento', 1],
  ['usuarios.gerenciar', 'host', 'Usuários e permissões', 1],
  ['chamados.usar', 'host', 'Chamados'],
  ['fornecedores.editar', 'host', 'Fornecedores'],
  ['integracoes.editar', 'host', 'Integrações', 1],
  ['relatorios.ver', 'host', 'Relatórios'],
  ['backup.fazer', 'host', 'Fazer backup', 1],
  ['lojas.todas', 'host', 'Ver e operar as duas lojas', 1],
  ['fiscal.configurar', 'fiscal', 'HOST › Fiscal', 1],
  ['fiscal.cancelar_nfce', 'fiscal', 'Cancelar NFC-e'],
  ['fiscal.inutilizar', 'fiscal', 'Inutilizar numeração', 1],
  ['loja.painel', 'loja', 'Painel dos donos', 1],
  ['loja.pedidos', 'loja', 'Pedidos do site'],
  ['loja.equipe', 'loja', 'Colaboradores, metas e comissões', 1],
]

export const PERMISSOES_EXEMPLO: PermissaoH19[] = CATALOGO.map(([chave, area, descricao, admin], i) => ({
  chave,
  area,
  descricao,
  tipo_senha: admin ? 'administrador' : 'supervisor',
  ordem: i,
}))

export const PERFIS_EXEMPLO: PerfilH19[] = [
  { id: 'perfil-adm', codigo: 'administrador', nome: 'Administrador', eh_administrador: true, autoriza_caixa: true, limite_desconto: 100, ordem: 1 },
  { id: 'perfil-ger', codigo: 'gerente', nome: 'Gerente', eh_administrador: false, autoriza_caixa: true, limite_desconto: 20, ordem: 2 },
  { id: 'perfil-sup', codigo: 'supervisor_caixa', nome: 'Supervisor de caixa', eh_administrador: false, autoriza_caixa: true, limite_desconto: 10, ordem: 3 },
  { id: 'perfil-op', codigo: 'operador_caixa', nome: 'Operador de caixa', eh_administrador: false, autoriza_caixa: false, limite_desconto: 5, ordem: 4 },
  { id: 'perfil-fat', codigo: 'faturista', nome: 'Faturista', eh_administrador: false, autoriza_caixa: false, limite_desconto: 5, ordem: 5 },
]

const SUPERVISOR = 'caixa.abrir caixa.fechar caixa.vender nfce.vender caixa.sangria caixa.suprimento caixa.divergencia caixa.desfazer_divergencia caixa.configuracoes venda.cancelar_item venda.cancelar_cupom venda.desconto_acima_limite venda.ver_emitidas venda.cancelar_finalizada venda.alterar_pagamento venda.prazo venda.prazo_cliente_vencido venda.troca venda.devolucao venda.devolucao_autorizar venda.troca_fora_prazo venda.importar_nfce clientes.ver clientes.editar estoque.ver estoque.rastrear financeiro.receber_ver financeiro.dispensar_juros financeiro.desconto_baixa host.acessar host.inicio host.caixas chamados.usar fiscal.cancelar_nfce loja.pedidos'
const OPERADOR = 'caixa.abrir caixa.fechar caixa.vender nfce.vender caixa.sangria caixa.suprimento caixa.divergencia venda.ver_emitidas venda.prazo venda.troca venda.devolucao venda.importar_nfce clientes.ver clientes.editar chamados.usar'
const FATURISTA = 'nfce.vender venda.ver_emitidas venda.importar_nfce clientes.ver clientes.editar estoque.ver estoque.entrada estoque.importar_xml estoque.rastrear financeiro.receber_ver financeiro.baixa financeiro.pagar host.acessar host.inicio relatorios.ver chamados.usar fornecedores.editar'

export function perfilPermissoesPadrao(): Record<string, string[]> {
  return {
    'perfil-adm': PERMISSOES_EXEMPLO.map((p) => p.chave),
    'perfil-ger': PERMISSOES_EXEMPLO.filter((p) => p.tipo_senha === 'supervisor' || ['config.formas_pagamento', 'clientes.regras_etiquetas', 'loja.equipe'].includes(p.chave)).map((p) => p.chave),
    'perfil-sup': SUPERVISOR.split(' '),
    'perfil-op': OPERADOR.split(' '),
    'perfil-fat': FATURISTA.split(' '),
  }
}

export const LOJAS_EXEMPLO = [
  { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ' },
  { id: 'loja-lem', codigo: 'LEM', nome: 'Smoke House LEM' },
]

export const TERMINAIS_EXEMPLO = [
  { id: 'term-pnz-01', loja_id: 'loja-pnz', numero: 1, nome: 'Terminal 01', ativo: true },
  { id: 'term-pnz-02', loja_id: 'loja-pnz', numero: 2, nome: 'Terminal 02', ativo: true },
  { id: 'term-lem-01', loja_id: 'loja-lem', numero: 1, nome: 'Terminal 01', ativo: true },
  { id: 'term-lem-02', loja_id: 'loja-lem', numero: 2, nome: 'Terminal 02', ativo: true },
]

const u = (id: string, nome: string, perfil: string, extra: Partial<UsuarioH19> = {}): UsuarioH19 => ({
  id,
  nome,
  login: nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''),
  email: null,
  perfil_id: perfil,
  loja_id: 'loja-pnz',
  terminal_fixo_id: null,
  principal: false,
  ativo: true,
  auth_id: null,
  ...extra,
})

export function usuariosExemplo(): UsuarioH19[] {
  return [
    u('u-lucas', 'Lucas', 'perfil-adm', { principal: true, loja_id: null, login: 'admin', email: 'direcao@exemplo.test', auth_id: 'auth-lucas' }),
    u('u-marcos', 'Marcos', 'perfil-ger', { loja_id: null, email: 'marcos@exemplo.test', auth_id: 'auth-marcos' }),
    u('u-carla', 'Carla', 'perfil-sup'),
    u('u-arthur', 'Arthur', 'perfil-op', { terminal_fixo_id: 'term-pnz-01' }),
    u('u-ana', 'Ana', 'perfil-op', { terminal_fixo_id: 'term-pnz-02' }),
    u('u-julia', 'Júlia', 'perfil-fat', { ativo: false }),
  ]
}

export interface OpcoesMemoria {
  /** Quem está logado não tem usuarios.gerenciar: toda gravação pede a senha do administrador. */
  pedeSenha?: boolean
  /** definir_senha_usuario já implementado (padrão: responde nao_implementado, como o banco hoje). */
  senhaPronta?: boolean
  /** Função de borda usuarios-admin já existe (padrão: não existe). */
  contaPronta?: boolean
  /** Atraso de cada chamada, em ms. */
  atraso?: number
}

export interface FonteMemoria extends FonteH19 {
  estado: DadosH19 & { ajustes: Record<string, AjustesUsuario>; senhas: Record<string, string>; tokens: Map<string, { acao: string; usado: boolean }> }
  chamadas: { nome: string; args: unknown[] }[]
}

export function criarFonteMemoria(o: OpcoesMemoria = {}): FonteMemoria {
  const estado: FonteMemoria['estado'] = {
    usuarios: usuariosExemplo(),
    perfis: PERFIS_EXEMPLO.map((p) => ({ ...p })),
    permissoes: PERMISSOES_EXEMPLO,
    perfilPermissoes: perfilPermissoesPadrao(),
    lojas: LOJAS_EXEMPLO,
    terminais: TERMINAIS_EXEMPLO,
    comCaixaAberto: ['u-arthur', 'u-ana'],
    ajustes: { 'u-carla': { 'relatorios.ver': true } },
    senhas: { 'u-lucas': '1234', 'u-marcos': '4321' },
    tokens: new Map(),
  }
  const chamadas: FonteMemoria['chamadas'] = []
  let seq = 0

  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const registrar = (nome: string, ...args: unknown[]) => chamadas.push({ nome, args })

  function exigirToken(token: string | null) {
    if (!o.pedeSenha) return
    if (!token) throw new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador', 'usuarios.gerenciar')
    const t = estado.tokens.get(token)
    if (!t || t.acao !== 'usuarios.gerenciar') throw new ErroRpc('token_invalido', 'Autorização inválida. Peça a senha de novo')
    if (t.usado) throw new ErroRpc('token_usado', 'Esta autorização já foi usada. Peça a senha de novo')
    t.usado = true
  }

  const copia = (): DadosH19 => ({
    usuarios: estado.usuarios.map((x) => ({ ...x })),
    perfis: estado.perfis.map((x) => ({ ...x })),
    permissoes: estado.permissoes,
    perfilPermissoes: Object.fromEntries(Object.entries(estado.perfilPermissoes).map(([k, v]) => [k, [...v]])),
    lojas: estado.lojas,
    terminais: estado.terminais,
    comCaixaAberto: [...estado.comCaixaAberto],
  })

  return {
    estado,
    chamadas,
    async carregar() {
      await esperar()
      registrar('carregar')
      return copia()
    },
    async ajustesDoUsuario(id) {
      await esperar()
      registrar('ajustesDoUsuario', id)
      return { ...(estado.ajustes[id] ?? {}) }
    },
    async salvarUsuario(d, token) {
      await esperar()
      registrar('salvarUsuario', d, token)
      exigirToken(token)
      const nome = d.nome.trim()
      const login = d.login.trim().toLowerCase()
      if (!nome) throw new ErroRpc('nome_obrigatorio', 'Informe o nome')
      if (estado.usuarios.some((x) => x.id !== d.id && x.nome.toLowerCase() === nome.toLowerCase())) throw new ErroRpc('nome_repetido', 'Já existe um usuário com esse nome')
      if (estado.usuarios.some((x) => x.id !== d.id && x.login.toLowerCase() === login)) throw new ErroRpc('login_repetido', 'Já existe um usuário com esse login')
      if (d.terminalId && d.lojaId && !estado.terminais.some((t) => t.id === d.terminalId && t.loja_id === d.lojaId)) throw new ErroRpc('terminal_outra_loja', 'O terminal fixo é de outra loja')
      let id = d.id
      if (!id) {
        id = `u-novo-${++seq}`
        estado.usuarios.push({ id, nome, login, email: d.email.trim() || null, perfil_id: d.perfilId, loja_id: d.lojaId, terminal_fixo_id: d.terminalId, principal: false, ativo: d.ativo, auth_id: null })
      } else {
        const atual = estado.usuarios.find((x) => x.id === id)
        if (!atual) throw new ErroRpc('usuario_inexistente', 'Usuário não encontrado')
        if (atual.principal && (!d.ativo || d.perfilId !== atual.perfil_id)) throw new ErroRpc('principal_protegido', 'O administrador não pode ser desativado nem mudar de perfil')
        if (atual.ativo && !d.ativo && estado.comCaixaAberto.includes(atual.id)) throw new ErroRpc('caixa_aberto', 'Quem está com o caixa aberto não pode ser desativado')
        Object.assign(atual, { nome, login, email: d.email.trim() || atual.email, perfil_id: d.perfilId, loja_id: d.lojaId, terminal_fixo_id: d.terminalId, ativo: d.ativo })
      }
      // usuário fixo do terminal acompanha o cadastro (como o banco faz em terminais.usuario_fixo_id)
      if (d.terminalId) for (const x of estado.usuarios) if (x.id !== id && x.terminal_fixo_id === d.terminalId) x.terminal_fixo_id = null
      return id
    },
    async definirSenha(id, senha, token) {
      await esperar()
      registrar('definirSenha', id, senha, token)
      if (!o.senhaPronta) throw new ErroRpc('nao_implementado', 'nao_implementado: definir_senha_usuario (precisa da função de borda usuarios-admin com a service role para criar a conta no Auth)')
      exigirToken(token)
      if (senha.length < 4) throw new ErroRpc('senha_curta', 'A senha precisa ter no mínimo 4 dígitos')
      estado.senhas[id] = senha
    },
    async criarConta(p) {
      await esperar()
      registrar('criarConta', p)
      if (!o.contaPronta) throw new ErroRpc('nao_implementado', 'A conta para entrar na Retaguarda ainda não pode ser criada: falta a função usuarios-admin no servidor')
      const alvo = estado.usuarios.find((x) => x.id === p.usuario_id)
      if (alvo) Object.assign(alvo, { auth_id: `auth-${alvo.id}`, email: p.email })
    },
    async salvarPermissoesPerfil(perfilId, chaves, limite, token) {
      await esperar()
      registrar('salvarPermissoesPerfil', perfilId, chaves, limite, token)
      exigirToken(token)
      const pf = estado.perfis.find((p) => p.id === perfilId)
      if (!pf) throw new ErroRpc('perfil_invalido', 'Perfil não encontrado')
      estado.perfilPermissoes[perfilId] = pf.eh_administrador ? estado.permissoes.map((p) => p.chave) : [...chaves]
      if (limite != null) {
        if (limite < 0 || limite > 100) throw new ErroRpc('limite_invalido', 'Limite de desconto entre 0 e 100%')
        pf.limite_desconto = limite
      }
    },
    async salvarAjustes(id, ajustes, token) {
      await esperar()
      registrar('salvarAjustes', id, ajustes, token)
      exigirToken(token)
      const atual = { ...(estado.ajustes[id] ?? {}) }
      for (const [k, v] of Object.entries(ajustes)) {
        if (v === null) delete atual[k]
        else atual[k] = v
      }
      estado.ajustes[id] = atual
    },
    async autorizadores(acao) {
      await esperar()
      registrar('autorizadores', acao)
      return estado.usuarios
        .filter((x) => x.ativo && (x.principal || x.perfil_id === 'perfil-adm'))
        .map((x) => ({ id: x.id, nome: x.nome, perfil: estado.perfis.find((p) => p.id === x.perfil_id)?.nome ?? '' }))
    },
    async autorizar(acao, autorizadorId, senha) {
      await esperar()
      registrar('autorizar', acao, autorizadorId)
      if (estado.senhas[autorizadorId] !== senha) throw new ErroRpc('senha_incorreta', 'Senha do administrador incorreta')
      const tok = `tok-${++seq}`
      estado.tokens.set(tok, { acao, usado: false })
      return tok
    },
  }
}
