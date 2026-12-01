// D17 · Cancelar venda finalizada (menu ⋯ do D16). Passo 1: motivo (cliente desistiu, erro de lançamento, produto com
// defeito ou outro com observação) com o que acontece ao lado, vindo do banco; passo 2: senha do supervisor
// (venda.cancelar_finalizada). Quem já tem a permissão confirma num Sim/Não e cancela direto. O banco devolve os
// produtos à frente, tira a compra do histórico, devolve o crédito, cancela o que falta do prazo e grava motivo e
// quem autorizou. Bloqueios (devolução, parcela paga, DAV importado, caixa fechado) chegam na prévia e travam o botão.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, cx, Icone, Janela, Opcao, reais } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { formatar } from '@/lib/dispositivos'
import { useConfirmar } from '@/apps/caixa/_moldura'
import { CampoTexto } from '../D20/CampoTexto'
import { Passos } from '../D16/Passos'
import { CamposSupervisor, useSupervisor } from '../D16/supervisor'
import type { PropsJanelaVenda } from '../D16/tipos'
import { cancelar, lerPrevia, lerVenda, PERMISSAO, type PreviaCancelamento, type VendaDetalhe } from './banco'
import { efeitosDoCancelamento, MOTIVOS, rotuloDoMotivo, type Motivo } from './regras'

const numero6 = (n: number | null) => String(n ?? 0).padStart(6, '0')
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')

export function JanelaCancelarVenda({ aberta, ...p }: PropsJanelaVenda) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, aoFechar, aoConcluir }: Omit<PropsJanelaVenda, 'aberta'>) {
  const idForm = useId()
  const idMotivo = useId()
  const confirmar = useConfirmar()
  const sup = useSupervisor(PERMISSAO)
  const formRef = useRef<HTMLFormElement>(null)
  const primeiraOpcao = useRef<HTMLInputElement>(null)
  const campoObs = useRef<HTMLTextAreaElement>(null)
  const campoSenha = useRef<HTMLInputElement>(null)
  // Trava síncrona contra duplo envio (Enter duas vezes): o estado `enviando` só vale no próximo render.
  const emVoo = useRef(false)

  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [previa, setPrevia] = useState<PreviaCancelamento | null>(null)
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)
  const [motivo, setMotivo] = useState<Motivo>('cliente_desistiu')
  const [obs, setObs] = useState('')
  const [erroObs, setErroObs] = useState<string | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [passo, setPasso] = useState<1 | 2>(1)
  const [enviando, setEnviando] = useState(false)

  const ler = useCallback(async () => {
    try {
      const [v, p] = await Promise.all([lerVenda(vendaId), lerPrevia(vendaId)])
      setVenda(v)
      setPrevia(p)
      setErroLeitura(null)
    } catch (e) {
      setErroLeitura(mensagem(e))
    }
  }, [vendaId])
  useEffect(() => {
    void ler()
  }, [ler])

  const numero = numero6(venda?.numero ?? null)
  const efeitos = previa ? efeitosDoCancelamento(previa) : []
  const bloqueado = !!previa && !previa.pode_cancelar
  const podeEnviar = !!venda && !!previa && !bloqueado && !enviando

  async function executar() {
    if (emVoo.current || !podeEnviar) return
    emVoo.current = true
    setErro(null)
    setEnviando(true)
    try {
      const r = await sup.conferir(`Cancelar venda DAV ${numero} · ${rotuloDoMotivo(motivo)}`)
      if (!r.ok) return
      await cancelar({ vendaId, motivo, observacao: obs.trim() || undefined, token: r.token })
      aoConcluir?.(`DAV ${numero} cancelado`)
      aoFechar()
    } catch (e) {
      const codigo = e instanceof ErroRpc ? e.codigo : ''
      if (codigo === 'senha_supervisor' || codigo === 'senha_administrador') {
        sup.exigir()
        setPasso(2)
        setErro('Esta função pede a senha do supervisor')
      } else if (codigo === 'observacao_obrigatoria') {
        setPasso(1)
        setErroObs(mensagem(e))
      } else if (codigo === 'cancelamento_bloqueado') {
        // Uma resposta perdida deixa a venda já cancelada e a nova tentativa volta bloqueada ("não está finalizada"): conclui.
        let atual: VendaDetalhe | null = null
        try {
          atual = await lerVenda(vendaId)
        } catch {
          /* sem conexão: cai no bloqueio mostrado abaixo */
        }
        if (atual?.situacao === 'cancelada') {
          aoConcluir?.('DAV já cancelado')
          aoFechar()
        } else {
          // Mudou depois da prévia (devolução, baixa de parcela, caixa fechado): mostra o bloqueio de agora.
          setPasso(1)
          await ler()
        }
      } else {
        setErro(mensagem(e))
      }
    } finally {
      emVoo.current = false
      setEnviando(false)
    }
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (!podeEnviar) return
    if (passo === 1) {
      if (motivo === 'outro' && !obs.trim()) {
        setErroObs('Descreva o motivo')
        campoObs.current?.focus()
        return
      }
      setErroObs(undefined)
      setErro(null)
      if (sup.pede) {
        setPasso(2)
        requestAnimationFrame(() => campoSenha.current?.focus())
        return
      }
      const sim = await confirmar({
        titulo: 'Cancelar venda',
        pergunta: `Cancelar o DAV ${numero}?`,
        detalhe: `${rotuloDoMotivo(motivo)} · ${reais(venda?.total ?? 0)}`,
        rotuloSim: 'Cancelar venda',
        perigo: true,
      })
      if (!sim) return
    }
    await executar()
  }

  const quando = venda ? formatar.dataHora(venda.finalizada_em ?? venda.aberta_em) : ''

  return (
    <Janela
      aberta
      titulo={passo === 1 ? `Cancelar venda DAV ${numero}` : 'Senha do supervisor'}
      aoFechar={() => (passo === 2 ? setPasso(1) : aoFechar())}
      largura={820}
      focoInicial={primeiraOpcao}
      rodape={
        <>
          <Passos passos={['Motivo', 'Senha do supervisor']} atual={passo} />
          <Botao type="submit" form={idForm} variante="perigo" tecla="Enter" disabled={!podeEnviar}>
            {passo === 2 ? (enviando ? 'Autorizando' : 'Autorizar') : enviando ? 'Cancelando' : 'Cancelar venda'}
          </Botao>
        </>
      }
    >
      <form ref={formRef} id={idForm} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
        {erroLeitura && (
          <Aviso
            tom="erro"
            titulo={erroLeitura}
            acao={
              <Botao tamanho="compacto" onClick={() => void ler()}>
                Tentar de novo
              </Botao>
            }
          />
        )}
        {bloqueado && <Aviso tom="erro" titulo={previa?.bloqueio ?? 'Esta venda não pode ser cancelada'} />}
        {erro && <Aviso tom="erro" titulo={erro} />}

        {passo === 1 ? (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-linha pb-3">
              <p className="min-w-0 text-celula text-secundario">
                {venda ? [venda.cliente?.nome ?? 'Cliente não identificado', quando, venda.caixa_de ?? venda.operador].filter(Boolean).join(' · ') : 'Lendo a venda'}
              </p>
              {venda && <span className="shrink-0 font-mono text-janela font-medium tablet:text-pagina">{reais(venda.total)}</span>}
            </div>
            <div className="grid gap-5 tablet:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4">
                <div role="radiogroup" aria-labelledby={idMotivo} className="flex flex-col gap-1">
                  <span id={idMotivo} className="text-celula leading-4 text-secundario">
                    Motivo
                  </span>
                  {MOTIVOS.map((m, i) => (
                    <Opcao
                      key={m.id}
                      ref={i === 0 ? primeiraOpcao : undefined}
                      name={`motivo-${idMotivo}`}
                      rotulo={m.rotulo}
                      checked={motivo === m.id}
                      onChange={() => {
                        setMotivo(m.id)
                        setErroObs(undefined)
                      }}
                    />
                  ))}
                </div>
                <CampoTexto
                  ref={campoObs}
                  rotulo={motivo === 'outro' ? 'Observação (obrigatória)' : 'Observação (opcional)'}
                  rows={3}
                  maxLength={300}
                  value={obs}
                  erro={erroObs}
                  onChange={(e) => {
                    setObs(e.target.value)
                    setErroObs(undefined)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      formRef.current?.requestSubmit()
                    }
                  }}
                />
              </div>
              <section aria-label="O que acontece" className="flex min-w-0 flex-col rounded-cartao bg-campo px-4 py-3">
                <h3 className="pb-1 text-celula text-secundario">O que acontece</h3>
                {!previa ? (
                  <p className="py-3 text-corpo text-apagado">{erroLeitura ? '' : 'Conferindo a venda'}</p>
                ) : efeitos.length === 0 ? (
                  <p className="py-3 text-corpo text-apagado">Nada a devolver ou estornar</p>
                ) : (
                  <ul className="flex flex-col">
                    {efeitos.map((e) =>
                      e.sub ? (
                        <li key={e.chave} className="flex min-h-8 items-center gap-3 pl-9 text-celula text-secundario">
                          <span className="min-w-0 flex-1">{e.texto}</span>
                          {e.valor != null && <span className="shrink-0 font-mono">{reais(e.valor)}</span>}
                        </li>
                      ) : (
                        <li key={e.chave} className={cx('flex min-h-11 items-center gap-3 border-t border-linha text-corpo first:border-t-0')}>
                          <Icone nome={e.icone} className="shrink-0 text-secundario" />
                          <span className="min-w-0 flex-1">{e.texto}</span>
                          {e.valor != null && <span className="shrink-0 font-mono">{reais(e.valor)}</span>}
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </section>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-controle bg-campo px-4 py-3">
              <p className="text-corpo font-medium">Cancelar venda DAV {numero}</p>
              <p className="text-celula text-secundario">
                {rotuloDoMotivo(motivo)} · {reais(venda?.total ?? 0)}
              </p>
            </div>
            <CamposSupervisor s={sup} campoSenha={campoSenha} />
          </>
        )}
      </form>
    </Janela>
  )
}
