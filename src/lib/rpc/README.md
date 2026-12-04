# Contrato com o banco (src/lib/rpc)

Gerado por `scripts/db/gerar-rpc.mjs` a partir do banco da VPS. **Não editar à mão**: a fonte é o comentário de cada função em `supabase/migrations/`.
Dono: `pdv-banco`. Mudança de assinatura passa pelo orquestrador.

## Como usar

```ts
import { finalizarVenda, autorizar, ErroRpc } from '@/lib/rpc'

try {
  const r = await finalizarVenda({ p_venda_id, p_pagamentos: [{ forma_id, valor: 50 }], p_desconto: 0 })
  // r.numero, r.troco ...
} catch (e) {
  if (e instanceof ErroRpc && e.codigo === 'senha_supervisor') {
    const token = await autorizar({ p_acao: 'venda.desconto_acima_limite', p_autorizador_id, p_senha, p_motivo: 'Desconto de 8% acima do limite de 5%' })
    // repete a chamada com p_token_desconto: token
  } else if (e instanceof ErroRpc) {
    mostrar(e.message) // texto da especificação, ex.: "Há venda em andamento", "Senha incorreta"
  }
}
```

- Os argumentos têm os nomes do banco (`p_...`) e são tipados por `src/lib/supabase/tipos.ts` (gerado por `scripts/db/tipos.sh`).
- **Erros**: toda recusa de regra vem como `ErroRpc` com `message` = texto para a tela (da especificação) e `codigo` = código estável (`senha_incorreta`, `muitas_tentativas`, `venda_em_andamento`, `sem_estoque_frente`, `caixa_fechado`, `senha_supervisor`, `senha_administrador`, `nao_implementado`…). Erros de rede, sessão e banco também viram `ErroRpc` (`sem_conexao`, `sessao_expirada`, `sem_permissao`, `repetido`, `valor_invalido`).
- **Senha de outro usuário** (D09): a RPC sensível recusa com `senha_supervisor` ou `senha_administrador` (`detail` = a chave da permissão). A tela pede quem autoriza (`autorizadores({ p_acao })`) e a senha, chama `autorizar(...)` e repete a RPC com o token (uso único, 2 minutos). Quem já tem a permissão passa direto. Tudo fica em `autorizacoes` (quem fez, quem autorizou, ação, registro, hora do servidor).
- **Tentativas de senha** (`autorizar` e `abrir_caixa`): senha errada vem como `ErroRpc('senha_incorreta')` ("Senha incorreta", ou "Senha do administrador incorreta" nas ações de senha do administrador). O banco devolve `null` em vez de lançar, para a tentativa ficar gravada (exceção desfaz a transação), e o wrapper converte: a tela não muda. 5 erros em 15 minutos no mesmo par (quem pede, de quem é a senha), ou 10 do mesmo solicitante em qualquer alvo, bloqueiam com `muitas_tentativas` ("Muitas tentativas. Aguarde 15 minutos"), e a resposta bloqueada nem confere a senha. Vale para quem chamar a RPC direto: um `null` passado como token é recusado ("pede a senha do supervisor").
- **Idempotência**: `sangria`, `suprimento`, `lancar_credito_cliente`, `pagar_conta`, `salvar_conta_pagar` (só na criação), `pagar_comissoes` (e as de estoque e baixa) aceitam `p_uuid_local`. Gere o uuid uma vez por operação e reenvie o mesmo depois de resposta perdida: volta o que já foi feito, sem lançar de novo e sem pedir o token outra vez. O mesmo uuid com outros dados é recusado (`uuid_local_em_uso`).
- **Total conferido** (`pagar_comissoes`): mande em `p_total_esperado` o total que o dono viu na tela. Se o total a receber mudou (comissão nova entre a tela e o clique), o banco recusa com `total_mudou` e não paga nada; o total de agora vem em `ErroRpc.detalhe`. A tela mostra o novo total e o dono confirma de novo, com um uuid novo.
- **Senha** = a senha do login (Auth). Quem ainda não tem conta no Auth (usuário de teste, usuário novo do H19) usa a senha local só para Abrir caixa e autorizar.
- **Hora**: nunca mande data/hora de "agora" ou "hoje". O banco usa `agora()` (fuso America/Recife). Datas que são escolha do operador (vencimento do prazo, período de relatório) vão como `'AAAA-MM-DD'` e são validadas contra a data do servidor.
- **Leitura direta**: telas podem ler tabelas com `supabase.from('...').select()`; a RLS só devolve as lojas que o usuário pode ver. Escrita direta em tabela não existe: tudo por RPC.
- **Site (anon)**: só as RPCs marcadas "público (anon)" abaixo. Nenhuma tabela é legível sem login.

## Tempo real (BD-07)

Publicadas no Realtime: `vendas`, `venda_itens`, `reservas`, `caixas`, `estoque_saldos`, `pedidos_site` (réplica completa, a RLS filtra por loja).
Canal por loja, com Presence para saber quem está em qual terminal:

```ts
const canal = supabase.channel(`loja:${lojaId}`, { config: { presence: { key: terminalId } } })
for (const tabela of ['vendas', 'reservas', 'caixas', 'estoque_saldos']) {
  canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela, filter: `loja_id=eq.${lojaId}` }, (m) => atualizar(tabela, m))
}
canal.on('presence', { event: 'sync' }, () => setTerminais(canal.presenceState()))
canal.subscribe(async (s) => { if (s === 'SUBSCRIBED') await canal.track({ terminal: terminalId, usuario: nome }) })
```

`venda_itens` não tem `loja_id`: filtre por `venda_id=eq.<id>` quando precisar do cupom ao vivo. Os itens reservados por outro terminal aparecem em `reservas` (venda × produto × quantidade); o disponível é `disponivel_frente(produto, loja)`.

## Permissões (chaves para `rota.tsx`)

`tipo_senha` = de quem é a senha pedida quando o usuário não tem a permissão. O administrador principal tem tudo sempre.

| Chave | Função | Senha de | Perfis com a permissão por padrão |
|---|---|---|---|
| `caixa.abrir` | Abrir caixa | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `caixa.fechar` | Fechar caixa | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `caixa.vender` | Vender no DAV (Frente de caixa) | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `nfce.vender` | Vender no NFC-e (Cupom fiscal) | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `caixa.sangria` | Sangria | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `caixa.suprimento` | Suprimento | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `caixa.divergencia` | Lançar divergência no fechamento | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `caixa.desfazer_divergencia` | Desfazer divergência (HOST › Caixas, mesmo dia) | supervisor | Administrador, Gerente, Supervisor de caixa |
| `caixa.configuracoes` | Configurações do caixa | supervisor | Administrador, Gerente, Supervisor de caixa |
| `caixa.credito_cliente` | Lançar crédito do cliente no caixa | administrador | Administrador |
| `venda.cancelar_item` | Cancelar item (quando a configuração pede senha) | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.cancelar_cupom` | Cancelar cupom em andamento (quando pede senha) | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.desconto_acima_limite` | Desconto ou preço abaixo do limite sem senha | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.ver_emitidas` | DAVs emitidos e notas emitidas | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `venda.cancelar_finalizada` | Cancelar venda finalizada | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.alterar_pagamento` | Alterar forma de pagamento de venda finalizada | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.prazo` | Vender a prazo | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `venda.prazo_cliente_vencido` | Liberar prazo para cliente com parcela vencida | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.troca` | Troca | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `venda.devolucao` | Devolução | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa |
| `venda.devolucao_autorizar` | Autorizar devolução (quando a configuração pede senha) | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.troca_fora_prazo` | Troca ou devolução fora do prazo | supervisor | Administrador, Gerente, Supervisor de caixa |
| `venda.importar_nfce` | Importar DAV no NFC-e | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `clientes.ver` | Ver clientes (F1 e HOST › Clientes) | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `clientes.editar` | Cadastrar e editar cliente | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `clientes.credito_ajustar` | Ajustar crédito do cliente | administrador | Administrador |
| `clientes.limite_prazo` | Alterar limite e bloqueio a prazo | administrador | Administrador |
| `clientes.excluir` | Excluir cliente | administrador | Administrador |
| `clientes.regras_etiquetas` | Regras das etiquetas | administrador | Administrador, Gerente |
| `estoque.ver` | Ver estoque (HOST › Estoque) | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `produtos.editar` | Cadastrar e editar produto | supervisor | Administrador, Gerente |
| `estoque.entrada` | Entrada manual de estoque | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `estoque.saida` | Saída manual de estoque | supervisor | Administrador, Gerente, Supervisor de caixa |
| `estoque.transferir` | Transferir entre Frente e Fundo | supervisor | Administrador, Gerente, Supervisor de caixa |
| `estoque.desfazer_transferencia` | Desfazer transferência | administrador | Administrador |
| `estoque.importar_xml` | Importar XML de compra | supervisor | Administrador, Gerente, Faturista |
| `estoque.rastrear` | Rastrear produto | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `financeiro.receber_ver` | Contas a receber (ver) | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `financeiro.baixa` | Dar baixa em parcelas | supervisor | Administrador, Gerente, Faturista |
| `financeiro.desfazer_baixa` | Desfazer baixa (mesmo dia) | administrador | Administrador |
| `financeiro.dispensar_juros` | Dispensar multa e juros | supervisor | Administrador, Gerente, Supervisor de caixa |
| `financeiro.desconto_baixa` | Desconto na baixa acima do limite | supervisor | Administrador, Gerente, Supervisor de caixa |
| `financeiro.pagar` | Contas a pagar | supervisor | Administrador, Gerente, Faturista |
| `financeiro.caixa_geral` | Caixa geral e fluxo de caixa | supervisor | Administrador, Gerente |
| `host.acessar` | Entrar no HOST | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `host.inicio` | HOST › Início | supervisor | Administrador, Gerente, Supervisor de caixa, Faturista |
| `host.caixas` | HOST › Caixas | supervisor | Administrador, Gerente, Supervisor de caixa |
| `config.editar` | HOST › Configurações | administrador | Administrador |
| `config.formas_pagamento` | Formas de pagamento | administrador | Administrador, Gerente |
| `usuarios.gerenciar` | Usuários e permissões | administrador | Administrador |
| `chamados.usar` | Chamados | supervisor | Administrador, Gerente, Supervisor de caixa, Operador de caixa, Faturista |
| `fornecedores.editar` | Fornecedores | supervisor | Administrador, Gerente, Faturista |
| `integracoes.editar` | Integrações | administrador | Administrador |
| `relatorios.ver` | Relatórios | supervisor | Administrador, Gerente, Faturista |
| `backup.fazer` | Fazer backup | administrador | Administrador |
| `lojas.todas` | Ver e operar as duas lojas | administrador | Administrador |
| `fiscal.configurar` | HOST › Fiscal | administrador | Administrador |
| `fiscal.cancelar_nfce` | Cancelar NFC-e | supervisor | Administrador, Gerente, Supervisor de caixa |
| `fiscal.inutilizar` | Inutilizar numeração | administrador | Administrador |
| `fiscal.tratar_denegada` | NFC-e denegada: cancelar a venda (provisório) | administrador | Administrador |
| `loja.painel` | Painel dos donos | administrador | Administrador |
| `loja.pedidos` | Pedidos do site | supervisor | Administrador, Gerente, Supervisor de caixa |
| `loja.equipe` | Colaboradores, metas e comissões | administrador | Administrador, Gerente |

## RPCs (160: 154 prontas)

Não implementadas (assinatura final, o banco responde `nao_implementado`): `cancelar_nfce`, `colaborador_venda_balcao`, `fazer_backup`, `inutilizar_numeracao`.

| RPC | Wrapper | Área | Telas | Situação | Acesso | O que faz |
|---|---|---|---|---|---|---|
| `abandonar_nfce_rejeitada` | `abandonarNfceRejeitada` | fiscal | N07 | pronta | logado | P15: desiste da NFC-e rejeitada (senha do supervisor): a venda é cancelada (estoque e crédito voltam; DAV importado volta a finalizado) e o número fica para inutilizar (fiscal_preparar_inutilizacao). Só vale com a nota rejeitada: pendente é recusada (nfce_pendente, "Consulte a nota na SEFAZ antes de abandonar"), porque a SEFAZ pode ter autorizado sem a resposta chegar. Recusa também rejeição por duplicidade (cStat 204 ou 539: nfce_duplicidade) e nota denegada (nfce_denegada). |
| `abrir_caixa` | `abrirCaixa` | caixa | D01, D23 | pronta | logado | Abre o caixa do usuário fixo do terminal conferindo a senha dele ("Usuário inativo"). Senha errada devolve null e grava a tentativa (o wrapper vira ErroRpc senha_incorreta, "Senha incorreta"). Mesmo limite de tentativas do autorizar (muitas_tentativas). Fundo de troco: o informado ou o sugerido em Regras do caixa. |
| `abrir_chamado` | `abrirChamado` | retaguarda | H20, D11 | pronta | logado | Abre chamado para um usuário ou perfil. Direção conferida no servidor pelo perfil de quem abre: vendedor (operador de caixa) → só supervisor; supervisor → vendedor ou gerente; os demais → qualquer um. Destino ativo e diferente de quem abre (destino_proprio, destino_invalido, destino_nao_permitido); loja conferida (sem_acesso_loja). Grava a abertura no histórico. |
| `abrir_venda` | `abrirVenda` | vendas | D04, N01, D11 | pronta | logado | F7: abre venda no terminal (dav ou nfce). Se já há uma venda vazia, devolve ela. Máximo de 4 abertas por caixa e aplicativo. |
| `agora` | `agora` | base | todas | pronta | público (anon) | Hora do servidor (controlável nos testes com set local app.agora). |
| `ajustar_credito_cliente` | `ajustarCreditoCliente` | clientes | H05 | pronta | logado | Adicionar ou Retirar com motivo; não mexe no caixa; não retira mais que o saldo. Token de clientes.credito_ajustar (senha do administrador). |
| `alterar_forma_pagamento` | `alterarFormaPagamento` | vendas | D16 | pronta | logado | Só DAV finalizado com caixa aberto. Formas novas somam o mesmo total; crédito do cliente e PRAZO ficam. Pede token (venda.alterar_pagamento). |
| `alterar_limite_prazo` | `alterarLimitePrazo` | clientes | H05, H14 | pronta | logado | Limite e bloqueio a prazo (senha do administrador). Limite abaixo do que já deve é aceito e devolve o aviso. |
| `alterar_preco_item` | `alterarPrecoItem` | vendas | D12 | pronta | logado | F10: troca o preço unitário. Desconto acima do limite (do produto ou da loja, padrão 5%) exige token de venda.desconto_acima_limite. |
| `atualizar_chamado` | `atualizarChamado` | retaguarda | H20 | pronta | logado | Em andamento ou concluído, com resposta. Exige chamados.usar e ser de quem abriu ou recebeu. A resposta e cada mudança de situação entram no histórico (chamado_eventos), sem sobrescrever. Concluído não volta (chamado_concluido); concluir grava quem concluiu. |
| `atualizar_pedido` | `atualizarPedido` | loja | O05, O04 | pronta | logado | Gestão/donos: muda a situação (mesmas regras do colaborador; concluir baixa a Frente) e/ou o responsável. |
| `autorizadores` | `autorizadores` | acesso | D09 | pronta | logado | Usuários que podem autorizar a ação (Administrador, Gerente, Supervisor de caixa; só Administrador nas de senha do administrador). |
| `autorizar` | `autorizar` | acesso | D09, D12, D17, D21, H03, H05, H10, H15, N06 | pronta | logado | Confere a senha de quem autoriza e devolve um token de uso único válido por 2 minutos. Senha errada devolve null e grava a tentativa (o wrapper vira ErroRpc senha_incorreta). 5 erros em 15 min por par solicitante e autorizador, 10 por solicitante ou o teto por autorizador bloqueiam com muitas_tentativas (sem conferir a senha). |
| `buscar_clientes` | `buscarClientes` | clientes | D13, D07, D21, D19 | pronta | logado | F1: tipo_busca (cpf, cnpj, telefone, nome, recentes), só nome e telefone; documento_confere quando a busca foi pelo documento. Bolinho: aniversario_dias <= 7. |
| `buscar_produtos` | `buscarProdutos` | estoque | D03, D05, N01, D18, D19, H09, H07 | pronta | logado | Busca do caixa: nome sem acento (por início de palavra; parte do nome se ligado em Configurações), código de barras ou cadastro. exato = Enter lança direto. |
| `cadastrar_cliente` | `cadastrarCliente` | clientes | D14 | pronta | logado | F2: nome; CPF 11 ou CNPJ 14; documento ou telefone com DDD; documento sem repetir; nascimento ISO (a tela converte dd/mm/aaaa). |
| `caixa_geral` | `caixaGeral` | financeiro | H23 | pronta | logado | Lançamentos do caixa geral e fluxo no período (fechamentos por forma, sangrias, suprimentos, baixas, contas pagas). Filtro opcional por operador. |
| `caixas_do_dia` | `caixasDoDia` | caixa | H03, H02 | pronta | logado | Caixas do dia (e os abertos, só hoje) com terminal, operador, abertura, fechamento, vendido (PRAZO líquido) e situação. |
| `cancelar_item` | `cancelarItem` | vendas | D06 | pronta | logado | Cancela o item (o cupom renumera os ativos). Pede token só se Configurações › cancelar item pede senha. |
| `cancelar_nfce` | `cancelarNfce` | fiscal | N06 | nao_implementada | logado | Justificativa com 15+ caracteres, prazo da UF, token de fiscal.cancelar_nfce; evento 110111/110112. |
| `cancelar_venda_aberta` | `cancelarVendaAberta` | vendas | D04, N01 | pronta | logado | F6: cancela o cupom em andamento (registrado como cancelado, sem número). Libera a reserva. |
| `cancelar_venda_finalizada` | `cancelarVendaFinalizada` | vendas | D17, D16 | pronta | logado | Motivo (cliente_desistiu, erro_lancamento, produto_defeito, outro) e token (venda.cancelar_finalizada). Produtos voltam à frente, crédito volta, prazo em aberto cancelado. Bloqueia com devolução ou parcela paga. |
| `clientes_contagens` | `clientesContagens` | clientes | H04 | pronta | logado | Contagem de cada filtro (círculo à direita do botão). |
| `clientes_lista` | `clientesLista` | clientes | H04 | pronta | logado | Tabela do HOST › Clientes. Filtros: todos, vip, recorrentes, sumidos, inativos, aniversariantes. |
| `clientes_quadros` | `clientesQuadros` | clientes | H04 | pronta | logado | Ativos (30 dias), novos no mês, recorrentes e vendas identificadas hoje. |
| `colaborador_assumir_pedido` | `colaboradorAssumirPedido` | loja | C03 | pronta | público (anon) | Público com sessão: assume um pedido sem dono da loja. |
| `colaborador_avancar_pedido` | `colaboradorAvancarPedido` | loja | C03 | pronta | público (anon) | Público com sessão: confirmado → separado → pronto (retirada) ou a_caminho (entrega) → concluido; ou cancelado. Concluir baixa a Frente pelo caminho do PDV (número DAV da loja) e gera a comissão; cancelar solta a reserva. |
| `colaborador_comissoes` | `colaboradorComissoes` | loja | C07 | pronta | público (anon) | Público com sessão: taxa, a receber, prevista, já paga, total no mês e extrato. |
| `colaborador_entrar` | `colaboradorEntrar` | loja | C01 | pronta | público (anon) | Público (anon): PIN do colaborador → sessão de 12 h. Erro vem no campo erro (não em exceção) para a tentativa ficar gravada; 5 erros em 15 min bloqueiam, contados com trava por colaborador (tentativas simultâneas não furam o limite). |
| `colaborador_estoque` | `colaboradorEstoque` | loja | C05 | pronta | público (anon) | Público com sessão: estoque da Frente da loja do colaborador (frente, reservado, disponível, mínimo). |
| `colaborador_inicio` | `colaboradorInicio` | loja | C02, C06 | pronta | público (anon) | Público com sessão: nome, link (slug), meta, vendido e comissão no mês, pedidos ativos e sem dono, tarefas. |
| `colaborador_pedidos` | `colaboradorPedidos` | loja | C02, C03 | pronta | público (anon) | Público com sessão: pedidos do colaborador (ativos, concluidos, todos) ou sem dono da loja, com itens e histórico. |
| `colaborador_sair` | `colaboradorSair` | loja | C02 | pronta | público (anon) | Público (anon): encerra a sessão do PIN. |
| `colaborador_tarefa` | `colaboradorTarefa` | loja | C02 | pronta | público (anon) | Público com sessão: marca ou desmarca tarefa. |
| `colaborador_venda_balcao` | `colaboradorVendaBalcao` | loja | C04 | nao_implementada | público (anon) | Venda no balcão pela área do colaborador. Pendente de decisão (venda fora do caixa do PDV). |
| `config_fiscal` | `configFiscal` | fiscal | H25 | pronta | logado | Configuração fiscal da loja: ambiente, produção liberada (quando e por quem), CSC e certificado (só se existem; nunca o valor), séries por terminal, IBS/CBS, contingências e NFC-e aguardando autorização. |
| `contas_pagar_lista` | `contasPagarLista` | financeiro | D20b, O03, H23 | pronta | logado | Contas a pagar (fornecedor, nota, vencimento, valor, quanto falta). Situação: aberta, paga, cancelada, todas. |
| `contas_receber_lista` | `contasReceberLista` | prazo | H13 | pronta | logado | Clientes a prazo: limite, em aberto, vencido, próximo vencimento, uso do limite e situação. Filtros: todos, em_atraso, vence_semana, bloqueados. |
| `contas_receber_quadros` | `contasReceberQuadros` | prazo | H13 | pronta | logado | Em aberto e Vencido (principal), Vence em 7 dias e Recebido em 30 dias. |
| `creditos_cliente` | `creditosCliente` | clientes | H05, D15 | pronta | logado | Movimentos do crédito (data, valor, origem, documento, quem fez). |
| `dar_baixa` | `darBaixa` | prazo | H15, H16 | pronta | logado | Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo. Dispensar multa e juros usa p_token_dispensa (ou p_token, como antes); desconto acima do limite usa p_token_desconto (duas ações, duas senhas). Idempotente por p_uuid_local: repetir devolve o recibo já emitido. O mesmo uuid com outras parcelas, valor, desconto ou dispensa é recusado (uuid_local_em_uso). |
| `definir_cliente_venda` | `definirClienteVenda` | vendas | D13, D07, N01 | pronta | logado | F1: põe ou tira (null) o cliente da venda aberta. Cliente bloqueado: "Vendas bloqueadas, fale com o gerente". |
| `definir_cpf_nota` | `definirCpfNota` | vendas | N01 | pronta | logado | CPF/CNPJ na nota (NFC-e). Vazio tira. |
| `definir_observacao_venda` | `definirObservacaoVenda` | vendas | D11, D04 | pronta | logado | F9: observação que sai impressa no cupom (até 300 caracteres). |
| `definir_senha_usuario` | `definirSenhaUsuario` | acesso | H19 | pronta | logado | Senha local (bcrypt, mínimo 6 dígitos) para Abrir caixa e Senha do supervisor. A conta para entrar (Auth) é criada pela função de borda usuarios-admin (criar_conta, mínimo 6 do GoTrue). |
| `desfazer_baixa` | `desfazerBaixa` | prazo | H14, H16 | pronta | logado | Só no mesmo dia (hora do servidor), com motivo e senha do administrador. Todas as parcelas do recibo voltam com saldo, multa e juros de antes; o dinheiro sai da conta; recibo fica "Baixa desfeita". |
| `desfazer_divergencia` | `desfazerDivergencia` | caixa | H03 | pronta | logado | Só no mesmo dia em que foi lançada (hora do servidor). O caixa volta a mostrar os valores do sistema. |
| `desfazer_troca` | `desfazerTroca` | vendas | D18, D04 | pronta | logado | Desfaz a troca ainda não usada: produtos saem da frente de novo e o crédito some da venda. |
| `disponivel_frente` | `disponivelFrente` | estoque | D03, D04, D05, N01 | pronta | logado | Frente de loja menos o reservado em vendas abertas de todos os terminais e pedidos do site. |
| `donos_agenda` | `donosAgenda` | loja | O07, O02 | pronta | logado | Compromissos do período (tipos: captacao, reuniao, fornecedor, pagamento, campanha, folga). Só das lojas que o usuário vê (e dos compromissos das duas). |
| `donos_equipe` | `donosEquipe` | loja | O06 | pronta | logado | Colaboradores com loja, meta, comissão (e se é própria), vendido, pedidos, pedidos concluídos e ticket médio no período, comissão a pagar, comissão paga no período e tarefas. |
| `donos_financeiro` | `donosFinanceiro` | loja | O03 | pronta | logado | Receita, descontos, custo real dos produtos, despesas (contas a pagar) por categoria, a pagar (até 500, com a_pagar_total = quantas contas abertas existem) e comissões a pagar. Só das lojas que o usuário vê. |
| `donos_pedido` | `donosPedido` | loja | O05 | pronta | logado | Pedido aberto com itens, histórico e a mensagem do WhatsApp. |
| `donos_pedidos` | `donosPedidos` | loja | O04, H02 | pronta | logado | Pedidos do site (PNZ, LEM ou ALL), filtro por situação (ou ativos) e busca por código ou cliente. |
| `donos_visao_geral` | `donosVisaoGeral` | loja | O02 | pronta | logado | Faturamento (PDV + site) por loja, origem e dia, ticket médio, top 5, pedidos abertos e próximos eventos. Período: hoje, semana, mes, ano. Loja: PNZ, LEM ou ALL. Só das lojas que o usuário vê. |
| `eco_colaborador_do_link` | `ecoColaboradorDoLink` | loja | E15, E09 | pronta | público (anon) | Público (anon): colaborador ativo da loja pelo link (slug do colaborador ou login do usuário do PDV ligado a ele). Vazio se não vale. |
| `email_do_login` | `emailDoLogin` | acesso | H01, C01, O01 | pronta | público (anon) | Login por nome de usuário: devolve o e-mail do Auth (null se não existe ou inativo). |
| `estoque_contagens` | `estoqueContagens` | estoque | H06, H02 | pronta | logado | Contagem dos filtros Todos, Para repor, Inativos. |
| `estoque_desfazer_transferencia` | `estoqueDesfazerTransferencia` | estoque | H10 | pronta | logado | Desfaz itens escolhidos (ou todo o restante com p_item_ids null). Motivo e senha do administrador. Recusa se o produto já saiu do destino. |
| `estoque_entrada` | `estoqueEntrada` | estoque | H09, H08 | pronta | logado | Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem entrar de novo. O mesmo uuid com outra quantidade, motivo ou custo é recusado (uuid_local_em_uso). |
| `estoque_lista` | `estoqueLista` | estoque | H06, H07 | pronta | logado | Lista do local aberto com custo, venda, margem, estoque/mínimo e situação (normal, repor, inativo). Filtros todos, repor, inativos. |
| `estoque_reservado` | `estoqueReservado` | estoque | H07, H06 | pronta | logado | Reservado na Frente somado por produto (vendas abertas de qualquer terminal e pedidos do site), com o saldo da Frente e o disponível. Só produtos com reserva; sem lista de produtos, todos da loja. |
| `estoque_saida` | `estoqueSaida` | estoque | H09, H08 | pronta | logado | Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem sair de novo. O mesmo uuid com outra quantidade ou motivo é recusado (uuid_local_em_uso). |
| `estoque_transferir` | `estoqueTransferir` | estoque | H07 | pronta | logado | Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a transferência já feita, sem mover de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). O mesmo uuid com outros produtos ou quantidades é recusado (uuid_local_em_uso). |
| `excluir_cliente` | `excluirCliente` | clientes | H05 | pronta | logado | Motivo (cadastro_duplicado, cliente_pediu, cadastro_erro, outro) e token de clientes.excluir. Apaga o cadastro; vendas emitidas continuam sem o cliente. Recusa se houver parcela em aberto. |
| `excluir_evento_agenda` | `excluirEventoAgenda` | loja | O07 | pronta | logado | Exclui o compromisso (precisa existir e ser de loja que o usuário vê; o das duas lojas exige ver as duas). |
| `excluir_fornecedor` | `excluirFornecedor` | retaguarda | H21 | pronta | logado | Marca o fornecedor como excluído e tira dos produtos ligados. |
| `extrato_cliente` | `extratoCliente` | prazo | H14 | pronta | logado | Compras a prazo com produtos e parcelas (vencida com multa e juros) e o total em aberto hoje. Cada compra e cada parcela trazem loja_id. Também serve a aba Compras a prazo e a mensagem de cobrança. |
| `fazer_backup` | `fazerBackup` | retaguarda | H18 | nao_implementada | logado | Gera o arquivo de backup sem as senhas (função de borda). Já confere backup.fazer (senha do administrador): quem não pode recebe a recusa de senha antes do nao_implementado. |
| `fechar_caixa` | `fecharCaixa` | caixa | D22 | pronta | logado | Fecha o caixa com a hora do servidor e lança no Caixa geral um registro por forma. Recusa "Há venda em andamento". Fechamento cego: p_valores_informados {"forma_id": valor}. |
| `ficha_cliente` | `fichaCliente` | clientes | D13, H04, H05, D08 | pronta | logado | Etiquetas, cliente desde, compras, total, ticket médio, últimas 5, top 5, observação, crédito, prazo (limite, em aberto, disponível, vencido, bloqueado) e aniversário. |
| `ficha_prazo` | `fichaPrazo` | prazo | H14 | pronta | logado | Cabeçalho da ficha a prazo: limite, em aberto e vencido (principal, somando todas as lojas), bloqueio a prazo e de vendas, disponível (limite − em aberto, 0 se bloqueado) e situação (bloqueado, em_atraso, em_dia). Permissão financeiro.receber_ver. |
| `finalizar_venda` | `finalizarVenda` | vendas | D07, D07b, D08, N01, N02 | pronta | logado | Numa transação: caixa aberto (NFC-e fica aguardando_autorizacao até a SEFAZ autorizar, P15), estoque da frente, formas (troco só em forma que aceita), crédito do cliente, PRAZO (limite, bloqueio, vencida pede token), desconto acima do limite pede token, número da loja (DAV) ou da série do terminal (NFC-e), baixa da frente, pagamentos, títulos e crédito. |
| `fiscal_autorizar_segredos` | `fiscalAutorizarSegredos` | fiscal | H25, fiscal-segredos | pronta | logado | Chamada pela função fiscal-segredos com o JWT de quem está logado antes de gravar CSC ou certificado: confere fiscal.configurar (ou token) e grava em autorizacoes quem trocou. |
| `fiscal_conferir_segredos` | `fiscalConferirSegredos` | fiscal | H25, fiscal-segredos | pronta | logado | Confere (sem gastar o token e sem gravar) se quem está logado pode trocar o CSC ou o certificado: fiscal.configurar direto ou token válido. Devolve {ok, via, usuario_id} para a função de borda repassar a fiscal_gravar_segredos. |
| `fiscal_gravar_segredos` | `fiscalGravarSegredos` | fiscal | H25, servico-fiscal | pronta | só serviço | Só service_role: grava certificado e CSC já cifrados (v1:); validade e titular do certificado vão para fiscal_config. Com p_usuario_id, p_acao (csc ou certificado) e p_token, registra a autorização de quem trocou na mesma transação da gravação (sem permissão nem token válido, não grava nada); sem p_usuario_id segue como antes. |
| `fiscal_gravar_tabelas_rtc` | `fiscalGravarTabelasRtc` | fiscal | H25, servico-fiscal | pronta | só serviço | Só service_role: grava CST, cClassTrib e NCM vigentes com a versão e atualiza a versão em uso. |
| `fiscal_preparar_emissao` | `fiscalPrepararEmissao` | fiscal | N01, N02, N05, N07 | pronta | logado | Payload da NFC-e para o nfe-service (sem segredos), com IBS/CBS por item e hora do servidor. Marca transmitindo_desde e recusa (nfce_transmitindo) uma segunda emissão enquanto a primeira não responde, até fiscal_config.transmissao_expira_seg. |
| `fiscal_preparar_evento` | `fiscalPrepararEvento` | fiscal | N04, N06 | pronta | logado | Consulta ou cancelamento (110111/110112): justificativa 15+, prazo da UF pela hora do servidor, token de fiscal.cancelar_nfce. Devolve o pacote para o serviço. A consulta e o cancelamento devolvem cancelamento_prazo_min, cancelamento_prazo_base (emissao ou autorizacao, parametrizável), cancelavel_ate e agora, para o operador ver o prazo sem fiscal.configurar. Não cancela quando a venda (ou o DAV e as cópias NFC-e dela) tem devolução ou troca não desfeita: venda_com_devolucao_ou_troca. |
| `fiscal_preparar_inutilizacao` | `fiscalPrepararInutilizacao` | fiscal | N07, H25 | pronta | logado | Inutilização de faixa já tirada da série, sem nota autorizada, pendente ou em contingência; token de fiscal.inutilizar. Recusa número cuja venda ainda está aguardando autorização (faixa_aguardando). |
| `fiscal_registrar_evento` | `fiscalRegistrarEvento` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: retorno do evento; cancelamento registrado marca a NFC-e cancelada. Cancelamento registrado marca a NFC-e cancelada e cancela a venda ligada na mesma transação (estoque volta à Frente, crédito volta, parcelas a prazo cancelam, registro em cancelamentos; sem caixa aberto também), com o usuário e o autorizador do evento. Repetir a resposta não faz de novo. |
| `fiscal_registrar_inutilizacao` | `fiscalRegistrarInutilizacao` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: retorno da inutilização; homologada marca as NFC-e rejeitadas da faixa como inutilizadas. |
| `fiscal_registrar_tributos` | `fiscalRegistrarTributos` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: grava os tributos aproximados (Lei 12.741) devolvidos pelo serviço por item. |
| `fiscal_segredos_loja` | `fiscalSegredosLoja` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: segredos cifrados da loja (certificado, senha v1:, CSC v1:, id do CSC) para o nfe-service. |
| `formas_pagamento_caixa` | `formasPagamentoCaixa` | financeiro | D07, D08, D20, D21, H15, N01 | pronta | logado | Formas ativas da loja com a conta onde o dinheiro entra (conta_nome, conta_tipo); PRAZO só com venda a prazo ligada; Crédito do cliente só com saldo (mostra o saldo). |
| `gerar_codigo_barras` | `gerarCodigoBarras` | estoque | H08 | pronta | logado | Código interno começando com 2 (EAN-13), sem conflitar com códigos de fábrica 789. |
| `historico_cliente` | `historicoCliente` | clientes | D15 | pronta | logado | Topo, compras por mês com itens, 10 mais comprados, gasto por mês (12 meses) e como paga. Período: 30d, 90d, 12m, tudo. |
| `hoje` | `hoje` | base | todas | pronta | público (anon) | Data de hoje no fuso da loja (America/Recife). |
| `importar_dav_nfce` | `importarDavNfce` | vendas | N08, D16 | pronta | logado | DAV finalizado vira NFC-e na série do terminal (sem mexer de novo no estoque, crédito ou títulos). DAV passa a importada. |
| `importar_xml_compra` | `importarXmlCompra` | estoque | H12 | pronta | logado | Dá entrada (Fundo por padrão), atualiza custo com histórico, liga código do fornecedor, cria fornecedor se faltar, recusa nota repetida (número + CNPJ) e cria a conta a pagar. Aceita p_token: quem não tem estoque.importar_xml usa a senha de um supervisor (uso único). Recusa nota sem autorização (xml_nao_autorizada), que não é de saída do fornecedor (xml_tipo_nota) ou de outro destinatário (xml_destinatario). |
| `inicio_hoje` | `inicioHoje` | retaguarda | H02 | pronta | logado | Cartão Hoje (vendido, vendas, caixas abertos, produtos para repor), vendas por forma, chamados pendentes do usuário e pedidos do site abertos. |
| `inutilizar_numeracao` | `inutilizarNumeracao` | fiscal | N07, H25 | nao_implementada | logado | Inutiliza faixa de números da série (rejeição abandonada, P15). |
| `itens_para_troca` | `itensParaTroca` | vendas | D18, D19 | pronta | logado | Itens da venda com quanto ainda pode trocar/devolver e o valor pago de fato por unidade. |
| `lancar_credito_cliente` | `lancarCreditoCliente` | caixa | D21 | pronta | logado | Valor vira saldo do cliente e entra no fechamento do caixa (em dinheiro soma na gaveta). Token de caixa.credito_cliente (senha do administrador). Idempotente por p_uuid_local: repetir o mesmo uuid devolve o lançamento já feito, sem creditar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). |
| `lancar_divergencia` | `lancarDivergencia` | caixa | D22 | pronta | logado | Grava forma, valor do sistema, valor contado, motivo, observação, quem e quando. Dinheiro compara com a gaveta. |
| `lancar_item` | `lancarItem` | vendas | D03, D04, D04b, D05, N01 | pronta | logado | Lança o produto (quantidade inteira). Recusa sem estoque na frente com a mensagem do fundo (D05) e devolve o alerta de estoque baixo (P14). |
| `ler_xml_compra` | `lerXmlCompra` | estoque | H12 | pronta | logado | Lê fornecedor, número, data, valor e itens da NF-e e liga cada item pelo código de barras ou pelo código do fornecedor (ligacao: gtin, fornecedor ou nulo) com o custo atual do produto ligado, NCM, CEST e origem de cada item, o destinatário e as conferências (destinatário igual à loja, tpNF 1, protocolo cStat 100/150) em `avisos`. Recusa XML com DOCTYPE/ENTITY, acima de 3 MB, com mais de 25 níveis ou mais de 990 itens. |
| `loja_bairros` | `lojaBairros` | loja | E10 | pronta | público (anon) | Público (anon): bairros atendidos e taxa de entrega da loja. |
| `loja_catalogo` | `lojaCatalogo` | loja | E03, E04, E05, E06, E08, C05 | pronta | público (anon) | Público (anon): produtos ativos e visíveis no site da loja (PNZ ou LEM) com preço, foto e disponível na Frente de loja (frente − reservado, P6). Sem custo. Traz tamanho e tipo_papel (sedas) para o filtro. |
| `loja_categorias` | `lojaCategorias` | loja | E03, E04, E07 | pronta | público (anon) | Público (anon): categorias visíveis no site com a contagem de produtos. |
| `loja_colaborador_link` | `lojaColaboradorLink` | loja | E15, E09 | pronta | público (anon) | Público (anon): resolve o link do colaborador (#pnz-vendedor-carla) para o nome a mostrar. |
| `loja_criar_pedido` | `lojaCriarPedido` | loja | E08, E09, E10, E11, E12, E15 | pronta | público (anon) | Público (anon): registra o pedido como venda aberta com reserva da Frente (P6). Valida 18+, WhatsApp, bairro, estoque; calcula 3 por 2, 5% no Pix e taxa no servidor; sem boleto (P7). Dinheiro com troco_para menor que o total é recusado (troco_insuficiente; troco_invalido se não for número). Colaborador por colaborador_id (de eco_colaborador_do_link) ou pelo link (slug ou login), validado de novo aqui. Devolve código, a mensagem do WhatsApp e o que foi gravado: criado_em (hora do servidor), subtotal, descontos (3 por 2 e Pix), taxa de entrega e os itens (produto, quantidade, preço unitário e total). Idempotente por uuid_local, com trava para dois envios simultâneos; o mesmo uuid com outros itens, quantidades, forma de pagamento ou entrega é recusado (uuid_local_em_uso). |
| `loja_lojas` | `lojaLojas` | loja | E02, E03, E10, E13, E15 | pronta | público (anon) | Público (anon): sigla, nome, nome fantasia, razão social e CNPJ (nulos = "a informar"; Decreto 7.962/2013), cidade/UF, endereço, WhatsApp, descrição, mapa, nota e avaliações do Google, horários, prazo, aberta agora, Pix, 3 por 2, bairros com taxa e se os dados ainda são provisórios. Sem IE e CSC. |
| `loja_pedido_por_uuid` | `lojaPedidoPorUuid` | loja | E12, E11 | pronta | público (anon) | Público (anon): o pedido já criado com esse uuid_local (código, itens, totais, criado_em e mensagem do WhatsApp) ou nenhum. A E12 consulta antes de criar de novo quando a resposta se perdeu e o carrinho mudou. Só pedidos das últimas 24 horas. |
| `meus_chamados` | `meusChamados` | retaguarda | H20, H01 | pronta | logado | Cada usuário vê só os chamados dele (abertos e em andamento, ou concluídos no período), com a última resposta, quem concluiu (concluido_por) e o histórico (eventos: quem, quando e o quê). |
| `minha_sessao` | `minhaSessao` | acesso | todas | pronta | logado | Usuário logado, perfil, lojas visíveis (com cidade e UF), terminal fixo e permissões efetivas. |
| `nfce_atualizar` | `nfceAtualizar` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número. Nota autorizada, cancelada, inutilizada ou denegada não é rebaixada por resposta atrasada. cstat e xmotivo valem como vieram (sem coalesce). p_dh_emi e p_dh_recbto são as horas do XML autorizado. Limpa transmitindo_desde. Nota que passa de autorizada para cancelada (consulta à SEFAZ) fecha o evento de cancelamento pendente e estorna a venda com o usuário e o autorizador do evento. |
| `nfce_pendentes` | `nfcePendentes` | fiscal | servico-fiscal | pronta | só serviço | Só service_role: notas pendentes e em contingência para transmitir. |
| `pagar_comissoes` | `pagarComissoes` | loja | O06, O03 | pronta | logado | Marca como pagas as comissões a receber do colaborador e devolve o total. p_total_esperado (o total que o dono viu): se vier e for diferente do total a receber no momento, recusa total_mudou (detalhe = o total de agora) e não paga. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o total já pago; o uuid com outros dados é recusado (uuid_local_em_uso). Não cria lançamento no Caixa geral. |
| `pagar_conta` | `pagarConta` | financeiro | O03, H23 | pronta | logado | Paga (ou paga parte de) uma conta a pagar, saindo da conta escolhida (existente, ativa e da mesma loja da conta a pagar), na data de hoje. Idempotente por p_uuid_local: repetir o mesmo uuid não paga de novo; o uuid com outros dados é recusado (uuid_local_em_uso). |
| `parcelas_cliente` | `parcelasCliente` | prazo | H14, H15, D08 | pronta | logado | Parcelas com venda, vencimento, dias de atraso, valor, pago, multa, juros, total hoje e loja_id. Filtros: aberto, vencidas, quitadas, todas. |
| `permissoes_efetivas` | `permissoesEfetivas` | acesso | H19 | pronta | logado | Permissões efetivas de um usuário e de onde vêm (perfil, ajuste do usuário, principal). |
| `pre_visualizar_cupom` | `preVisualizarCupom` | vendas | D10, N03 | pronta | logado | Dados da bobina (mesmo formato de venda_detalhe). |
| `previa_cancelamento` | `previaCancelamento` | vendas | D17 | pronta | logado | Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado). NFC-e com nota autorizada (ou em contingência) não cancela por aqui: "Cancele a NFC-e primeiro" (N06); o cancelamento da nota cancela a venda. Devolução e troca não desfeita bloqueiam olhando a família (o DAV importado e as cópias NFC-e dele), não só a própria venda. |
| `produto_detalhe` | `produtoDetalhe` | estoque | H08, D03 | pronta | logado | Cadastro do produto, margem, lucro, markup, saldos da loja, histórico de custo e 3 últimas movimentações. |
| `proxima_nfce` | `proximaNfce` | fiscal | N01, N08 | pronta | logado | Série do terminal e o próximo número (só mostra; o número é tirado em finalizar_venda/importar_dav_nfce). |
| `rastrear_produto` | `rastrearProduto` | estoque | H11, H08 | pronta | logado | Tudo o que movimentou o produto na loja: vendas, cancelamentos, trocas, devoluções, transferências (e desfeitas), entradas, saídas, XML e estoque inicial. Ordenado pela ordem de gravação (seq, a corrente do saldo), do mais novo para o mais antigo. Paginado (p_limite, padrão 500; p_antes_seq = seq da última linha da página anterior); `total` em cada linha diz quantos movimentos casam o filtro. |
| `recibo` | `recibo` | prazo | H16 | pronta | logado | Recibo com os valores do dia em que foi feito, "SUBSTITUI O RECIBO Nº" e "SUBSTITUÍDO PELO RECIBO Nº". |
| `recibos_cliente` | `recibosCliente` | prazo | H14 | pronta | logado | Aba Pagamentos e recibos: parcelas pagas, forma, valor, quem deu baixa e se ainda pode desfazer (mesmo dia). Traz também loja_id, substitui_recibo_id e desfeito_em (quando a baixa foi desfeita). |
| `registrar_acesso` | `registrarAcesso` | acesso | H01, todas-host | pronta | logado | Grava o acesso ao HOST (entrar, sair, tela). |
| `registrar_devolucao` | `registrarDevolucao` | vendas | D19 | pronta | logado | Itens pelo valor pago de fato; prazo abate parcelas em aberto (mais nova primeiro, P10); o resto volta em dinheiro, crédito do cliente (pede cliente) ou outra forma da loja. Faz valer Configurações › devolução (forma_reembolso_fixa). p_reembolso_esperado: recusa (reembolso_mudou) se o reembolso calculado for outro. Idempotente por p_uuid_local. Devolve {id, valor, abatido, reembolsado}. Grava operador e quem autorizou. Venda a prazo: abate as parcelas do DAV também quando a devolução é na cópia NFC-e. Com Configurações › forma original: venda paga com crédito do cliente volta como crédito do cliente; venda só a prazo deixa escolher. O mesmo uuid com outros itens ou outra forma é recusado (uuid_local_em_uso). |
| `registrar_troca` | `registrarTroca` | vendas | D18, D07b | pronta | logado | P11: itens devolvidos pelo valor pago de fato viram crédito de troca na venda aberta. Prazo, ticket e senha conforme Configurações. Troca de venda a prazo ainda não implementada. Idempotente por p_uuid_local (repetir devolve a troca já feita, antes das conferências); trava a venda de origem (for update). O mesmo uuid com outros itens ou quantidades é recusado (uuid_local_em_uso). Venda a prazo conferida pelas parcelas do DAV quando a origem é a cópia NFC-e. |
| `registrar_venda_offline` | `registrarVendaOffline` | vendas | fila-offline, D04, N01 | pronta | logado | Cria e finaliza a venda offline numa transação, idempotente por uuid_local (duplicada = true). Sem PRAZO, crédito do cliente ou de troca. Frente insuficiente: vende o que havia e grava a falta. Caixa fechado ou outra recusa: grava em vendas_offline_pendentes e devolve pendente = true com erro (não lança exceção, para a pendência ficar gravada). |
| `relatorio` | `relatorio` | relatorios | H23, H24 | parcial | logado | Prontos: vendas_periodo (forma de cada venda; faturado e quantidade de pagamentos por forma; totais.total, total_caixa e total_site, pois o pedido do site concluído não tem caixa), produtos_vendidos (margem), sangrias_suprimentos, entrada_saida_estoque, historico_custo, transferencias, precos_alterados. Fechamento usa resumo_caixa. Os demais devolvem nao_implementado. |
| `resumo_caixa` | `resumoCaixa` | caixa | D22, H03, H24 | pronta | logado | Recebido por forma, vendido no DAV e no NFC-e, recebido de clientes, devoluções, sangrias, suprimentos, total, dinheiro na gaveta, divergências, vendas abertas e DAVs sem nota. Fechamento cego: por forma esperado, informado e diferença (dinheiro compara com a gaveta) e informado_total, esperado_total, diferenca_total. |
| `salvar_ajustes_loja` | `salvarAjustesLoja` | loja | O08 | pronta | logado | Comissão %, margem estimada, desconto Pix, 3 por 2, horários e prazo de entrega da loja. Gravar tira a marca de provisório da loja. |
| `salvar_aliquota_sn` | `salvarAliquotaSn` | fiscal | H25 | pronta | logado | Alíquotas efetivas de IBS e CBS do Simples (PGDAS-D) da competência. |
| `salvar_bairro_entrega` | `salvarBairroEntrega` | loja | O08 | pronta | logado | Bairro atendido e taxa de entrega. Edição de bairro que não existe na loja é recusada (bairro_inexistente); nome repetido na loja, bairro_repetido. Gravar tira a marca de provisório do bairro. |
| `salvar_categoria` | `salvarCategoria` | estoque | H08 | pronta | logado | Categoria com NCM sugerido e padrões fiscais (P5). |
| `salvar_cliente` | `salvarCliente` | clientes | H05, H04 | pronta | logado | Identificação, contato e relacionamento (Sempre VIP, bloquear vendas, observação). Valida e-mail, nome sem repetir, dígitos do documento e nascimento no passado. |
| `salvar_colaborador` | `salvarColaborador` | loja | O06, O08 | pronta | logado | Nome, loja (PNZ/LEM), link (slug), PIN 4-6 números (guardado com bcrypt), meta, comissão própria, cor, ativo, usuário do PDV (existente e da loja). Na edição exige acesso à loja atual e à de destino. |
| `salvar_config_fiscal` | `salvarConfigFiscal` | fiscal | H25 | pronta | logado | Ambiente (produção só depois de liberar_producao pelo administrador), id do CSC, opção IBS/CBS, CRT, cAtivSN, datas e chaves do IBS/CBS, ST retido, prazo de cancelamento. CSC e certificado não passam por aqui (fiscal_gravar_segredos, cifrado v1:). Também cancelamento_prazo_base (emissao ou autorizacao) e transmissao_expira_seg (30 a 900). |
| `salvar_configuracoes` | `salvarConfiguracoes` | retaguarda | H18, D11 | pronta | logado | Grava as regras da loja (só os campos enviados). Limites: vencimento 1-120, parcelas 1-3, multa até 2%, juros até 10%. Equipamentos: gaveta pino2, pino5 ou nenhuma; impressoras em windows:NOME (nome solto vira isso), rede:IP[:porta], serial:COM[@baud] ou sistema (gaveta_invalida, impressora_invalida); a coluna também tem check. |
| `salvar_conta_pagar` | `salvarContaPagar` | financeiro | O03, H23 | pronta | logado | Nova conta a pagar ou edição (descrição, categoria, fornecedor, documento, valor, vencimento). Fornecedor precisa existir; o valor não pode ficar abaixo do já pago (igual ao pago fecha a conta). Idempotente na criação por p_uuid_local: repetir o mesmo uuid devolve a conta já criada; o uuid com outros dados é recusado (uuid_local_em_uso). Na edição o uuid é ignorado. |
| `salvar_dados_publicos_loja` | `salvarDadosPublicosLoja` | loja | H18, O08 | pronta | logado | Descrição curta, link do mapa, nota e avaliações do Google. CNPJ e razão social ficam em salvar_empresa. |
| `salvar_empresa` | `salvarEmpresa` | retaguarda | H18 | pronta | logado | Razão social, fantasia, CNPJ (dígitos conferidos), IE, regime, IBPT e endereço da loja. |
| `salvar_evento_agenda` | `salvarEventoAgenda` | loja | O07 | pronta | logado | Novo compromisso ou edição: titulo, tipo, data, hora, loja (PNZ, LEM, ALL), responsável. Compromisso de uma loja exige ver a loja; o das duas (ALL) exige ver as duas. Na edição, sem a chave loja mantém a loja. |
| `salvar_forma_pagamento` | `salvarFormaPagamento` | financeiro | H17 | pronta | logado | Tipo (credito, debito, pix, dinheiro, vale, outro), nome no caixa, maquininha ou conta (da mesma loja, ativa; obrigatória em crédito/débito/PIX), taxa 0-30%, recebe em, troco, parcelamento, ativa. Nome + conta sem repetir. PRAZO e Crédito do cliente só ligam/desligam. |
| `salvar_fornecedor` | `salvarFornecedor` | retaguarda | H21, H12 | pronta | logado | Razão social, CNPJ (dígitos conferidos, sem repetir), contato, telefone (10 ou 11 dígitos com DDD), e-mail, cidade, UF (as 27). |
| `salvar_integracao` | `salvarIntegracao` | retaguarda | H22 | pronta | logado | Grava as opções do cartão (central_fornecedor, central_cliente, pix, contabilidade, backup_nuvem), só as chaves permitidas de cada tipo, validadas (e-mail, chave PIX por tipo com telefone em E.164, conta ativa da loja, horário, dia 1-28, cópias 1-30), mescladas com o que já estava gravado. Recusa mde e qualquer campo com cara de segredo (campo_secreto). A conexão real fica com cada integração. |
| `salvar_marca` | `salvarMarca` | estoque | H08 | pronta | logado | Marca (nome sem repetir). |
| `salvar_permissoes_perfil` | `salvarPermissoesPerfil` | acesso | H19 | pronta | logado | Grava as funções liberadas do perfil e o limite de desconto. |
| `salvar_permissoes_usuario` | `salvarPermissoesUsuario` | acesso | H19 | pronta | logado | Ajustes por usuário: {"chave": true\|false\|null} (null volta ao padrão do perfil). |
| `salvar_produto` | `salvarProduto` | estoque | H08, H12 | pronta | logado | Novo ou edição. Valida descrição única, custo>0, preço>0 e >= custo, atacado <= venda, GTIN com DV e único, NCM 8 dígitos, CEST em 2402/2403. Grava histórico de preço/custo. Estoque inicial só no novo (estoque_inicial, local_inicial). Produto novo com importacao_xml = true (vindo do XML de compra) nasce com visivel_site = false, a menos que visivel_site venha na chamada. Tamanho e tipo de papel (sedas, até 60 caracteres cada) aparecem no filtro do site. |
| `salvar_regras_etiquetas` | `salvarRegrasEtiquetas` | clientes | H04 | pronta | logado | Regras das etiquetas (VIP valor/dias, recorrente semanas, sumido, inativo > sumido, aniversário) e recalcula todos. |
| `salvar_tarefa` | `salvarTarefa` | loja | O06 | pronta | logado | Nova tarefa para o colaborador, edição ou exclusão. O colaborador (ou o dono da tarefa) precisa ser de loja que o usuário vê; tarefa que não existe é recusada (tarefa_inexistente). |
| `salvar_usuario` | `salvarUsuario` | acesso | H19 | pronta | logado | Cria ou edita usuário (nome e login sem repetir, principal protegido, não desativa quem está com caixa aberto). A conta do Auth e a senha ficam com definir_senha_usuario. |
| `sangria` | `sangria` | caixa | D20, D20b | pronta | logado | Valor + justificativa, marcada no caixa. Não passa do dinheiro na gaveta. Destino conta_banco ou pagamento_fornecedor (dá baixa na conta a pagar, P9). Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a sangria já feita, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). |
| `simular_baixa` | `simularBaixa` | prazo | H15 | pronta | logado | Valores de hoje e como fica cada parcela (quitada ou resta). Sem valor: usa o total devido. |
| `suprimento` | `suprimento` | caixa | D20 | pronta | logado | Valor + justificativa, marcado no caixa, com data e operador. Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o suprimento já feito, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). |
| `terminal_info` | `terminalInfo` | caixa | D01, D02, D22, D23, N01 | pronta | logado | Terminal, loja, usuário fixo, caixa aberto, fundo de troco sugerido e aviso das 23:30. |
| `ticket_troca` | `ticketTroca` | vendas | D16 | pronta | logado | Ticket sem preços: T + número da venda e data limite da troca. |
| `transferencias_resumo` | `transferenciasResumo` | estoque | H10 | pronta | logado | Quadros (transferências, unidades, valor a custo, itens desfeitos) e dias com transferência para marcar no calendário. |
| `tratar_nfce_denegada` | `tratarNfceDenegada` | fiscal | N07, N04 | parcial | logado | PROVISÓRIO (aguarda o contador): NFC-e denegada deixava a venda aguardando e o caixa sem fechar. Senha do administrador (fiscal.tratar_denegada): cancela a venda (estoque e crédito voltam), registra a denegação em eventos_fiscais e NÃO inutiliza o número (usado pela SEFAZ). |
| `usuarios_admin_ligar_conta` | `usuariosAdminLigarConta` | acesso | usuarios-admin | pronta | só serviço | Só service_role: liga a conta criada no Auth ao usuário (auth_id e e-mail). |
| `usuarios_admin_preparar` | `usuariosAdminPreparar` | acesso | H19, usuarios-admin | pronta | logado | Chamada pela função de borda usuarios-admin com o JWT de quem está logado: confere usuarios.gerenciar (ou token), usuário, e-mail e senha (mínimo 6 do GoTrue). |
| `usuarios_senhas` | `usuariosSenhas` | acesso | H19 | pronta | logado | Por usuário: tem conta no Auth (entra no sistema) e tem senha (Abrir caixa/autorizar). Sem expor hash. |
| `venda_detalhe` | `vendaDetalhe` | vendas | D16, D10, D17, D18, D19, N04, N08, D15 | pronta | logado | Venda completa: loja (cabeçalho do cupom), terminal, operador, cliente, itens (com cancelados), pagamentos, títulos, cancelamento, devoluções, NFC-e e ticket de troca. |
| `vendas_abertas` | `vendasAbertas` | vendas | D04, N01, D22 | pronta | logado | Vendas abertas do terminal no aplicativo, em ordem (Venda 1, 2…), com itens, total e primeiro nome do cliente. |
| `vendas_emitidas` | `vendasEmitidas` | vendas | D16, N04, N08 | pronta | logado | Lista do período (começa hoje). Filtros: todos, finalizados, cancelados, importados, devolvidos (DAV); autorizadas, canceladas, contingencia, rejeitadas (NFC-e). Busca por número, cliente ou produto. |
