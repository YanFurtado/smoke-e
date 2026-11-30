// D11 · Menu principal (pdv-venda). A tela de venda (D02/D04/N01) abre pelo F11 e pelo ☰ da busca:
//
//   import { MenuPrincipal, type AcaoMenu } from '@/apps/caixa/venda/D11'
//   useTeclasDaTela([{ tecla: 'F11', rotulo: 'Menu', acao: () => setMenu(true) }])
//   <BarraBusca aoMenu={() => setMenu(true)} … />
//   <MenuPrincipal aberta={menu} aoFechar={() => setMenu(false)}
//     aoEscolher={(acao, extra) => { setMenu(false); abrir(acao, extra?.token) }}
//     desativadas={vendaVazia ? ['cancelar_cupom'] : []} />
//
// Configurações: o menu pede a senha do supervisor (caixa.configuracoes) e entrega o token em extra.token.
export { MenuPrincipal, GRUPOS_MENU, type AcaoMenu, type ItemMenuPrincipal, type MenuPrincipalProps } from './MenuPrincipal'
