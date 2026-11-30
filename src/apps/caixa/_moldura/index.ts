// API da moldura do caixa para as telas de /caixa (dono: pdv-venda). Importe sempre daqui:
//   import { useTeclasDaTela, useConfirmar, Janela } from '@/apps/caixa/_moldura'
//
// Teclas
//   useTeclasDaTela([{ tecla: 'F3', rotulo: 'Pagamento', acao }])  teclas da tela; com rótulo vão para o rodapé
//   useCamadaDeTeclas({ Escape: fechar }, { modal, ativa })          teclas de uma janela (a de cima ganha)
//   Não ouça o teclado por conta própria para F1…F12 e Esc: a moldura tem um ouvinte só, e uma
//   janela modal aberta segura as teclas da tela. Esc sem dono fora da Venda volta para a Venda.
//
// Janelas
//   <Janela titulo aoFechar rodape>   Esc fecha e devolve o foco ao campo de antes (celular: folha de baixo)
//   const confirmar = useConfirmar(); await confirmar({ pergunta: 'Cancelar o cupom?' })  S/Enter = Sim, N/Esc = Não
//
// Servidor
//   useHoraServidor()      hora do servidor (ms) no segundo cheio, null antes da 1ª resposta; para mostrar
//   useAgoraServidor()     função que lê a hora do servidor na hora (sem renderizar a cada segundo)
//   useSituacaoServidor()  'conectando' | 'conectado' | 'sem-conexao'
//   Regra de data e prazo é do banco (agora() dentro da RPC), nunca desta hora.
//
// Caixa
//   useSessaoCaixa()   { usuario, loja, terminal } (stub até src/lib/sessao)
//   useModoCaixa()     'dav' | 'nfce' (pelo endereço: /caixa/nfce… é NFC-e)
//   caminhoDaTela('D22')  caminho absoluto de outra tela do caixa pelo código

export { useTeclasDaTela, useCamadaDeTeclas, type TeclaDaTela, type MapaDeTeclas } from './teclas'
export { useConfirmar, type PedidoConfirmacao } from './confirmar'
export { useHoraServidor, useAgoraServidor, useSituacaoServidor, type SituacaoServidor } from './servidor'
export { formatarHora, formatarData, FUSO_DA_LOJA } from './relogio'
export { useSessaoCaixa, nomeDoTerminal, type SessaoCaixa } from './sessao'
export { useModoCaixa, caminhoDaTela, APLICATIVOS, type ModoCaixa, type Aplicativo } from './navegacao'
export { Janela, type JanelaProps } from './componentes/Janela'
export { SimNao, type SimNaoProps } from './componentes/SimNao'
export { Botao, type BotaoProps } from './componentes/Botao'
export { Tecla } from './componentes/Tecla'
export { IconeBusca, IconeMenu, IconeDica, IconeCadeado, IconeFechar } from './componentes/icones'
