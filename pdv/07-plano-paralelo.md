# Plano paralelo: uma tela por agente, junção no orquestrador

Prazo do projeto inteiro (Smoke House Gestão e Smoke House Loja): **09/12/2026**. Todo o trabalho é feito pelos agentes do projeto (`.claude/agents/pdv-*` e `eco-*`). Os devs rodam os orquestradores e cuidam só do que exige uma pessoa: pedidos ao cliente, certificado A1, credenciamentos e acesso à VPS.

## A ideia

1. **Onda 0 congela os contratos.** Antes de qualquer tela saem: as assinaturas de todas as RPCs e os tipos gerados, os componentes da direção visual, as molduras (caixa, HOST, loja) e os dados de teste. Daí em diante, uma tela não precisa esperar a outra: ela depende do contrato, não da tela vizinha.
2. **Cada tela sem dependência vira uma instância de agente.** O agente dono da área (ex.: `pdv-venda`) roda várias vezes ao mesmo tempo, uma instância por tela, cada uma no seu worktree e no seu branch `tela/<código>`.
3. **Telas que dependem de outra entram na onda seguinte**, partindo do que já foi juntado.
4. **O orquestrador junta no fim de cada onda**, testa o conjunto e libera a próxima. No dia 09/12 ele valida o produto inteiro.

```
 onda 0: contratos ─▶ onda 1: telas independentes (1 agente por tela) ─▶ junção ─▶ onda 2 ─▶ junção ─▶ onda 3 ─▶ junção ─▶ onda 4 ─▶ junção ─▶ 09/12 validação
                       tela/D01  tela/D03  tela/H06 ...                    │
                       cada uma no seu worktree                            └─ orquestrador: merge, pdv-qa, pdv-design, validação
```

## Regras que tornam o paralelo possível

- **Uma pasta por tela:** `src/apps/<caixa|host|loja>/<área>/<código>/` (ex.: `src/apps/caixa/venda/D04/`). A tela registra a própria rota num arquivo dentro da sua pasta; o roteador carrega todas por glob. Assim duas telas nunca editam o mesmo arquivo.
- **Contrato congelado depois da onda 0.** A tela que precisa de RPC nova ou de mudança de assinatura não muda nada: devolve o pedido ao orquestrador, que encaminha ao `pdv-banco`. A tela segue com um *stub* tipado, trocado na junção.
- **Componente compartilhado é do `pdv-design`.** A tela que precisa de um componente novo cria uma versão local na própria pasta e marca `// promover`. O `pdv-design` promove na junção.
- **Toda entrega traz:** código, testes da tela, capturas em 390, 1180 e 1440 e um relatório curto (o que fez, o que ficou de fora, pedidos de contrato).
- **Limite de instâncias simultâneas por máquina:** comece com 8 e suba se a máquina aguentar. O orquestrador dispara em lotes, na ordem das tabelas.

## Junção (orquestrador, fim de cada onda)

1. Faz merge dos branches `tela/*` da onda no branch `integracao`, na ordem da tabela. Um conflito volta para a instância dona da tela, com a mensagem de conflito.
2. Troca os *stubs* pelas RPCs reais publicadas pelo `pdv-banco`, e o `pdv-design` promove os componentes marcados.
3. `pdv-qa` roda a suíte inteira no `integracao`; `pdv-design` revisa as telas da onda nos três tamanhos.
4. O orquestrador usa o produto (seção "Validação funcional" de [05-orquestracao.md](05-orquestracao.md)). Regra de dinheiro, estoque, numeração ou senha que falha devolve a tela, e ela volta na onda seguinte.
5. A próxima onda parte do `integracao` atualizado. No ClickUp, cada tela aprovada vai para "em revisão" e depois "feito".

## Ondas

### Onda 0 · contratos e base (27/11 e 30/11)

| Item | Agente | Depende de |
|---|---|---|
| Pedidos ao cliente: VPS, certificado A1 e credenciamento NFC-e, TEF, API PIX, contador (P1, P2, P5) | dev + orquestrador (27/11) | — |
| Supabase local e esquema + assinaturas de todas as RPCs + tipos gerados (BD-01 a BD-07, assinaturas) e dados de teste (BD-08) | `pdv-banco` | — |
| Supabase na VPS, desenvolvimento local e deploy | `pdv-banco` | acesso à VPS |
| Componentes no código (DS-02) | `pdv-design` | — |
| Moldura do caixa, teclas globais e D02 Caixa livre (VE-01) | `pdv-venda` | componentes |
| Moldura do HOST, menu por permissão e H01 Entrar | `pdv-retaguarda` | componentes |
| Base de testes (QA-01) | `pdv-qa` | — |
| Moldura da loja (cabeçalho, barra de baixo no celular), E01 Confirmação de idade, E02 Escolha da loja | `eco-vitrine` | — |

### Onda 1 · telas independentes (01/12 e 02/12)

Uma instância por linha, todas ao mesmo tempo (em lotes).

| Gestão | Agente | | Loja | Agente |
|---|---|---|---|---|
| D01 Abrir caixa | `pdv-caixa` | | E03 Início da loja | `eco-vitrine` |
| D03 Busca de produto | `pdv-venda` | | E04 Categoria | `eco-vitrine` |
| D04 Venda em andamento (F7/F8) | `pdv-venda` | | E06 Busca com sugestões | `eco-vitrine` |
| D09 Senha do supervisor | `pdv-retaguarda` | | E07 Menu de categorias | `eco-vitrine` |
| D11 Menu principal (F11) | `pdv-venda` | | E08 Carrinho | `eco-vitrine` |
| D13 Identificar cliente (F1) | `pdv-clientes` | | E09 Checkout · dados | `eco-checkout` |
| D14 Cadastro rápido (F2) | `pdv-clientes` | | E13 Páginas institucionais | `eco-checkout` |
| D16 DAVs emitidos | `pdv-caixa` | | E14 Guias | `eco-checkout` |
| D20 Sangria e suprimento | `pdv-caixa` | | E15 Link do colaborador | `eco-checkout` |
| D21 Crédito do cliente no caixa | `pdv-caixa` | | C01 Colaborador · entrar | `eco-colaborador` |
| D22 Fechamento de caixa | `pdv-caixa` | | C02 Colaborador · início | `eco-colaborador` |
| D23 Caixa fechado | `pdv-caixa` | | C03 Colaborador · pedidos | `eco-colaborador` |
| D24 Dicas | `pdv-venda` | | C05 Colaborador · estoque | `eco-colaborador` |
| H02 Início | `pdv-retaguarda` | | C06 Colaborador · link e QR | `eco-colaborador` |
| H03 Caixas | `pdv-retaguarda` | | C07 Colaborador · comissões | `eco-colaborador` |
| H04 Clientes | `pdv-clientes` | | O01 Donos · entrar | `eco-donos` |
| H06 Estoque (Frente e Fundo) | `pdv-estoque` | | O02 Donos · visão geral | `eco-donos` |
| H08 Cadastro de produto | `pdv-estoque` | | O03 Donos · financeiro | `eco-donos` |
| H09 Entrada e saída manual | `pdv-estoque` | | O04 Donos · pedidos | `eco-donos` |
| H11 Rastrear produto | `pdv-estoque` | | O06 Donos · equipe | `eco-donos` |
| H12 Importar XML de compra | `pdv-estoque` | | O07 Donos · agenda | `eco-donos` |
| H13 Contas a receber | `pdv-financeiro` | | O08 Donos · ajustes | `eco-donos` |
| H17 Formas de pagamento | `pdv-retaguarda` | | | |
| H18 Configurações | `pdv-retaguarda` | | | |
| H19 Usuários e permissões | `pdv-retaguarda` | | | |
| H20 Chamados | `pdv-retaguarda` | | | |
| H21 Fornecedores | `pdv-retaguarda` | | | |
| H22 Integrações | `pdv-retaguarda` | | | |
| H23 Relatórios | `pdv-relatorios` | | | |
| H25 Fiscal | `pdv-fiscal` | | | |
| N04 Notas emitidas | `pdv-fiscal` | | | |

### Onda 2 · dependem de uma tela da onda 1 (03/12 e 04/12)

| Tela ou integração | Agente | Depende de |
|---|---|---|
| D04b Alerta de estoque baixo | `pdv-venda` | D04 |
| D05 Produto sem estoque na frente | `pdv-venda` | D03 |
| D06 Cancelar item | `pdv-venda` | D04 |
| D07 Formas de pagamento (F3) | `pdv-venda` | D04, D09 |
| D12 Alterar valor do item e observação | `pdv-venda` | D04, D09 |
| D15 Histórico completo do cliente | `pdv-clientes` | D13 |
| D17 Cancelar venda finalizada | `pdv-caixa` | D16, D09 |
| D18 Troca | `pdv-caixa` | D16, D04 |
| D19 Devolução | `pdv-caixa` | D16 |
| D20b Sangria para pagar fornecedor | `pdv-caixa` + `pdv-financeiro` | D20, H12 |
| H05 Editar cliente | `pdv-clientes` | H04 |
| H07 Transferir | `pdv-estoque` | H06 |
| H10 Transferências | `pdv-estoque` | H06 |
| H14 Ficha do cliente a prazo | `pdv-financeiro` | H13 |
| H24 Pré-visualizar relatório | `pdv-relatorios` | H23 |
| N01 Venda no cupom fiscal | `pdv-fiscal` + `pdv-venda` | D04 |
| N06 Cancelar NFC-e | `pdv-fiscal` | N04, D09 |
| N07 Rejeição da SEFAZ | `pdv-fiscal` | N04 |
| N08 Importar DAV no NFC-e | `pdv-fiscal` | D16, N04 |
| Integração · NFC-e SEFAZ-PE e SEFAZ-BA (serviço de emissão em homologação) | `pdv-fiscal` | H25, certificado |
| Integração · Impressora térmica, gaveta e app instalado | `pdv-dispositivos` | moldura do caixa |
| Integração · MD-e e importação de notas | `pdv-fiscal` + `pdv-estoque` | H12 |
| Integração · Backup na nuvem e envio à contabilidade | `pdv-retaguarda` | H22 |
| E05 Filtros | `eco-vitrine` | E04 |
| E10 Checkout · entrega | `eco-checkout` | E09 |
| C04 Colaborador · venda no balcão | `eco-colaborador` | C02, E08 |
| O05 Donos · pedido aberto | `eco-donos` | O04 |
| Integração · E-commerce ↔ estoque e pedidos do Gestão | `eco-checkout` + `pdv-banco` | E08, Supabase na VPS |

### Onda 3 · dependem da onda 2 (07/12)

| Tela ou integração | Agente | Depende de |
|---|---|---|
| D07b Pagamento com crédito de troca | `pdv-venda` | D07, D18 |
| D08 Venda a prazo | `pdv-venda` + `pdv-financeiro` | D07, H14 |
| D10 Pré-visualização do cupom DAV | `pdv-venda` | D07, impressora |
| H15 Dar baixa | `pdv-financeiro` | H14 |
| N02 Emitindo e autorizada | `pdv-fiscal` | N01, serviço NFC-e |
| Integração · PIX com QR Code | `pdv-venda` + `pdv-retaguarda` | D07, H22, API PIX |
| Integração · TEF / maquininha | `pdv-dispositivos` | D07, homologação TEF |
| E11 Checkout · pagamento | `eco-checkout` | E10 |
| Integração · WhatsApp | `eco-checkout` | E10 |

### Onda 4 · fim das cadeias (08/12)

| Tela ou integração | Agente | Depende de |
|---|---|---|
| H16 Recibo | `pdv-financeiro` | H15 |
| N03 DANFE NFC-e | `pdv-fiscal` | N02, impressora |
| N05 Contingência offline | `pdv-fiscal` + `pdv-dispositivos` | N02 |
| Integração · IBS/CBS (calculadoras da Receita) | `pdv-fiscal` | serviço NFC-e, contador (P2) |
| E12 Pedido enviado | `eco-checkout` | E11, WhatsApp |

### 09/12 · junção final e validação

- `pdv-orquestrador`: portões das fases F1 a F7 de [05-orquestracao.md](05-orquestracao.md) sobre o `integracao`, com dois terminais e os três tamanhos.
- `eco-orquestrador`: loja, área do colaborador e painel dos donos nos três tamanhos, com pedidos reais entrando no Gestão.
- O que depende de terceiros (SEFAZ, TEF, PIX) é validado em homologação. Se a liberação não chegou, a atividade é aprovada com pendência registrada e o usuário é avisado no mesmo dia.

## Divisão entre os dois devs

- **Jean** abre a sessão do `pdv-orquestrador` (Gestão) e dispara as instâncias `pdv-*`.
- **Yan** abre a sessão do `eco-orquestrador` (Loja) e dispara as instâncias `eco-*`.
- Os dois juntam no mesmo `integracao`. O Jean junta primeiro (contratos e banco), o Yan logo depois. Mudança de banco pedida pela Loja passa pelo `pdv-orquestrador`.
