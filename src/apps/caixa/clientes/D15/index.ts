// D15 · Histórico completo do cliente. Janela aberta pelo F4 dentro do F1 (D13) e pelo botão "Ver histórico
// completo" da ficha do HOST (H04):
//
//   <HistoricoCliente
//     aberta={historico !== null}
//     clienteId={historico.id}
//     nome={historico.nome}        // opcional: título enquanto a ficha carrega
//     aoFechar={() => setHistorico(null)}   // Esc ou ×; no F1, volta para a busca
//   />
//
// No F1 (D13): aoVerHistorico={(c) => setHistorico(c)}. A janela abre por cima do F1 e o Esc volta para ele.
export { HistoricoCliente, type HistoricoClienteProps } from './HistoricoCliente'
