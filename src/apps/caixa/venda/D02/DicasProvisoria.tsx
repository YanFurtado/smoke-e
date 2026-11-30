// Enquanto o D24 (Dicas) não chega, o botão Dicas abre só a tabela de teclas da especificação.
// Quando existir src/apps/caixa/venda/D24/Dicas.tsx, a Tela usa aquele no lugar deste.
import { Janela, Tecla } from '@/apps/caixa/_moldura'

const TECLAS: [string, string][] = [
  ['F1', 'Identificar cliente'],
  ['F3', 'Formas de pagamento'],
  ['F6', 'Cancelar cupom'],
  ['F7', 'Nova venda, guarda a atual'],
  ['F8', 'Trocar de venda'],
  ['F9', 'Observação no cupom'],
  ['F10', 'Alterar o valor de um item'],
  ['F11', 'Menu principal'],
  ['Escape', 'Volta para a tela anterior'],
]

export default function DicasProvisoria({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Janela titulo="Dicas" aoFechar={aoFechar} largura={520}>
      <div className="px-6 pt-5 pb-6">
        <h3 className="text-[15px] leading-[22px] font-medium">Teclas</h3>
        <dl className="mt-3 grid grid-cols-[64px_1fr] gap-x-4 gap-y-2.5 text-[14px] leading-5">
          {TECLAS.map(([t, o]) => (
            <div key={t} className="contents">
              <dt>
                <Tecla tecla={t} />
              </dt>
              <dd>{o}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Janela>
  )
}
