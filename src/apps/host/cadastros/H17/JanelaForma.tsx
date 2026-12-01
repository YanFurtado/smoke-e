// Nova forma de pagamento e Editar: tipo (Crédito, Débito, PIX, Dinheiro, Vale, Outro), nome no caixa, maquininha
// ou conta, taxa %, recebe em, aceita troco, permite parcelar e mostrar no caixa. Escolher o tipo ajusta o resto.
import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, Chave, Janela, Opcao } from '@/ui'
import type { ContaH17, FormaH17 } from './fonte'
import { ajustarAoTipo, DIAS_RECEBE, formDe, formVazio, PARCELAS, PEDE_CONTA, textoRecebe, TIPOS, validar, type ErrosForma, type FormForma } from './regras'

export interface JanelaFormaProps {
  forma: FormaH17 | null
  formas: FormaH17[]
  contas: ContaH17[]
  aoSalvar: (f: FormForma) => Promise<ErrosForma | void>
  aoFechar: () => void
}

export function JanelaForma({ forma, formas, contas, aoSalvar, aoFechar }: JanelaFormaProps) {
  const idForm = useId()
  const nomeRef = useRef<HTMLInputElement>(null)
  const [f, setF] = useState<FormForma>(() => (forma ? formDe(forma) : formVazio(contas)))
  const [erros, setErros] = useState<ErrosForma>({})
  const [gravando, setGravando] = useState(false)

  const maquininhas = useMemo(
    () => [...new Set(formas.map((x) => x.maquininha?.trim()).filter((m): m is string => !!m))].sort((a, b) => a.localeCompare(b)),
    [formas],
  )
  const dias = DIAS_RECEBE.includes(f.recebe) ? DIAS_RECEBE : [...DIAS_RECEBE, f.recebe].sort((a, b) => a - b)

  function mudar(novo: Partial<FormForma>) {
    setF((a) => ({ ...a, ...novo }))
    setErros((e) => {
      const r = { ...e, geral: undefined }
      for (const k of Object.keys(novo)) {
        if (k === 'nome') r.nome = undefined
        if (k === 'destino' || k === 'novaMaquininha') r.destino = undefined
        if (k === 'taxa') r.taxa = undefined
      }
      return r
    })
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (gravando) return
    const v = validar(f, formas, forma?.id ?? null)
    setErros(v)
    if (Object.values(v).some(Boolean)) return
    setGravando(true)
    try {
      const r = await aoSalvar(f)
      if (r) setErros(r)
    } finally {
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo={forma ? `Editar forma de pagamento · ${forma.nome}` : 'Nova forma de pagamento'}
      aoFechar={aoFechar}
      largura={640}
      focoInicial={nomeRef}
      rodape={
        <>
          <Botao onClick={aoFechar} tecla="Esc">
            Cancelar
          </Botao>
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={gravando}>
            {gravando ? 'Salvando' : 'Salvar'}
          </Botao>
        </>
      }
    >
      <form id={idForm} noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-5">
        {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-celula text-secundario">Tipo</legend>
          <div className="flex flex-wrap gap-x-7 gap-y-1">
            {TIPOS.map((t) => (
              <Opcao key={t.id} name={`${idForm}-tipo`} rotulo={t.rotulo} checked={f.tipo === t.id} onChange={() => setF((a) => ajustarAoTipo(a, t.id, contas))} />
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 tablet:grid-cols-2">
          <Campo ref={nomeRef} rotulo="Nome no caixa" value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} erro={erros.nome} maxLength={40} autoComplete="off" />
          <div className="flex flex-col gap-2">
            <CampoSelecao
              rotulo="Maquininha ou conta"
              value={f.destino}
              onChange={(e) => mudar({ destino: e.target.value })}
              erro={f.destino === 'nova' ? undefined : erros.destino}
              ajuda={PEDE_CONTA.includes(f.tipo) ? undefined : 'Opcional'}
            >
              <option value="">{PEDE_CONTA.includes(f.tipo) ? 'Escolha' : 'Nenhuma'}</option>
              {contas.filter((c) => c.ativa || f.destino === `conta:${c.id}`).length > 0 && (
                <optgroup label="Contas">
                  {contas
                    .filter((c) => c.ativa || f.destino === `conta:${c.id}`)
                    .map((c) => (
                      <option key={c.id} value={`conta:${c.id}`}>
                        {c.nome}
                      </option>
                    ))}
                </optgroup>
              )}
              <optgroup label="Maquininhas">
                {maquininhas.map((m) => (
                  <option key={m} value={`maq:${m}`}>
                    {m}
                  </option>
                ))}
                <option value="nova">Outra maquininha…</option>
              </optgroup>
            </CampoSelecao>
            {f.destino === 'nova' && (
              <Campo
                aria-label="Nome da maquininha"
                placeholder="Ex.: Maquininha Terminal 02"
                value={f.novaMaquininha}
                onChange={(e) => mudar({ novaMaquininha: e.target.value })}
                erro={erros.destino}
                maxLength={40}
                autoFocus
              />
            )}
          </div>
          <Campo rotulo="Taxa" mono inputMode="decimal" sufixo="%" value={f.taxa} onChange={(e) => mudar({ taxa: e.target.value })} erro={erros.taxa} />
          <CampoSelecao rotulo="Recebe em" value={String(f.recebe)} onChange={(e) => mudar({ recebe: Number(e.target.value) })}>
            {dias.map((d) => (
              <option key={d} value={d}>
                {textoRecebe(d)}
              </option>
            ))}
          </CampoSelecao>
        </div>

        <div className="flex flex-col gap-1 border-t border-linha pt-4">
          <Chave className="w-full flex-row-reverse justify-between" rotulo="Aceita troco" ligada={f.troco} aoMudar={(v) => mudar({ troco: v })} />
          <div className="flex items-center gap-3">
            <Chave className="flex-1 flex-row-reverse justify-between" rotulo="Permite parcelar" ligada={f.parcelar} aoMudar={(v) => mudar({ parcelar: v })} />
            {f.parcelar && (
              <CampoSelecao aria-label="Parcelas" className="order-first ml-auto w-28 tablet:order-none" value={String(f.parcelas)} onChange={(e) => mudar({ parcelas: Number(e.target.value) })}>
                {PARCELAS.map((n) => (
                  <option key={n} value={n}>
                    Até {n}x
                  </option>
                ))}
              </CampoSelecao>
            )}
          </div>
          <Chave className="w-full flex-row-reverse justify-between" rotulo="Mostrar no caixa" sub="Desligada, some do F3 e da baixa" ligada={f.ativa} aoMudar={(v) => mudar({ ativa: v })} />
        </div>
      </form>
    </Janela>
  )
}
