// D06 · Cancelar item. A D04 encaixa sozinha (import.meta.glob em D04/encaixes.ts):
//
//   <CancelarItem item={{ id, numero, descricao, quantidade, unitario }} aoConcluir={(cancelou) => { fechar(); if (cancelou) reler() }} />
//
// Sim/Não "Cancelar o item" só com o item (número, nome, quantidade × preço = total). S ou Enter cancela, N ou Esc
// volta. Sem senha, a não ser que Configurações ligue: aí o banco recusa e abre a senha do supervisor (D09).
export { CancelarItem, type CancelarItemProps } from './CancelarItem'
