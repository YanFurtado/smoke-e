// Vitrine da H03 (só desenvolvimento): moldura real do HOST, H03 de verdade, sessão falsa, fonte em memória com os
// números do desenho e impressão em memória (nada vai ao banco nem à impressora). Usada pelo H03.e2e.ts.
//   ?exigeSenha=1       usuário sem caixa.desfazer_divergencia: o banco pede a senha de quem tem
//   ?totalRelatorio=N   total do relatório Vendas por período (padrão: igual à soma)
//   ?semRelatorio=1     usuário sem relatorios.ver (some a conferência com o relatório)
//   ?ontemAberto=1      mostra 23/11 com um caixa que ninguém fechou (nunca aparece como "Aberto")
//   ?perderResposta=1   o desfazer grava e a resposta se perde (a tela relê o banco)
//   ?cego=1             o caixa da Ana foi fechado no modo cego (esperado, diferença e totais do banco, migração 1020)
//   ?cego=antigo        o mesmo caixa, mas fechado antes da 1020: só o informado (esperado, diferença e totais viram "—")
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { criarSaidaMemoria, usarSaida } from '@/lib/dispositivos'
import { definirSessaoTeste, LOJA_PNZ, PERFIS_TESTE } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH03, type CaixaDoDia } from '../fonte'
import { CAIXAS_EXEMPLO, criarFonteMemoriaH03, FORMA, HOJE_EXEMPLO, resumoCego, resumosExemplo } from '../memoria'
import rotaH03 from '../rota'

const busca = new URLSearchParams(location.search)
const resumos = resumosExemplo()
const dias: Record<string, CaixaDoDia[]> = { [HOJE_EXEMPLO]: CAIXAS_EXEMPLO.map((c) => ({ ...c })) }
if (busca.get('ontemAberto') === '1') {
  dias['2026-11-23'] = [
    { id: 'cx-ontem', terminal: 1, operadorId: 'u-arthur', operador: 'Arthur', abertoEm: '2026-11-23T08:00:00-03:00', fechadoEm: null, vendido: 912.5, situacao: 'aberto', temDivergencia: false },
  ]
  resumos['cx-ontem'] = { ...resumos['cx-arthur'], caixa_id: 'cx-ontem', aberto_em: '2026-11-23T08:00:00-03:00', fechado_em: null }
}
const cego = busca.get('cego')
if (cego) {
  const informados = { [FORMA.dinheiro]: 402, [FORMA.pix]: 318.1, [FORMA.debito]: 146.9, [FORMA.credito]: 85, [FORMA.prazo]: 50, [FORMA.creditoCliente]: 0 }
  resumos['cx-ana'] = resumoCego({ ...resumos['cx-ana'], divergencias: [] }, informados, { retratoAntigo: cego === 'antigo' })
  // a diferença do cego fica na conferência; a lista não mostra "Com divergência" (essa vem da divergência lançada, que aqui não existe)
  dias[HOJE_EXEMPLO] = dias[HOJE_EXEMPLO].map((c) => (c.id === 'cx-ana' ? { ...c, temDivergencia: false } : c))
}
const total = busca.get('totalRelatorio')
const fonte = criarFonteMemoriaH03({
  dias,
  resumos,
  exigeSenha: busca.get('exigeSenha') === '1',
  desfazerFalha: busca.get('perderResposta') === '1' ? 'perder_resposta' : undefined,
  ...(total ? { totalRelatorio: Number(total) } : {}),
  atraso: 60,
})
usarFonteH03(fonte)
const impressao = criarSaidaMemoria()
usarSaida(impressao)
;(window as unknown as { fonteH03: unknown }).fonteH03 = fonte
;(window as unknown as { impressao: unknown }).impressao = impressao

const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H03'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: i.codigos.includes('H02') ? '' : `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <h1 className="text-pagina font-medium">{i.rotulo}</h1>,
  }))
const telas: RotaTela[] = [rotaH03, ...outras]

const permissoes = ['host.acessar', 'host.inicio', 'host.caixas']
if (busca.get('semRelatorio') !== '1') permissoes.push('relatorios.ver')
if (busca.get('exigeSenha') !== '1') permissoes.push('caixa.desfazer_divergencia')
definirSessaoTeste({ nome: 'Lucas', perfil: { ...PERFIS_TESTE.gerente, id: 'perfil-vitrine' }, permissoes, loja: LOJA_PNZ, lojas: [LOJA_PNZ] })

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.map((t) => ({
        ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
        element: (
          <React.Suspense fallback={null}>
            <t.Componente />
          </React.Suspense>
        ),
        handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
      })),
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/caixas'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
