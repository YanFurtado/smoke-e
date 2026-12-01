// D24 · Dicas: o uso do caixa com as mesmas regras da especificação (teclas, "2*produto", "-1", vendas
// simultâneas, listas). O botão Dicas do Caixa livre (D02) carrega este arquivo sozinho.
// Só texto: nada aqui executa função. Esc fecha e volta (Janela de @/ui).
import type { ReactNode } from 'react'
import { Janela, Tecla } from '@/ui'

type Linha = { chave: ReactNode; texto: string }

/** Exemplo digitado na busca ("2*006264"): Menlo num quadrinho de campo, não é tecla. */
function Digitado({ children }: { children: string }) {
  return <code className="inline-flex h-6 items-center rounded-tecla bg-campo px-2 font-mono text-celula text-tinta">{children}</code>
}

const teclas = (...nomes: string[]) => (
  <span className="flex gap-1">
    {nomes.map((n) => (
      <Tecla key={n}>{n}</Tecla>
    ))}
  </span>
)

export const NA_BUSCA: Linha[] = [
  { chave: <Digitado>2*006264</Digitado>, texto: 'Lança 2 unidades. Só quantidade inteira' },
  { chave: <Digitado>-1</Digitado>, texto: 'Cancela o item 1 do cupom, sem senha. Os itens são renumerados' },
  { chave: <Digitado>6264</Digitado>, texto: 'O cadastro pode ser digitado sem os zeros' },
  { chave: <Digitado>essencia</Digitado>, texto: 'A busca não liga para acento' },
  { chave: teclas('Enter'), texto: 'Lança direto quando o código de barras ou o cadastro bate' },
  { chave: teclas('Esc'), texto: 'Depois de um aviso, volta à busca com o texto selecionado' },
]

export const VENDAS_SIMULTANEAS: Linha[] = [
  { chave: teclas('F7'), texto: 'Abre outra venda sem esperar a atual terminar' },
  { chave: teclas('F8'), texto: 'Troca entre as vendas abertas' },
]

export const CLIENTE_E_PAGAMENTO: Linha[] = [
  { chave: teclas('F2'), texto: 'Novo cadastro, dentro do F1' },
  { chave: teclas('F4'), texto: 'Histórico completo, dentro do F1' },
  { chave: teclas('F1'), texto: 'Cliente, dentro do pagamento' },
  { chave: teclas('F8'), texto: 'Desconto e acréscimo, dentro do pagamento' },
]

/** Tabela de teclas da especificação (Teclas de atalho e Menu principal). F2, F4 e F5 não existem na venda. */
export const TECLAS: Linha[] = [
  { chave: teclas('F1'), texto: 'Identificar cliente' },
  { chave: teclas('F3'), texto: 'Formas de pagamento' },
  { chave: teclas('F6'), texto: 'Cancelar cupom' },
  { chave: teclas('F7'), texto: 'Nova venda, guarda a atual (até 4)' },
  { chave: teclas('F8'), texto: 'Trocar de venda' },
  { chave: teclas('F9'), texto: 'Observação no cupom' },
  { chave: teclas('F10'), texto: 'Alterar o valor de um item' },
  { chave: teclas('F11'), texto: 'Menu principal' },
  { chave: teclas('Esc'), texto: 'Volta para a tela anterior' },
]

export const NAS_LISTAS: Linha[] = [
  { chave: teclas('↑', '↓'), texto: 'Escolhe na lista' },
  { chave: teclas('Home', 'End'), texto: 'Primeiro e último' },
  { chave: teclas('PgUp', 'PgDn'), texto: 'Pulam 10' },
  { chave: teclas('Enter'), texto: 'Usa o que está escolhido' },
]

function Grupo({ titulo, linhas, nota, larguraChave }: { titulo: string; linhas: Linha[]; nota?: string; larguraChave: string }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <h3 className="text-destaque">{titulo}</h3>
      <dl className="grid gap-x-4 gap-y-2.5 text-corpo" style={{ gridTemplateColumns: `${larguraChave} minmax(0,1fr)` }}>
        {linhas.map((l) => (
          <div key={l.texto} className="contents">
            <dt className="flex min-h-6 items-start">{l.chave}</dt>
            <dd className="text-tinta">{l.texto}</dd>
          </div>
        ))}
      </dl>
      {nota && <p className="text-celula text-secundario">{nota}</p>}
    </section>
  )
}

export default function Dicas({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Janela aberta titulo="Dicas" aoFechar={aoFechar} largura={1000}>
      <div className="-mx-2 grid gap-8 tablet:mx-2 tablet:my-1 tablet:grid-cols-2 tablet:gap-0 tablet:[&>*:first-child]:border-r tablet:[&>*:first-child]:border-linha tablet:[&>*:first-child]:pr-6 tablet:[&>*:last-child]:pl-6">
        <div className="flex flex-col gap-7">
          <Grupo titulo="Na busca" linhas={NA_BUSCA} larguraChave="96px" />
          <Grupo
            titulo="Vendas simultâneas"
            linhas={VENDAS_SIMULTANEAS}
            nota="Cada venda guarda os seus itens, cliente, desconto e observação"
            larguraChave="96px"
          />
          <Grupo titulo="Cliente e pagamento" linhas={CLIENTE_E_PAGAMENTO} larguraChave="96px" />
        </div>
        <div className="flex flex-col gap-7 border-t border-linha pt-8 tablet:border-t-0 tablet:pt-0">
          <Grupo titulo="Teclas" linhas={TECLAS} larguraChave="96px" />
          <Grupo titulo="Nas listas" linhas={NAS_LISTAS} larguraChave="96px" />
        </div>
      </div>
    </Janela>
  )
}
