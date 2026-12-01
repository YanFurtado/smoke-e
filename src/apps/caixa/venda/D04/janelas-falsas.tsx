// Só para testes (Vitest): no lugar das janelas de Troca (D18), Devolução (D19) e Crédito do cliente (D21), que falam com
// o banco por conta própria e têm testes nas pastas delas. Estas só mostram o que a tela de venda passou e deixam o teste
// "concluir" a operação, para provar o encaixe (qual venda recebe a troca, que cliente vem preenchido, o que a venda faz depois).
//   vi.mock('@/apps/caixa/movimentos/D18', async () => (await import('../D04/janelas-falsas')).d18Falso)
import { Botao, Janela } from '@/ui'

interface PropsComum {
  aberta: boolean
  aoFechar: () => void
}

function Falsa({ titulo, aoFechar, children, rotuloBotao, aoClicar }: { titulo: string; aoFechar: () => void; children?: React.ReactNode; rotuloBotao: string; aoClicar: () => void }) {
  return (
    <Janela aberta titulo={titulo} aoFechar={aoFechar} rodape={<Botao onClick={aoClicar}>{rotuloBotao}</Botao>}>
      {children}
    </Janela>
  )
}

export const d18Falso = {
  JanelaTroca: (p: PropsComum & { vendaDestinoId?: string | null; aoTrocar?: (r: unknown) => void; aoConcluir?: (aviso?: string) => void }) =>
    !p.aberta ? null : (
      <Falsa
        titulo="Troca (teste)"
        aoFechar={p.aoFechar}
        rotuloBotao="Registrar a troca"
        aoClicar={() => {
          p.aoTrocar?.({ trocaId: 't-1', valor: 30, vendaDestinoId: p.vendaDestinoId, vendaOrigemNumero: 12 })
          p.aoConcluir?.('Troca registrada: crédito de R$ 30,00 na venda aberta')
          p.aoFechar()
        }}
      >
        <p data-testid="troca-destino">{p.vendaDestinoId ?? 'sem venda'}</p>
      </Falsa>
    ),
  JanelaDesfazerTroca: (p: PropsComum & { vendaId: string; aoConcluir?: () => void }) =>
    !p.aberta ? null : (
      <Falsa titulo="Desfazer troca (teste)" aoFechar={p.aoFechar} rotuloBotao="Desfazer a troca" aoClicar={() => p.aoConcluir?.()}>
        <p data-testid="desfazer-venda">{p.vendaId}</p>
      </Falsa>
    ),
  creditoDaTroca: () => 0,
  numeroDoTicket: () => '',
}

export const d19Falso = {
  JanelaDevolucao: (p: PropsComum & { aoConcluir?: (aviso?: string) => void }) =>
    !p.aberta ? null : (
      <Falsa
        titulo="Devolução (teste)"
        aoFechar={p.aoFechar}
        rotuloBotao="Registrar a devolução"
        aoClicar={() => {
          p.aoConcluir?.('Devolução registrada: R$ 15,00 · R$ 15,00 em Dinheiro')
          p.aoFechar()
        }}
      />
    ),
  abatimentoDasParcelas: () => 0,
  opcoesDeReembolso: () => [],
}

export const d21Falso = {
  JanelaCreditoCliente: (p: PropsComum & { clienteInicial?: { id: string; nome: string } | null; aoConcluir?: (id: string, c: { id: string; nome: string; telefone: string | null }, valor: number) => void }) =>
    !p.aberta ? null : (
      <Falsa
        titulo="Crédito do cliente (teste)"
        aoFechar={p.aoFechar}
        rotuloBotao="Lançar o crédito"
        aoClicar={() => {
          p.aoConcluir?.('mov-1', { id: p.clienteInicial?.id ?? 'c-x', nome: p.clienteInicial?.nome ?? 'Cliente X', telefone: null }, 25)
          p.aoFechar()
        }}
      >
        <p data-testid="credito-cliente">{p.clienteInicial?.nome ?? 'sem cliente'}</p>
      </Falsa>
    ),
}
