// Só para testes (Vitest e Playwright): um "banco" em memória com as mesmas regras de venda aberta que as
// RPCs (abrir_venda, vendas_abertas, lancar_item, venda_detalhe, buscar_produtos, cancelar_item,
// cancelar_venda_aberta). Serve para dois terminais dividirem o mesmo estado e a reserva da frente.
// Não entra no app: nenhum arquivo da tela importa daqui.

export interface ProdutoFalso {
  id: string
  codigo: number
  descricao: string
  codigo_barras: string
  preco: number
  frente: number
  fundo: number
  minimo: number
  foto_path?: string | null
  /** Limite de desconto do produto (0 ou ausente: vale o da loja). */
  desconto_max?: number
}

interface ItemFalso {
  id: string
  produto_id: string
  quantidade: number
  /** Preço que vale no cupom (F10 muda) e o de tabela (o desconto é contra ele). */
  preco: number
  preco_tabela: number
  /** F10 já autorizado por senha: não pede de novo ao finalizar. */
  autorizado: boolean
  cancelado: boolean
  ordem: number
}

interface VendaFalsa {
  id: string
  terminal_id: string
  loja_id: string
  tipo: 'dav' | 'nfce'
  situacao: 'aberta' | 'cancelada' | 'finalizada' | 'aguardando_autorizacao'
  ordem: number
  numero: number | null
  desconto: number
  acrescimo: number
  troco: number
  credito_troca: number
  observacao: string | null
  pagamentos: { forma_id: string; forma: string; tipo: string; valor: number; parcelas?: number }[]
  finalizada_em: string | null
  cliente: { id: string; nome: string; documento: string | null } | null
  itens: ItemFalso[]
}

export class ErroFalso extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly detalhe?: string,
  ) {
    super(mensagem)
  }
}

export interface FormaFalsa {
  id: string
  nome: string
  tipo: string
  aceita_troco: boolean
}

export const FORMAS_TESTE: FormaFalsa[] = [
  { id: 'f-din', nome: 'Dinheiro', tipo: 'dinheiro', aceita_troco: true },
  { id: 'f-pix', nome: 'Pix', tipo: 'pix', aceita_troco: false },
  { id: 'f-deb', nome: 'Débito', tipo: 'debito', aceita_troco: false },
  { id: 'f-cre', nome: 'Crédito', tipo: 'credito', aceita_troco: false },
  { id: 'f-prz', nome: 'PRAZO', tipo: 'prazo', aceita_troco: false },
  { id: 'f-ccl', nome: 'Crédito do cliente', tipo: 'credito_cliente', aceita_troco: false },
]

/** Limite de desconto sem senha da loja (Configurações › Regras do caixa, padrão 5%). */
export const LIMITE_DESCONTO = 5

export const PRODUTOS_TESTE: ProdutoFalso[] = [
  { id: 'p-6264', codigo: 6264, descricao: 'Seda Zomo King Size Brown', codigo_barras: '7898950236264', preco: 5, frente: 40, fundo: 20, minimo: 6 },
  { id: 'p-4120', codigo: 4120, descricao: 'Papelito Marrom c/ Piteira + Bandeja', codigo_barras: '7898950234120', preco: 15, frente: 12, fundo: 0, minimo: 2 },
  { id: 'p-2210', codigo: 2210, descricao: 'Isqueiro Clipper Largo Estampado', codigo_barras: '8412765522100', preco: 14, frente: 30, fundo: 10, minimo: 5 },
  { id: 'p-5514', codigo: 5514, descricao: 'Essência Zomo Love 66 50 g', codigo_barras: '7898950235514', preco: 18, frente: 9, fundo: 4, minimo: 2 },
  { id: 'p-7702', codigo: 7702, descricao: 'Piteira de vidro Squadafum 6 mm', codigo_barras: '7898950237702', preco: 25, frente: 6, fundo: 2, minimo: 1 },
  { id: 'p-9001', codigo: 9001, descricao: 'Narguilé Triton Mini', codigo_barras: '7898950239001', preco: 189, frente: 1, fundo: 3, minimo: 0 },
]

/** Cliente a prazo do banco de mentira: limite e as parcelas em aberto (o disponível e o vencido saem daí, como em ficha_cliente). */
export interface ClientePrazoFalso {
  limite: number
  bloqueadoPrazo?: boolean
  /** "Bloquear vendas" do cadastro. */
  bloqueado?: boolean
  /** Parcelas em aberto: principal e vencimento ('AAAA-MM-DD'). */
  emAberto?: { valor: number; vencimento: string }[]
}

export interface TituloFalso {
  venda_id: string
  cliente_id: string
  parcela: number
  total_parcelas: number
  vencimento: string
  valor: number
}

export type MudancaFalsa = { tabela: 'vendas' | 'reservas'; venda: { id: string; terminal_id: string; loja_id: string; tipo: string } }

export function criarServidorFalso(produtos: ProdutoFalso[] = PRODUTOS_TESTE, lojaId = 'loja-pnz') {
  const catalogo = produtos.map((p) => ({ ...p }))
  const vendas: VendaFalsa[] = []
  const ouvintes = new Set<(m: MudancaFalsa) => void>()
  let seq = 0
  let numeroDav = 0
  const saldoCliente = new Map<string, number>()
  const tokens = new Map<string, string>() // token -> ação autorizada (uso único)
  // Configurações da loja que o banco consulta (os testes ligam e desligam)
  const config = { sobraViraCredito: true, prazoLigada: true, prazoMaxParcelas: 3, hoje: '2026-12-01' }
  // D08: clientes a prazo, os títulos que as vendas a prazo geraram e as tokens que já passaram dos 2 minutos
  const clientesPrazo = new Map<string, ClientePrazoFalso>()
  const titulos: TituloFalso[] = []
  const tokensVencidos = new Set<string>()
  const tokensUsados = new Set<string>()
  /** Quem fez a venda tem venda.prazo_cliente_vencido (o banco aceita sem a senha de outro). */
  const usuario = { liberaVencido: false }
  // Falhas de rede de mentira: o banco gravou, mas a resposta não chegou
  const falhas = { perderRespostaDoFinalizar: false }
  const centavos = (n: number) => Math.round(n * 100)

  const ativos = (v: VendaFalsa) => v.itens.filter((i) => !i.cancelado)
  const qtd = (v: VendaFalsa) => ativos(v).reduce((s, i) => s + i.quantidade, 0)
  const total = (v: VendaFalsa) => Math.round(ativos(v).reduce((s, i) => s + i.quantidade * i.preco, 0) * 100) / 100
  /** Soma dos itens a preço de tabela (o que a RPC chama de subtotal). */
  const bruto = (v: VendaFalsa) => Math.round(ativos(v).reduce((s, i) => s + i.quantidade * i.preco_tabela, 0) * 100) / 100
  const reservado = (produtoId: string) =>
    vendas.filter((v) => v.situacao === 'aberta').reduce((s, v) => s + ativos(v).filter((i) => i.produto_id === produtoId).reduce((a, i) => a + i.quantidade, 0), 0)

  const avisar = (v: VendaFalsa, reservas = true) => {
    const venda = { id: v.id, terminal_id: v.terminal_id, loja_id: v.loja_id, tipo: v.tipo }
    for (const fn of ouvintes) {
      fn({ tabela: 'vendas', venda })
      if (reservas) fn({ tabela: 'reservas', venda })
    }
  }

  const aberta = (id: string) => {
    const v = vendas.find((x) => x.id === id)
    if (!v) throw new ErroFalso('venda_inexistente', 'Venda não encontrada')
    if (v.situacao !== 'aberta') throw new ErroFalso('venda_nao_aberta', 'Esta venda já foi finalizada ou cancelada')
    return v
  }

  const api = {
    produtos: catalogo,
    vendas,
    assinar(fn: (m: MudancaFalsa) => void) {
      ouvintes.add(fn)
      return () => void ouvintes.delete(fn)
    },

    abrirVenda(terminalId: string, tipo: 'dav' | 'nfce' = 'dav'): string {
      const doTerminal = vendas.filter((v) => v.terminal_id === terminalId && v.tipo === tipo && v.situacao === 'aberta')
      const vazia = doTerminal.find((v) => qtd(v) === 0)
      if (vazia) return vazia.id
      if (doTerminal.length >= 4) throw new ErroFalso('limite_vendas', 'Máximo de 4 vendas abertas por caixa')
      const v: VendaFalsa = {
        id: `venda-${++seq}`, terminal_id: terminalId, loja_id: lojaId, tipo, situacao: 'aberta', ordem: seq, cliente: null, itens: [],
        numero: null, desconto: 0, acrescimo: 0, troco: 0, credito_troca: 0, observacao: null, pagamentos: [], finalizada_em: null,
      }
      vendas.push(v)
      avisar(v, false)
      return v.id
    },

    vendasAbertas(terminalId: string, tipo: 'dav' | 'nfce' = 'dav') {
      return vendas
        .filter((v) => v.terminal_id === terminalId && v.tipo === tipo && v.situacao === 'aberta')
        .sort((a, b) => a.ordem - b.ordem)
        .map((v, i) => ({
          id: v.id,
          posicao: i + 1,
          qtd_itens: qtd(v),
          total: total(v),
          credito_troca: v.credito_troca,
          cliente_id: v.cliente?.id ?? (null as unknown as string),
          cliente_primeiro_nome: v.cliente ? v.cliente.nome.split(' ')[0] : (null as unknown as string),
          aberta_em: new Date(Date.UTC(2026, 11, 1, 13, 0, v.ordem)).toISOString(),
        }))
    },

    lancar(vendaId: string, produtoId: string, quantidade = 1) {
      const v = aberta(vendaId)
      if (!Number.isInteger(quantidade) || quantidade <= 0) throw new ErroFalso('quantidade_invalida', 'Só quantidade inteira maior que zero')
      const p = catalogo.find((x) => x.id === produtoId)
      if (!p) throw new ErroFalso('produto_inativo', 'Produto inativo ou não encontrado')
      const disponivel = p.frente - reservado(p.id)
      if (disponivel < quantidade) {
        const msg =
          disponivel > 0
            ? `Só há ${disponivel} disponível na frente de loja`
            : p.fundo > 0
              ? `Sem estoque na frente de loja. Há ${p.fundo} no fundo de loja: peça a reposição`
              : 'Em falta na frente e no fundo'
        throw new ErroFalso('sem_estoque_frente', msg)
      }
      const item: ItemFalso = { id: `item-${++seq}`, produto_id: p.id, quantidade, preco: p.preco, preco_tabela: p.preco, autorizado: false, cancelado: false, ordem: seq }
      v.itens.push(item)
      avisar(v)
      const resto = disponivel - quantidade
      return {
        item_id: item.id,
        preco_unitario: p.preco,
        total_venda: total(v),
        qtd_itens: qtd(v),
        disponivel_frente: resto,
        minimo_frente: p.minimo,
        alerta_estoque: p.minimo > 0 && resto <= p.minimo ? `${p.descricao} ficou com ${resto} na frente · mínimo ${p.minimo}` : null,
      }
    },

    detalhe(vendaId: string) {
      const v = vendas.find((x) => x.id === vendaId)
      if (!v) throw new ErroFalso('venda_inexistente', 'Venda não encontrada')
      return {
        id: v.id,
        loja_id: v.loja_id,
        terminal_id: v.terminal_id,
        tipo: v.tipo,
        situacao: v.situacao,
        cliente_id: v.cliente?.id ?? null,
        cliente: v.cliente ? { ...v.cliente, telefone: null } : null,
        // NFC-e: o banco copia o documento do cadastro para a nota (definir_cliente_venda, 1060); sem digitado neste servidor falso
        cpf_na_nota: v.tipo === 'nfce' ? (v.cliente?.documento?.replace(/\D/g, '') ?? null) : null,
        qtd_itens: qtd(v),
        numero: v.numero,
        serie: v.tipo === 'nfce' ? 1 : 0,
        nfce: v.tipo === 'nfce' && v.numero ? { id: `nfce-${v.numero}`, serie: 1, numero: v.numero, chave: null, protocolo: null, situacao: 'pendente' } : null,
        subtotal: bruto(v),
        desconto_valor: v.desconto,
        desconto_itens: Math.round((bruto(v) - total(v)) * 100) / 100,
        acrescimo_valor: v.acrescimo,
        total: Math.round((total(v) - v.desconto + v.acrescimo) * 100) / 100,
        troco: v.troco,
        credito_troca: v.credito_troca,
        observacao: v.observacao,
        aberta_em: new Date(Date.UTC(2026, 11, 1, 13, 0, v.ordem)).toISOString(),
        finalizada_em: v.finalizada_em,
        loja: { codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', razao_social: null, cnpj: null, ie: null, endereco: null, numero: null, bairro: null, cidade: 'Petrolina', uf: 'PE', telefone: null, provisorio: true },
        terminal: { numero: Number(v.terminal_id.slice(-2)) || 1, nome: `Terminal ${v.terminal_id.slice(-2)}` },
        operador: 'Arthur',
        caixa_de: 'Arthur',
        pagamentos: v.pagamentos.map((p, i) => ({ id: `pg-${i}`, forma_id: p.forma_id, forma: p.forma, tipo: p.tipo, valor: p.valor, parcelas: 1, ativo: true })),
        itens: v.itens.map((i) => {
          const p = catalogo.find((x) => x.id === i.produto_id)!
          return {
            id: i.id,
            produto_id: p.id,
            codigo: p.codigo,
            descricao: p.descricao,
            unidade: 'UN',
            quantidade: i.quantidade,
            preco_tabela: i.preco_tabela,
            preco_unitario: i.preco,
            total: i.quantidade * i.preco,
            cancelado: i.cancelado,
            criado_em: new Date(Date.UTC(2026, 11, 1, 13, 0, i.ordem)).toISOString(),
          }
        }),
      }
    },

    buscar(texto: string) {
      const t = texto.trim()
      if (!/^\d+$/.test(t)) {
        const n = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        return catalogo.filter((p) => p.descricao.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(n)).map((p) => linhaBusca(p, false))
      }
      return catalogo
        .filter((p) => p.codigo_barras.startsWith(t) || (t.length <= 9 && p.codigo === Number(t)))
        .map((p) => linhaBusca(p, p.codigo_barras === t || (t.length <= 9 && p.codigo === Number(t))))
    },

    cancelarItem(itemId: string) {
      const v = vendas.find((x) => x.itens.some((i) => i.id === itemId))
      if (!v) throw new ErroFalso('item_inexistente', 'Item não encontrado')
      aberta(v.id)
      const it = v.itens.find((i) => i.id === itemId)!
      if (it.cancelado) throw new ErroFalso('item_cancelado', 'Este item já foi cancelado')
      it.cancelado = true
      avisar(v)
    },

    /** F10: mesmas regras de alterar_preco_item (desconto é contra a tabela; acima do limite do item pede token). */
    alterarPreco(itemId: string, preco: number, token?: string | null) {
      const v = vendas.find((x) => x.itens.some((i) => i.id === itemId))
      const it = v?.itens.find((i) => i.id === itemId)
      if (!v || !it || it.cancelado) throw new ErroFalso('item_inexistente', 'Item não encontrado')
      aberta(v.id)
      if (!(preco > 0)) throw new ErroFalso('preco_invalido', 'Informe um preço maior que zero')
      const pct = Math.round((Math.max(centavos(it.preco_tabela) - centavos(preco), 0) / centavos(it.preco_tabela)) * 10000) / 100
      const limite = catalogo.find((x) => x.id === it.produto_id)?.desconto_max || LIMITE_DESCONTO
      let autorizou = false
      if (pct > limite) {
        if (!token || tokens.get(token) !== 'venda.desconto_acima_limite') {
          throw new ErroFalso('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.desconto_acima_limite')
        }
        tokens.delete(token) // uso único
        autorizou = true
      }
      it.preco = preco
      it.autorizado = autorizou
      avisar(v)
      return { desconto_pct: pct, precisou_autorizar: autorizou }
    },

    /** F9: observação do cupom (até 300 caracteres; vazio apaga). */
    definirObservacao(vendaId: string, texto: string) {
      const v = aberta(vendaId)
      v.observacao = texto.trim().slice(0, 300) || null
      avisar(v, false)
    },

    cancelarCupom(vendaId: string) {
      const v = aberta(vendaId)
      v.itens.forEach((i) => (i.cancelado = true))
      v.situacao = 'cancelada'
      avisar(v)
    },

    /** Configurações da loja que mudam o que o banco faz. */
    configurar(novas: Partial<typeof config>) {
      Object.assign(config, novas)
    },

    lerConfig: () => ({ ...config }),

    /** A próxima finalização grava no banco, mas a resposta chega como erro de rede. */
    perderRespostaDoFinalizar() {
      falhas.perderRespostaDoFinalizar = true
    },

    /** Crédito de troca (P11) que a venda traz da troca/devolução. */
    definirCreditoTroca(vendaId: string, valor: number) {
      aberta(vendaId).credito_troca = valor
      avisar(aberta(vendaId))
    },

    saldoDoCliente: (clienteId: string) => saldoCliente.get(clienteId) ?? 0,

    /** Saldo de crédito do cliente (para a forma Crédito do cliente aparecer). */
    definirSaldo(clienteId: string, saldo: number) {
      saldoCliente.set(clienteId, saldo)
    },

    formas(clienteId?: string | null) {
      const saldo = clienteId ? (saldoCliente.get(clienteId) ?? 0) : 0
      return FORMAS_TESTE.filter((f) => (f.tipo !== 'credito_cliente' || saldo > 0) && (f.tipo !== 'prazo' || config.prazoLigada)).map((f, i) => ({
        ...f,
        ordem: i,
        permite_parcelar: f.tipo === 'credito',
        max_parcelas: f.tipo === 'credito' ? 3 : 1,
        saldo_cliente: f.tipo === 'credito_cliente' ? saldo : 0,
      }))
    },

    autorizadores() {
      return [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }]
    },

    /** D08: o cliente passa a ter limite e parcelas em aberto. */
    definirPrazo(clienteId: string, prazo: ClientePrazoFalso) {
      clientesPrazo.set(clienteId, prazo)
    },

    /** Como ficha_cliente.prazo: disponível = limite − em aberto (nunca negativo); vencido = há parcela vencida antes de hoje. */
    prazoDoCliente(clienteId: string) {
      const c = clientesPrazo.get(clienteId)
      if (!c) return null
      const aberto = (c.emAberto ?? []).reduce((s, t) => s + centavos(t.valor), 0)
      return {
        limite: c.limite,
        em_aberto: aberto / 100,
        disponivel: Math.max(centavos(c.limite) - aberto, 0) / 100,
        bloqueado: !!c.bloqueadoPrazo,
        vencido: (c.emAberto ?? []).some((t) => t.vencimento < config.hoje),
        clienteBloqueado: !!c.bloqueado,
      }
    },

    /**
     * ficha_cliente com o limite e as parcelas que este banco de mentira conhece (definirPrazo): limite, em aberto, disponível,
     * bloqueios e vencido. Cliente sem cadastro a prazo aqui: devolve a ficha de base (a da D13 dos testes) como veio.
     */
    comPrazo<F extends { bloqueado: boolean; prazo: object }>(base: F, clienteId: string): F {
      const prazo = api.prazoDoCliente(clienteId)
      if (!prazo) return base
      const { clienteBloqueado, ...resto } = prazo
      return { ...base, bloqueado: clienteBloqueado, prazo: resto }
    },

    titulos,

    /** As autorizações dadas até agora passaram dos 2 minutos: o banco recusa com token_expirado. */
    expirarTokens() {
      for (const t of tokens.keys()) tokensVencidos.add(t)
    },

    /** O usuário que vende tem a permissão de liberar cliente com parcela vencida (supervisor ao caixa). */
    liberarVencidoSemSenha(sim = true) {
      usuario.liberaVencido = sim
    },

    hoje: () => config.hoje,

    autorizar(acao: string, autorizadorId: string, senha: string) {
      if (autorizadorId !== 'u-carla') throw new ErroFalso('autorizador_inexistente', 'Escolha quem autoriza')
      if (senha !== '1234') throw new ErroFalso('senha_incorreta', 'Senha incorreta')
      const t = `tok-${++seq}-${acao}`
      tokens.set(t, acao)
      return t
    },

    /** As mesmas regras de dinheiro, estoque e número de finalizar_venda (0320), numa "transação" só. */
    finalizar(
      vendaId: string,
      pagamentos: { forma_id: string; valor: number }[],
      desconto = 0,
      acrescimo = 0,
      tokenDesconto?: string | null,
      tokenPrazo?: string | null,
      prazo?: { parcelas?: number; primeiro_vencimento?: string } | null,
    ) {
      const v = aberta(vendaId)
      if (!ativos(v).length) throw new ErroFalso('venda_vazia', 'A venda não tem itens')
      for (const pid of new Set(ativos(v).map((i) => i.produto_id))) {
        const p = catalogo.find((x) => x.id === pid)!
        const daVenda = ativos(v).filter((i) => i.produto_id === pid).reduce((s, i) => s + i.quantidade, 0)
        const outros = reservado(pid) - daVenda
        if (p.frente - outros < daVenda) throw new ErroFalso('sem_estoque_frente', `${p.descricao}: Sem estoque na frente de loja`)
      }
      if (desconto < 0 || acrescimo < 0) throw new ErroFalso('valor_invalido', 'Desconto e acréscimo não podem ser negativos')
      // como finalizar_venda: desconto total = descontos dos itens (F10) + F8, contra a soma a preço de tabela
      const bruto0 = centavos(bruto(v))
      const descItens = bruto0 - centavos(total(v))
      const totalV = bruto0 - descItens - centavos(desconto) + centavos(acrescimo)
      if (totalV < 0) throw new ErroFalso('desconto_maior_que_total', 'O desconto não pode passar do total')
      const pct = bruto0 > 0 ? Math.round(((descItens + centavos(desconto)) / bruto0) * 10000) / 100 : 0
      const precisaAut = pct > LIMITE_DESCONTO && (desconto > 0 || ativos(v).some((i) => i.preco < i.preco_tabela && !i.autorizado))
      if (precisaAut) {
        if (!tokenDesconto || tokens.get(tokenDesconto) !== 'venda.desconto_acima_limite') {
          throw new ErroFalso('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.desconto_acima_limite')
        }
        tokens.delete(tokenDesconto) // uso único
      }
      // Crédito de troca (P11) entra primeiro; o que passar do total é a sobra.
      const troca = Math.min(centavos(v.credito_troca), totalV)
      const sobra = centavos(v.credito_troca) - troca
      const restante = totalV - troca
      let pago = 0
      let semTroco = 0
      let trocoMax = 0
      let credito = 0
      let nPrazo = 0
      let valorPrazo = 0
      const gravar: VendaFalsa['pagamentos'] = []
      for (const pg of pagamentos) {
        const f = FORMAS_TESTE.find((x) => x.id === pg.forma_id)
        if (!f) throw new ErroFalso('forma_invalida', 'Forma de pagamento inválida')
        const valor = centavos(pg.valor)
        if (valor <= 0) throw new ErroFalso('valor_invalido', `Informe um valor maior que zero em ${f.nome}`)
        if (f.tipo === 'credito_cliente') {
          if (!v.cliente) throw new ErroFalso('cliente_obrigatorio', 'Crédito do cliente exige o cliente identificado (F1)')
          credito += valor
          if (credito > centavos(saldoCliente.get(v.cliente.id) ?? 0)) throw new ErroFalso('credito_insuficiente', 'O valor passa do saldo do cliente')
        }
        if (f.tipo === 'prazo') {
          nPrazo++
          valorPrazo += valor
        }
        if (f.aceita_troco) trocoMax += valor
        else semTroco += valor
        if (semTroco > restante) throw new ErroFalso('valor_acima_restante', `${f.nome} não aceita troco: o valor não pode passar do restante`)
        pago += valor
        gravar.push({ forma_id: f.id, forma: f.nome, tipo: f.tipo, valor: valor / 100, ...(f.tipo === 'prazo' ? { parcelas: parcelasDoPrazoFalso(prazo) } : {}) })
      }
      if (pago < restante) throw new ErroFalso('pagamento_incompleto', `Falta pagar R$ ${((restante - pago) / 100).toFixed(2).replace('.', ',')}`)
      const troco = pago - restante
      if (troco > trocoMax) throw new ErroFalso('troco_invalido', 'Troco só em forma que aceita troco')
      // PRAZO (D08): as mesmas regras e a mesma ordem de finalizar_venda
      const parcelasPrazo = prazo?.parcelas ?? 1
      const primeiroPrazo = prazo?.primeiro_vencimento ?? somarDiasIso(config.hoje, 30)
      if (nPrazo > 1) throw new ErroFalso('prazo_repetido', 'Só um pagamento PRAZO por venda')
      if (nPrazo === 1) {
        if (!config.prazoLigada) throw new ErroFalso('prazo_desligado', 'Venda a prazo desligada')
        if (!v.cliente) throw new ErroFalso('cliente_obrigatorio', 'Venda a prazo exige o cliente identificado (F1)')
        const c = clientesPrazo.get(v.cliente.id) ?? { limite: 0 }
        const ficha = api.prazoDoCliente(v.cliente.id) ?? { limite: 0, em_aberto: 0, disponivel: 0, vencido: false }
        if (c.bloqueado) throw new ErroFalso('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente')
        if (c.bloqueadoPrazo) throw new ErroFalso('prazo_bloqueado', 'Cliente bloqueado para venda a prazo')
        if (centavos(c.limite) <= 0) throw new ErroFalso('sem_limite', 'Cliente sem limite para venda a prazo')
        if (valorPrazo > centavos(ficha.disponivel)) {
          throw new ErroFalso('acima_do_limite', `Acima do disponível: pode comprar a prazo até R$ ${ficha.disponivel.toFixed(2).replace('.', ',')}`)
        }
        if (ficha.vencido && !usuario.liberaVencido) {
          if (!tokenPrazo) throw new ErroFalso('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.prazo_cliente_vencido')
          if (tokensUsados.has(tokenPrazo)) throw new ErroFalso('token_usado', 'Esta autorização já foi usada. Peça a senha de novo')
          if (tokens.get(tokenPrazo) !== 'venda.prazo_cliente_vencido') throw new ErroFalso('token_invalido', 'Autorização inválida. Peça a senha de novo')
          if (tokensVencidos.has(tokenPrazo)) throw new ErroFalso('token_expirado', 'A autorização expirou. Peça a senha de novo')
        }
        if (parcelasPrazo < 1 || parcelasPrazo > config.prazoMaxParcelas) throw new ErroFalso('parcelas_invalidas', `Parcelas: até ${config.prazoMaxParcelas}x`)
        if (primeiroPrazo <= config.hoje || primeiroPrazo > somarDiasIso(config.hoje, 120)) {
          throw new ErroFalso('vencimento_invalido', 'O primeiro vencimento precisa ser depois de hoje e até 120 dias')
        }
      }
      if (sobra > 0 && config.sobraViraCredito && !v.cliente) throw new ErroFalso('cliente_obrigatorio', 'A sobra da troca vira crédito: identifique o cliente (F1)')
      // passou tudo: número da loja, baixa da frente, pagamentos, crédito
      const numero = ++numeroDav
      if (nPrazo === 1) {
        if (tokenPrazo && clientesPrazo.get(v.cliente!.id) && api.prazoDoCliente(v.cliente!.id)!.vencido && !usuario.liberaVencido) {
          tokens.delete(tokenPrazo) // uso único
          tokensUsados.add(tokenPrazo)
        }
        // cada parcela vira um título do cliente; a última leva o resto dos centavos (como finalizar_venda)
        const cada = Math.round(valorPrazo / parcelasPrazo)
        for (let i = 1; i <= parcelasPrazo; i++) {
          titulos.push({
            venda_id: v.id,
            cliente_id: v.cliente!.id,
            parcela: i,
            total_parcelas: parcelasPrazo,
            vencimento: somarMesesIso(primeiroPrazo, i - 1),
            valor: (i < parcelasPrazo ? cada : valorPrazo - cada * (parcelasPrazo - 1)) / 100,
          })
        }
      }
      for (const it of ativos(v)) catalogo.find((x) => x.id === it.produto_id)!.frente -= it.quantidade
      // Desligada a configuração, a sobra da troca soma ao troco (finalizar_venda) em vez de virar crédito do cliente
      const sobraCredito = config.sobraViraCredito ? sobra : 0
      const trocoFinal = troco + (config.sobraViraCredito ? 0 : sobra)
      if (v.cliente && (credito || sobraCredito)) saldoCliente.set(v.cliente.id, Math.round(((saldoCliente.get(v.cliente.id) ?? 0) * 100 - credito + sobraCredito)) / 100)
      Object.assign(v, { situacao: v.tipo === 'nfce' ? 'aguardando_autorizacao' : 'finalizada', numero, desconto, acrescimo, troco: trocoFinal / 100, pagamentos: gravar, finalizada_em: new Date(Date.UTC(2026, 11, 1, 13, 30)).toISOString() })
      avisar(v)
      // o banco gravou, mas a resposta se perdeu no caminho (a tela precisa reler a venda)
      if (falhas.perderRespostaDoFinalizar) {
        falhas.perderRespostaDoFinalizar = false
        throw new ErroFalso('sem_conexao', 'Sem conexão com o servidor')
      }
      return { venda_id: v.id, tipo: v.tipo, numero, serie: v.tipo === 'nfce' ? 1 : 0, total: totalV / 100, troco: trocoFinal / 100, sobra_credito: sobraCredito / 100, nfce_id: v.tipo === 'nfce' ? `nfce-${numero}` : null }
    },

    definirCliente(vendaId: string, cliente: VendaFalsa['cliente']) {
      const v = aberta(vendaId)
      v.cliente = cliente
      avisar(v, false)
    },
  }

  function linhaBusca(p: ProdutoFalso, exato: boolean) {
    const r = reservado(p.id)
    return {
      id: p.id,
      codigo: p.codigo,
      codigo_formatado: String(p.codigo).padStart(6, '0'),
      descricao: p.descricao,
      unidade: 'UN',
      codigo_barras: p.codigo_barras,
      preco_venda: p.preco,
      preco_atacado: null as unknown as number,
      qtd_min_atacado: null as unknown as number,
      desconto_max_pct: p.desconto_max ?? 0,
      foto_path: (p.foto_path ?? null) as unknown as string,
      categoria: 'Acessórios',
      marca: 'Zomo',
      frente: p.frente,
      fundo: p.fundo,
      reservado: r,
      disponivel: Math.max(p.frente - r, 0),
      minimo_frente: p.minimo,
      exato,
    }
  }

  return api
}

/** Só para o banco de mentira (o app calcula as datas em D08/calculo.ts, e os testes comparam as duas contas). */
function parcelasDoPrazoFalso(prazo?: { parcelas?: number } | null) {
  return prazo?.parcelas ?? 1
}
function somarDiasIso(iso: string, dias: number) {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10)
}
function somarMesesIso(iso: string, meses: number) {
  const [a, m, d] = iso.split('-').map(Number)
  const alvo = a * 12 + (m - 1) + meses
  const ano = Math.floor(alvo / 12)
  const mes = (alvo % 12) + 1
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

export type ServidorFalso = ReturnType<typeof criarServidorFalso>
