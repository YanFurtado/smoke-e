# Moldura da loja (`src/apps/loja/_moldura/`)

Dono: `eco-vitrine`. Envolve todas as rotas `/loja/...` (menos as `semMoldura`, como `/loja/catalogo`). Referência visual: E03 no FigCraft do e-commerce (`smokehouse-ecommerce/design/figcraft/previas/E03_*`). Capturas: `tests/capturas/LOJA-moldura/`, `tests/capturas/LOJA-moldura-rodape/` e `tests/capturas/LOJA-moldura-checkout/`.

## O que a moldura faz, por tipo de tela

O tipo sai do `codigo` do `rota.tsx`:

| Código | O que a moldura mostra |
|---|---|
| `E01` | Só a tela (tela cheia, preta) |
| `E02` | Só a tela, depois do 18+ |
| `E03` a `E14` e a página não encontrada (`LOJA-404`) | 18+ obrigatório, loja válida na URL, **topo, faixa do colaborador (E15), barra de baixo no celular, rodapé, WhatsApp e painéis** |
| `E09`, `E10`, `E11` (checkout) | No **celular**, modo checkout: **topo reduzido** (voltar, logo, "Finalizar pedido", sigla da loja; sem faixa de avisos nem busca; o voltar leva à etapa anterior e, da E09, ao carrinho), **sem** barra de baixo, rodapé e WhatsApp. A tela põe a própria barra fixa embaixo (total e Continuar). No tablet e no computador, tudo igual às outras telas da vitrine |
| `E12` (pedido enviado) | No **celular**, topo normal da loja, mas **sem** barra de baixo, rodapé e WhatsApp (a tela põe a barra fixa "Enviar pelo WhatsApp"). Tablet e computador: normal |
| `E15` (link do colaborador) e prévias de teste (código terminando em `-previa`) | Passam direto: a E15 só confere, grava e manda para `/loja/<sigla>`, que pede a idade |
| `C..` e `O..` (colaborador, donos) | Só o contexto (`useLoja`), sem topo e sem pedir idade |

- **Sem 18+ confirmado**, a moldura mostra a E01 no lugar da tela pedida e **não muda a URL**. Depois do "Sim", a tela pedida aparece (o link do colaborador e o link de um produto continuam valendo).
- **Sigla inválida ou ausente** numa tela da vitrine: volta para `/loja` (E02).
- Todo o conteúdo fica dentro de um ancestral com a classe `loja` (tokens `loja-*` de `src/ui/loja/loja.css`). Topo, barra de baixo e rodapé têm também `loja-escuro` (foco amarelo).
- A moldura troca o `document.title` pelo `titulo` do `rota.tsx` e sobe a página ao trocar de rota.

## URLs (a sigla vai na URL)

Use `caminhoLoja` (`./caminhos.ts`) em vez de montar a string. Parâmetro da sigla: **`:sigla`**.

| Tela | `caminho` no `rota.tsx` | URL |
|---|---|---|
| E01 Confirmação de idade | `idade` | `/loja/idade` (rota própria só para link direto, teste e captura) |
| E02 Escolha da loja | `''` | `/loja` · `/loja?trocar=1` mostra a escolha mesmo com loja salva |
| E03 Início | `':sigla'` | `/loja/pnz` (prateleiras ligam para `categoria/mais-vendidos` e `categoria/ofertas`) |
| E08 Carrinho | `':sigla/carrinho'` (e o painel `carrinho`) | `/loja/pnz/carrinho` |
| E04 Categoria | `':sigla/categoria/:categoria'` | `/loja/pnz/categoria/sedas` · especiais `ofertas` (3 por 2) e `mais-vendidos` (destaque); filtros na URL (`?marca=OCB&preco=10-30&disponivel=1&promo=1&ordem=menor-preco`, e `tamanho=` e `papel=` quando o catálogo traz esses campos; E05: chips dos filtros ativos acima da grade, folha de chips no celular e gaveta à direita no tablet) |
| Resultado da busca (E04, código `E04-busca`) | `':sigla/busca'` | `/loja/pnz/busca?q=seda` (o campo do topo manda para cá) |
| E08 Carrinho (página) | `':sigla/carrinho'` | `/loja/pnz/carrinho` (o painel abre com `abrirPainel('carrinho')`) |
| E09 Seus dados | `':sigla/checkout'` | `/loja/pnz/checkout` (`caminhoLoja.checkout`) |
| E10 Entrega ou retirada | `':sigla/checkout/entrega'` | `/loja/pnz/checkout/entrega` (`caminhoLoja.checkoutEntrega`) |
| E11 Pagamento | `':sigla/checkout/pagamento'` | `/loja/pnz/checkout/pagamento` (`caminhoLoja.checkoutPagamento`) |
| E12 Pedido enviado | `':sigla/pedido/:codigo'` | `/loja/pnz/pedido/PNZ-1043` (`caminhoLoja.pedido(sigla, codigo)`) |
| E13 Páginas | `':sigla/ajuda/:pagina'` | `/loja/pnz/ajuda/trocas` (entrega, trocas, pagamento, promocoes, privacidade, termos, sobre) |
| E14 Guias | `':sigla/guias'` | `/loja/pnz/guias` |
| E15 Link do colaborador | `':sigla/v/:colaborador'` | `/loja/pnz/v/carla` (o link antigo `#pnz-vendedor-carla` vem para cá) |
| C01… | `colaborador/...` | `/loja/colaborador` (o topo e o rodapé ligam para cá) |
| O01… | `donos/...` | `/loja/donos` (o rodapé liga para cá) |

O topo e o rodapé já ligam para essas URLs: E04, E13 e E14 precisam usar esses caminhos. Siglas têm 3 letras (`pnz`, `lem`): nenhum caminho fixo da loja pode ter 3 letras. O modo checkout vem do **código** da tela (`modoCheckoutDaTela` em `moldura.tsx`: E09 a E11 `etapas`, E12 `pedido`), não do caminho.

## Contexto (`./contexto.tsx`)

```tsx
import { useLoja, useLojaAtual } from '@/apps/loja/_moldura/contexto'

const { loja, sigla, carrinho, avisar } = useLojaAtual() // telas com a sigla na URL (E03 a E15)
const { siglaSalva, colaborador } = useLoja()           // qualquer tela da loja (pode vir null)
```

| Campo | O que é |
|---|---|
| `idadeConfirmada`, `confirmarIdade()` | 18+ (localStorage `smokehouse.loja.idade`) |
| `sigla`, `loja` | Loja da URL e os dados públicos dela (`LojaPublica`: código, cidade, endereço, WhatsApp, horário, nota, prazo…) |
| `siglaSalva`, `escolherLoja(s)` | Última loja escolhida (localStorage `smokehouse.loja.sigla`); `escolherLoja` salva e abre `/loja/<s>` |
| `lojas`, `lojasCarregando`, `lojasErro`, `recarregarLojas()` | As duas lojas (E02, rodapé) |
| `categorias` | Categorias visíveis no site da loja atual (`id`, `nome`, `slug`, `quantidade`), na ordem |
| `colaborador`, `esquecerColaborador()` | Atribuição do link do colaborador que vale na loja da URL (`{ id, nome, sigla, em }`). Quem grava é a E15 (`vitrine/E15/atribuicao.ts`: localStorage `loja.colaborador`, 7 dias, só na loja do link); a moldura só lê e mostra a `FaixaColaborador` da E15 abaixo do topo |
| `carrinho` | `itens`, `quantidade`, `subtotal`, `adicionar(item, qtd)`, `alterar(id, qtd)`, `remover(id)`, `limpar()`. Um por loja (localStorage `smokehouse.loja.carrinho.<sigla>`). `preco` é o do cartão; promoção, Pix, entrega e limite de estoque são regras da E08 e do checkout |
| `painel`, `abrirPainel(id)`, `fecharPainel()`, `alternarPainel(id)` | Painel aberto: `busca`, `categorias`, `carrinho`. Trocar de rota fecha |
| `busca`, `definirBusca(t)` | Texto do campo de busca do topo |
| `avisar(texto)` | Aviso curto embaixo da tela ("Adicionado ao carrinho") |

Fora da moldura (teste de uma tela solta), envolva com `<ProvedorLoja>` dentro de um roteador:

```tsx
renderComRoteador(<ProvedorLoja><MinhaTela /></ProvedorLoja>, { url: '/loja/pnz', caminho: '/loja/:sigla' })
```

## Painéis por cima da vitrine (E06, E07, E08)

Cada tela exporta um `painel.tsx` na própria pasta; a moldura acha por glob (nenhuma tela edita a moldura). Ver `./paineis.ts`.

```tsx
// src/apps/loja/vitrine/E08/painel.tsx
import { lazy } from 'react'
import type { PainelLoja } from '@/apps/loja/_moldura/paineis'
const painel: PainelLoja = { id: 'carrinho', Componente: lazy(() => import('./Carrinho')) }
export default painel
```

| `id` | Quem | Abre com | Onde a moldura monta |
|---|---|---|---|
| `busca` | E06 | foco ou digitação no campo do topo; "Buscar" no celular | no fim da página (posicione com `fixed` e `top: var(--loja-topo)`). No celular o topo vira só a busca (voltar e campo com o "x" dentro; a faixa de avisos some). A E06 (`vitrine/E06/`) é o painel: sugestões no tablet e no computador (caixa embaixo do campo, com véu) e tela cheia no celular; a busca roda no navegador (`busca.ts`), a mesma da página de resultado |
| `categorias` | E07 | "Todas categorias" e "Categorias" da barra de baixo | idem. A E07 (`vitrine/E07/`) é o painel: caixa larga embaixo da barra de categorias (tablet e computador, com véu) ou tela cheia entre o topo e a barra de baixo (celular). Os stickers das categorias vêm de `stickerDaCategoria(slug)` em `./marca` |
| `carrinho` | E08 | "Carrinho" do topo e da barra de baixo | idem |

O painel recebe `fechar()` e cuida do próprio véu e do Esc (use `Sobreposicao`, `FolhaDeBaixoLoja` e `useTeclas` de `src/ui`). `--loja-topo` é a distância do alto da janela até o fim do topo fixo, em px, atualizada na rolagem. `--loja-base` é a altura medida da barra de baixo do celular (com a área segura), e `0px` sem ela (tablet, computador e modo checkout): painéis e avisos usam `bottom: var(--loja-base)` em vez de supor 64 px. Os campos e botões do topo já têm `aria-expanded` e `aria-controls` (`loja-painel-busca`, `loja-painel-categorias`): use esses `id` no painel. O campo de busca é um `combobox` (`aria-autocomplete="list"`, `aria-controls="loja-painel-busca"`): a E06 põe esse `id` no `listbox` das sugestões (opções `role="option"`, `aria-selected` e `aria-activedescendant` no campo).

## Dados do banco

Tudo pelos wrappers de `@/lib/rpc` (ECO-01), e só depois do 18+ (antes disso o site não consulta o banco).

- `./dados.ts`: `vitrineLojas()` e `vitrineCategorias(sigla)` (de `lojaLojas()` e `lojaCategorias()`) montam `LojaPublica` e `CategoriaVitrine`. O que `loja_lojas()` ainda não devolve (nota e avaliações do Google, descrição curta, link do mapa, CNPJ) fica num complemento local até o `pdv-banco` acrescentar.
- `./produtos.ts`: `useCatalogo(loja, { p_categoria_id, p_busca, p_ids, p_limite })` lê `lojaCatalogo()` (disponível na Frente, P6) e devolve `ProdutoVitrine` com `precoPix` (desconto Pix da loja) e `parcelas` (3x sem juros a partir de R$ 60, parcela mínima R$ 30). `paraProdutoVitrine`, `precoNoPix` (em centavos inteiros, igual ao banco) e `parcelasDe` para quem lê de outro jeito. Para buscar: `useBuscaNoCatalogo(loja, texto)` de `vitrine/E06/catalogo.ts` (catálogo completo em cache de 1 minuto, completado pelo servidor acima de 1000 produtos).
- `./CartaoDaVitrine.tsx`: `CartaoProduto` de `src/ui/loja` ligado ao carrinho (limite do disponível, selo "3 por 2", aviso "no carrinho"). Use nas prateleiras e listas (E03, E04, busca).
- `./totais.ts`: `calcularTotais(itens, { promo3por2, descontoPixPct }, { pix, taxaEntrega })` e `parcelasMaximas`: as contas do carrinho e do checkout (3 por 2, Pix, taxa), iguais às de `loja_criar_pedido`. Um lugar só para E08 a E12; a cópia em `checkout/E09/totais.ts` pode virar `export * from '@/apps/loja/_moldura/totais'`.
- `./exemplos-rpc.ts`: respostas de exemplo (iguais aos dados de teste do banco) para os testes:

```ts
// Vitest: no topo do arquivo de teste
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo }))
// Playwright: prepararLoja(page) já simula loja_lojas, loja_categorias e loja_catalogo
```

**Servidor de desenvolvimento:** o `vite.config.ts` ignora `**/.claude/**` no watch; num worktree de agente (`.claude/worktrees/...`) o Vite não recarrega o que muda. Reinicie o servidor (ou deixe o Playwright subir o dele) antes de conferir uma mudança.

## Marca

- Logo: `logoBranco` de `@/ui/loja`.
- Stickers (narguilé, charuto, cinzeiro, trevo…): `STICKERS` de `./marca` (para promover a `src/ui/loja/assets`). Fundo de stickers das telas pretas: `<CenaStickers>` (E01, E02; serve para C01 e O01).
- `IconeWhatsApp` e `IconeInstagram` em `./Icones.tsx` (o `Icone` de `src/ui` não tem logos de marca).

## Testes

`moldura.test.tsx` (Vitest) e `moldura.e2e.ts` + `checkout.e2e.ts` (Playwright, 390/1180/1440). Nome dos testes: `moldura-loja · ...`. As telas E01 e E02 têm os seus na própria pasta.

**Ponta a ponta de qualquer tela da vitrine:** sem 18+ a moldura mostra a E01 no lugar da tela. Antes do `goto`:

```ts
import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'
test.beforeEach(async ({ page }) => { await prepararLoja(page) })            // 18+ confirmado
// prepararLoja(page, { sigla: 'pnz' }) também deixa a PNZ como loja escolhida
```

Teste de teclado que sai do topo da página com Tab passa pelos links do topo (logo, loja, busca, conta, carrinho, categorias): use o primeiro Tab no "Pular para o conteúdo" e Enter, ou conte com mais paradas.
