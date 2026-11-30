// Biblioteca de componentes do PDV Smoke House (DS-02). Dono: pdv-design.
// Tokens em estilos.css; catálogo vivo em /host/catalogo. A base da Loja fica em @/ui/loja.
//
// Como usar:
// - A moldura de cada app põe data-app="dav" | "nfce" | "host" no contêiner: é isso que troca a cor do
//   aplicativo (bg-app, text-app, border-app, bg-app-suave). Janelas abertas herdam a cor sozinhas.
// - Tamanhos: base = celular; tablet: (>= 768) e computador: (>= 1280). Use useTamanho() só quando a
//   estrutura muda.
// - Cores: bg-fundo, bg-faixa, bg-cartao, bg-campo, bg-papel, text-tinta, text-secundario, text-apagado,
//   border-linha, text-positivo/erro/aviso/pergunta. Tipo: text-meta, text-celula, text-corpo, text-janela,
//   text-pagina, text-quadro, text-total; font-mono para números. Raio: rounded-tecla/controle/cartao/janela.
//   Seleção em lista: classe "selecionado".
// - Teclado: useTeclas({ F3: ..., Esc: ... }). Janela, SimNao, SenhaSupervisor e FolhaDeBaixo abrem uma camada
//   nova: com elas abertas, só os atalhos de dentro respondem. Dinheiro: reais(1234.5) → "R$ 1.234,50".
// - Celular: RodapeTeclas some; use BarraCelular (fixa) e reserve pb-[88px] tablet:pb-0 na tela.

export { Abas, type Aba, type AbasProps } from './Abas'
export { Aviso, type AvisoProps, type TomAviso } from './Aviso'
export { BarraBusca, type BarraBuscaProps } from './BarraBusca'
export { BarraCelular, type BarraCelularProps } from './BarraCelular'
export { BarraSuperior, APPS_PDV, type AppPdv, type BarraSuperiorProps } from './BarraSuperior'
export { BlocoTotal, type BlocoTotalProps } from './BlocoTotal'
export { Bobina, type BobinaProps, type LinhaBobina } from './Bobina'
export { Botao, type BotaoProps, type TamanhoBotao, type VarianteBotao } from './Botao'
export { Campo, type CampoProps } from './Campo'
export { CampoCombo, type CampoComboProps } from './CampoCombo'
export { CampoSelecao, type CampoSelecaoProps } from './CampoSelecao'
export { Chave, type ChaveProps } from './Chave'
export { CupomTela, type ClienteCupom, type CupomTelaProps, type ItemCupom } from './CupomTela'
export { Filtros, type FiltrosProps, type OpcaoFiltro } from './Filtros'
export { FolhaDeBaixo, type FolhaDeBaixoProps } from './FolhaDeBaixo'
export { Icone, type IconeProps, type NomeIcone } from './Icone'
export { Janela, CabecalhoJanela, type JanelaProps } from './Janela'
export { Marcacao, type MarcacaoProps } from './Marcacao'
export { MenuLateral, type GrupoMenu, type ItemMenu, type MenuLateralProps } from './MenuLateral'
export { Opcao, type OpcaoProps } from './Opcao'
export { Quadro, type QuadroProps } from './Quadro'
export { RodapeTeclas, type RodapeTeclasProps, type TeclaRodape } from './RodapeTeclas'
export { SenhaSupervisor, type Autorizador, type SenhaSupervisorProps } from './SenhaSupervisor'
export { SimNao, type SimNaoProps } from './SimNao'
export { Situacao, type SituacaoProps, type TomSituacao } from './Situacao'
export { Tabela, type CartaoLinha, type ColunaTabela, type TabelaProps } from './Tabela'
export { Tecla, type TeclaProps } from './Tecla'

export { useTeclas, normalizarTecla, teclaDoEvento, CamadaTeclas, useNovaCamada, type MapaTeclas, type Manipulador, type OpcoesTeclas } from './useTeclas'
export { useTamanho, tamanhoAtual, type Tamanho } from './useTamanho'
export { reais, numero, numeroItem, type OpcoesReais } from './formato'
export { cx } from './cx'
