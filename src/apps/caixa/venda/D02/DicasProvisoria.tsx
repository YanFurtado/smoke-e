// Enquanto o D24 (Dicas) não chega, o botão Dicas abre só a tabela de teclas da especificação.
// Quando existir src/apps/caixa/venda/D24/Dicas.tsx, a Tela usa aquele no lugar deste.
import { Janela, Tecla } from '@/ui'

const TECLAS: [string, string][] = [
  ['F1', 'Identificar cliente'],
  ['F3', 'Formas de pagamento'],
  ['F6', 'Cancelar cupom'],
  ['F7', 'Nova venda, guarda a atual'],
  ['F8', 'Trocar de venda'],
  ['F9', 'Observação no cupom'],
  ['F10', 'Alterar o valor de um item'],
  ['F11', 'Menu principal'],
  ['Esc', 'Volta para a tela anterior'],
]

export default function DicasProvisoria({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Janela aberta titulo="Dicas" aoFechar={aoFechar} largura={520}>
      <h3 className="text-destaque font-medium">Teclas</h3>
      <dl className="mt-3 grid grid-cols-[64px_1fr] gap-x-4 gap-y-2.5 text-corpo">
        {TECLAS.map(([t, o]) => (
          <div key={t} className="contents">
            <dt>
              <Tecla>{t}</Tecla>
            </dt>
            <dd>{o}</dd>
          </div>
        ))}
      </dl>
    </Janela>
  )
}
