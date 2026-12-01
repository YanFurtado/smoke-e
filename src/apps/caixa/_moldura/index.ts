// API da moldura do caixa para as telas de /caixa (dono: pdv-venda). Componentes visuais vêm de '@/ui'.
//   import { useTeclasDaTela, useConfirmar, useHoraServidor } from '@/apps/caixa/_moldura'
//
// Teclas
//   useTeclasDaTela([{ tecla: 'F3', rotulo: 'Pagamento', acao }])
//     Teclas da tela (por cima do useTeclas de @/ui). Com rótulo vão para o rodapé; o clique no rodapé faz
//     o mesmo. Tecla segurada não repete. Janela, SimNao e FolhaDeBaixo de @/ui abrem camada própria:
//     com elas abertas, as teclas da tela não disparam.
//   A moldura prende F1 a F11 no caixa (F5 não recarrega, F1 não abre a ajuda) e dá o Esc sem dono:
//   fora da Venda, volta para a Venda.
//
// Sim/Não
//   const confirmar = useConfirmar(); if (await confirmar({ pergunta: 'Cancelar o cupom?' })) …
//   (SimNao de @/ui: S ou Enter confirma, N ou Esc volta)
//
// Servidor
//   useHoraServidor()      hora do servidor (ms) no segundo cheio, null antes da 1ª resposta; para mostrar
//   useAgoraServidor()     função que lê a hora do servidor na hora (sem renderizar a cada segundo)
//   useSituacaoServidor()  'conectando' | 'conectado' | 'sem-conexao'
//   formatarHora(ms) "17:42:08" · formatarData(ms) "terça, 24 de novembro de 2026" (fuso da loja)
//   Regra de data e prazo é do banco (agora() dentro da RPC), nunca desta hora.
//
// Caixa
//   useSessaoCaixa()      { usuario, loja, terminal } (stub até src/lib/sessao)
//   useModoCaixa()        'dav' | 'nfce' (pelo endereço: /caixa/nfce… é NFC-e)
//   caminhoDaTela('D22')  caminho absoluto de outra tela do caixa pelo código
//   APLICATIVOS           endereço de cada aplicativo (o menu ☰ do celular usa)
//   telaExiste('D01')     a tela já está juntada (rota.tsx registrado)
//   ehCaminhoDaVenda(p)   p é a aba Venda (D02, D04 ou N01)
//
// Portão (./portao.tsx): sem login vai para /host/entrar?volta=<rota>; na aba Venda, sem caixa → D01,
// caixa fechado → D23, aberto → D02 (ou D04 com venda aberta com itens). No Caixa livre, o primeiro
// produto (leitor ou Enter na busca) abre a D04 com o texto em location.state.lancar.

export { useTeclasDaTela, type TeclaDaTela } from './teclas'
export { useConfirmar, type PedidoConfirmacao } from './confirmar'
export { useHoraServidor, useAgoraServidor, useSituacaoServidor, type SituacaoServidor } from './servidor'
export { formatarHora, formatarData, FUSO_DA_LOJA } from './relogio'
export { useSessaoCaixa, nomeDoTerminal, type SessaoCaixa } from './sessao'
export { useModoCaixa, caminhoDaTela, telaExiste, ehCaminhoDaVenda, APLICATIVOS, type ModoCaixa } from './navegacao'
export { useSituacaoNoPortao, type SituacaoCaixa, type SituacaoNoPortao } from './portao'
