// D12 · Alterar valor do item (F10) e Observação no cupom (F9). A D04 abre pelas teclas e pelo menu (F11):
//
//   <AlterarValor itens={itensAtivos} totalVenda={total} itemInicial={n} aoConcluir={(alterou) => { fechar(); if (alterou) reler() }} />
//   <Observacao vendaId={id} atual={detalhe.observacao} aoGravar={(texto) => …} aoFechar={fechar} />
//
// F10: número do item, novo preço, efeito (desconto por unidade e no item, total antes → depois). Desconto acima do
// máximo sem senha (produto ou loja, padrão 5%) pede a senha do supervisor na hora (useAutorizacao, D09).
export { AlterarValor, type AlterarValorProps, type ItemDoCupom } from './AlterarValor'
export { Observacao, type ObservacaoProps } from './Observacao'
export { efeitoDoPreco, limiteDoItem, lerNumeroDoItem, textoPct, LIMITE_PADRAO, type EfeitoDoPreco } from './calculo'
