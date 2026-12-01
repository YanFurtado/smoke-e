// D16 · Enviar por WhatsApp: pede o número (vem o do cliente, se houver), valida DDD + número e abre a conversa
// com o resumo da venda pronto. Só abre o link: quem envia é o operador, no WhatsApp.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, Janela, reais } from '@/ui'
import { formatar } from '@/lib/dispositivos'
import { lerDetalhe, type VendaDetalhe } from './banco'
import { linkWhatsapp, mascaraTelefone, validarTelefone } from './telefone'
import type { PropsJanelaVenda } from './tipos'

const numero6 = (n: number | null) => String(n ?? 0).padStart(6, '0')
const dinheiro = (n: number) => reais(n).replace(/\u00a0/g, ' ')

/** Texto da conversa (formatação do WhatsApp: *negrito*). Sem dados internos: só o que o cliente já viu no cupom. */
export function resumoParaWhatsapp(v: VendaDetalhe): string {
  const ativos = v.itens.filter((i) => !i.cancelado)
  const linhas = [
    `*${v.loja.nome_fantasia || v.loja.nome}*`,
    `DAV ${numero6(v.numero)} · ${formatar.dataHora(v.finalizada_em ?? v.aberta_em)}`,
    '',
    ...ativos.map((i) => `${i.quantidade} × ${i.descricao}  ${dinheiro(i.total)}`),
    '',
    `*Total ${dinheiro(v.total)}*`,
    ...v.pagamentos.filter((p) => p.ativo).map((p) => `${p.forma}: ${dinheiro(p.valor)}`),
    '',
    'Obrigado pela compra!',
  ]
  return linhas.join('\n')
}

export function JanelaWhatsapp({ aberta, ...p }: PropsJanelaVenda) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, aoFechar, aoConcluir }: Omit<PropsJanelaVenda, 'aberta'>) {
  const idForm = useId()
  const campo = useRef<HTMLInputElement>(null)
  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [fone, setFone] = useState('')
  const [erro, setErro] = useState<string | undefined>()
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    lerDetalhe(vendaId)
      .then((v) => {
        if (!vivo) return
        setVenda(v)
        setFone(mascaraTelefone(v.cliente?.telefone ?? ''))
      })
      .catch((e) => vivo && setErroLeitura(e instanceof Error ? e.message : 'Erro no servidor. Tente de novo'))
    return () => {
      vivo = false
    }
  }, [vendaId])

  const cancelada = venda?.situacao === 'cancelada'
  const texto = venda ? resumoParaWhatsapp(venda) : ''

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!venda || cancelada) return
    const t = validarTelefone(fone)
    if (!t.ok) {
      setErro(t.erro)
      campo.current?.focus()
      return
    }
    window.open(linkWhatsapp(t.digitos, texto), '_blank', 'noopener,noreferrer')
    aoConcluir?.(`Conversa aberta no WhatsApp com o resumo do DAV ${numero6(venda.numero)}`)
    aoFechar()
  }

  return (
    <Janela
      aberta
      titulo={venda ? `WhatsApp · DAV ${numero6(venda.numero)}` : 'Enviar por WhatsApp'}
      aoFechar={aoFechar}
      largura={520}
      focoInicial={campo}
      rodape={
        <Botao type="submit" form={idForm} variante="principal" tecla="Enter" icone="whats" disabled={!venda || cancelada}>
          Abrir WhatsApp
        </Botao>
      }
    >
      <form id={idForm} onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {erroLeitura && <Aviso tom="erro" titulo={erroLeitura} />}
        {cancelada && <Aviso tom="erro" titulo="DAV cancelado não é enviado" />}
        <Campo
          ref={campo}
          rotulo="Telefone com DDD"
          mono
          inputMode="tel"
          autoComplete="off"
          placeholder="(87) 99999-9999"
          value={fone}
          erro={erro}
          ajuda={venda?.cliente?.telefone ? `Telefone de ${venda.cliente.nome}` : undefined}
          onChange={(e) => {
            setFone(mascaraTelefone(e.target.value))
            setErro(undefined)
          }}
        />
        <div className="flex flex-col gap-1">
          <span className="text-celula leading-4 text-secundario">Mensagem</span>
          <pre aria-label="Mensagem" className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-controle border border-linha bg-campo px-3 py-2 font-sans text-celula text-secundario">
            {texto || 'Lendo a venda'}
          </pre>
        </div>
      </form>
    </Janela>
  )
}
