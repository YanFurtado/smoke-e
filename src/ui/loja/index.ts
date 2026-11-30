// Base da Loja (e-commerce Smoke House), DS-02. Dono: pdv-design. Os eco-* montam as telas em cima disto.
// Tokens com prefixo loja- em loja.css (importado por src/ui/estilos.css). A moldura da loja põe a classe
// "loja" no contêiner: é ela que liga a Poppins, as cores e o foco da marca, sem vazar no PDV.
// Fonte pincelada: assets/brush.woff2 (família "SH Brush"); confirmar a licença (pendência do e-commerce).

export { BotaoLoja, type BotaoLojaProps, type VarianteBotaoLoja } from './BotaoLoja'
export { CampoLoja, type CampoLojaProps } from './CampoLoja'
export { CartaoProduto, type CartaoProdutoProps } from './CartaoProduto'
export { ChipFiltro, type ChipFiltroProps } from './ChipFiltro'
export { FolhaDeBaixoLoja, type FolhaDeBaixoLojaProps } from './FolhaDeBaixoLoja'
export { FotoMarca, CORES_MARCA, type FotoMarcaProps } from './FotoMarca'
export { Selo, type SeloProps } from './Selo'
export { TituloPincel, type TituloPincelProps } from './TituloPincel'
export { default as logoBranco } from './assets/logo-branco.webp'
