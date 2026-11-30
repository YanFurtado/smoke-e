// Base da Loja (e-commerce Smoke House), DS-02. Dono: pdv-design. Os eco-* montam as telas em cima disto.
// Tokens com prefixo loja- em loja.css (importado por src/ui/estilos.css). A moldura da loja põe a classe
// "loja" no contêiner: é ela que liga a Poppins, as cores e o foco da marca, sem vazar no PDV.
// Fonte pincelada: assets/brush.woff2 (família "SH Brush"); confirmar a licença (pendência do e-commerce).

export { AindaEmDuvida, type AindaEmDuvidaProps } from './AindaEmDuvida'
export { BotaoLoja, LinkBotaoLoja, classesBotaoLoja, type BotaoLojaProps, type LinkBotaoLojaProps, type TamanhoBotaoLoja, type VarianteBotaoLoja } from './BotaoLoja'
export { CabecalhoPagina, type CabecalhoPaginaProps, type Migalha } from './CabecalhoPagina'
export { CampoLoja, type CampoLojaProps } from './CampoLoja'
export { CartaoProduto, type CartaoProdutoProps } from './CartaoProduto'
export { ChamadaWhatsApp, type ChamadaWhatsAppProps, type ContatoWhatsApp } from './ChamadaWhatsApp'
export { ChipFiltro, type ChipFiltroProps } from './ChipFiltro'
export { FaixaColaborador, type FaixaColaboradorProps } from './FaixaColaborador'
export { FolhaDeBaixoLoja, type FolhaDeBaixoLojaProps } from './FolhaDeBaixoLoja'
export { FotoMarca, CORES_MARCA, type FotoMarcaProps } from './FotoMarca'
export { Selo, type SeloProps } from './Selo'
export { TextoCorrido, type TextoCorridoProps } from './TextoCorrido'
export { TituloPincel, type TituloPincelProps } from './TituloPincel'
export { default as logoBranco } from './assets/logo-branco.webp'
