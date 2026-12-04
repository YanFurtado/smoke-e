/*
  Novo colaborador e edição (O06), por salvar_colaborador. O PIN é de 4 a 6 números, a regra do banco, e nunca volta do
  banco (fica guardado com bcrypt): na edição, vazio mantém o PIN de hoje. Um envio por vez; na criação, se a resposta se
  perder, a lista é lida de novo antes de dizer se o colaborador foi gravado (conferirColaboradorNovo).
*/
import { useRef, useState } from 'react'
import { useSessao } from '@/lib/sessao'
import { Botao, cx, Janela } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import type { ColaboradorEquipe } from '../_comum/dados'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useAcao } from '../_comum/gravacao'
import { SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { lerDinheiro } from '../O03/demonstrativo'
import { conferirColaboradorNovo, CORES_COLABORADOR, formatarPercentual, lerPercentual, PIN_VALIDO, SLUG_VALIDO, TEXTO_PIN, TEXTO_SLUG, lerEquipe, type DadosColaborador } from './equipe'
import { gravarColaborador } from './escrever'

interface Props {
  /** Edição: o colaborador de hoje. Sem isto, é um colaborador novo. */
  colaborador?: ColaboradorEquipe
  /** A lista de agora (para conferir a criação depois de uma resposta perdida). */
  lista: ColaboradorEquipe[]
  /** Loja que vem marcada num colaborador novo (a do filtro, se houver). */
  lojaInicial?: string
  aoFechar: () => void
  /** Gravou (ou o banco confirmou na releitura): o texto do aviso. */
  aoGravar: (aviso: string) => void
  /** O banco pode ter gravado e a resposta se perdeu: a tela lê a lista de novo. */
  aoIncerto: () => void
}

const campoMeta = (n: number) => n.toFixed(2).replace('.', ',')

export function FormColaborador({ colaborador, lista, lojaInicial, aoFechar, aoGravar, aoIncerto }: Props) {
  const { sessao } = useSessao()
  const editando = !!colaborador
  const lojas = sessao?.lojas ?? []
  const [nome, setNome] = useState(colaborador?.nome ?? '')
  const [loja, setLoja] = useState(colaborador?.loja ?? lojaInicial ?? (lojas.length === 1 ? lojas[0].sigla : ''))
  const [slug, setSlug] = useState(colaborador?.slug ?? '')
  const [pin, setPin] = useState('')
  const [verPin, setVerPin] = useState(false)
  const [meta, setMeta] = useState(colaborador ? campoMeta(colaborador.meta_mensal) : '')
  const [comissao, setComissao] = useState('')
  // na edição a cor só vai ao banco se a pessoa escolher outra (o banco guarda também 'y' e 'p' do protótipo)
  const [cor, setCor] = useState<string | null>(editando ? null : CORES_COLABORADOR[0].valor)
  const [ativo, setAtivo] = useState(colaborador?.ativo ?? true)
  const [erros, setErros] = useState<Partial<Record<'nome' | 'loja' | 'slug' | 'pin' | 'meta' | 'comissao' | 'geral', string>>>({})
  /** Resposta perdida na criação que a releitura não resolveu: só conferir de novo. */
  const [semConferir, setSemConferir] = useState<DadosColaborador | null>(null)
  const acao = useAcao()
  const primeiro = useRef<HTMLInputElement>(null)

  async function conferir(dados: DadosColaborador) {
    let depois = null
    try {
      depois = await lerEquipe('mes')
    } catch {
      depois = null
    }
    const r = conferirColaboradorNovo(dados, lista, depois)
    if (r === 'gravado') {
      setSemConferir(null)
      return aoGravar(`${dados.nome} cadastrado(a) na loja ${dados.loja} (conferido no banco)`)
    }
    if (r === 'nao_gravou') {
      setSemConferir(null)
      return setErros({ geral: 'A conexão falhou e o colaborador não foi gravado. Pode cadastrar de novo.' })
    }
    setSemConferir(dados)
    setErros({ geral: `Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}` })
  }

  async function enviar(e?: { preventDefault: () => void }) {
    e?.preventDefault()
    if (semConferir) {
      const r = await acao.rodar(() => conferir(semConferir))
      return void r
    }
    const novos: typeof erros = {}
    const nomeLimpo = nome.trim()
    if (!nomeLimpo) novos.nome = 'Informe o nome'
    if (!loja) novos.loja = 'Escolha a loja'
    const slugLimpo = slug.trim().toLowerCase()
    if (editando && !slugLimpo) novos.slug = TEXTO_SLUG
    if (slugLimpo && !SLUG_VALIDO.test(slugLimpo)) novos.slug = TEXTO_SLUG
    if (!editando && !PIN_VALIDO.test(pin)) novos.pin = pin ? TEXTO_PIN : 'Informe o PIN (4 a 6 números)'
    if (editando && pin && !PIN_VALIDO.test(pin)) novos.pin = TEXTO_PIN
    const valorMeta = meta.trim() ? lerDinheiro(meta) : undefined
    if (valorMeta === null || (editando && valorMeta === undefined)) novos.meta = 'Informe uma meta maior que zero'
    const pct = lerPercentual(comissao)
    if (pct === null) novos.comissao = 'Comissão de 0 a 50%'
    setErros(novos)
    if (Object.keys(novos).length) return

    const dados: DadosColaborador = { nome: nomeLimpo, loja }
    if (cor) dados.cor = cor
    if (slugLimpo) dados.slug = slugLimpo
    if (pin) dados.pin = pin
    if (valorMeta !== undefined && valorMeta !== null) dados.meta_mensal = valorMeta
    // O banco não diz se a comissão de hoje é a própria ou a da loja: vazio nunca mexe nela
    if (pct !== undefined) dados.comissao_pct = pct
    if (editando) dados.ativo = ativo

    const r = await acao.rodar(() => gravarColaborador(colaborador?.id ?? null, dados))
    if (!r) return
    if (r.ok) return aoGravar(editando ? `Dados de ${dados.nome} salvos` : `${dados.nome} cadastrado(a) na loja ${dados.loja}`)
    if (respostaIncerta(r.erro)) {
      if (editando) {
        // salvar de novo com os mesmos dados dá o mesmo resultado; a lista é lida de novo para a tela mostrar o que o banco tem
        aoIncerto()
        return setErros({ geral: 'Sem resposta do servidor. Atualizei a lista para você conferir; se não mudou, salve de novo.' })
      }
      const c = await acao.rodar(() => conferir(dados))
      return void c
    }
    setErros({ geral: mensagemDoErro(r.erro) })
  }

  const trancado = acao.gravando || !!semConferir
  return (
    <Janela
      aberta
      titulo={editando ? `Editar ${colaborador.nome}` : 'Novo colaborador'}
      aoFechar={aoFechar}
      largura={520}
      focoInicial={primeiro}
      rodape={
        <>
          <Botao onClick={aoFechar}>{semConferir ? 'Fechar' : 'Cancelar'}</Botao>
          <BotaoLoja variante="verde" disabled={acao.gravando} onClick={() => void enviar()}>
            {acao.gravando ? 'Salvando' : semConferir ? 'Conferir de novo' : editando ? 'Salvar' : 'Cadastrar'}
          </BotaoLoja>
        </>
      }
    >
      <form noValidate onSubmit={enviar} className="grid gap-4" aria-label={editando ? 'Editar colaborador' : 'Novo colaborador'}>
        <CampoLoja ref={primeiro} rotulo="Nome" placeholder="Primeiro nome" value={nome} disabled={trancado} erro={erros.nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
        <div className="grid gap-4 tablet:grid-cols-2">
          <SelecaoLoja
            visivel
            rotulo="Loja"
            valor={loja}
            desativado={trancado}
            aoMudar={setLoja}
            opcoes={[{ valor: '', rotulo: 'Selecione a loja' }, ...lojas.map((l) => ({ valor: l.sigla, rotulo: l.sigla }))]}
          />
          <div className="grid gap-1.5">
            <CampoLoja
              rotulo={editando ? 'Novo PIN (vazio mantém o de hoje)' : 'PIN'}
              type={verPin ? 'text' : 'password'}
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={pin}
              disabled={trancado}
              erro={erros.pin}
              ajuda={erros.pin ? undefined : '4 a 6 números. É com ele que o colaborador entra.'}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <button type="button" onClick={() => setVerPin((v) => !v)} aria-pressed={verPin} className="justify-self-start text-[13px] font-semibold text-loja-verde-escuro hover:underline">
              {verPin ? 'Esconder o PIN' : 'Mostrar o PIN'}
            </button>
          </div>
        </div>
        {erros.loja && (
          <p role="alert" className="-mt-2 text-xs font-medium text-loja-erro">
            {erros.loja}
          </p>
        )}
        <div className="grid gap-4 tablet:grid-cols-2">
          <CampoLoja
            rotulo="Meta mensal (R$)"
            inputMode="decimal"
            placeholder={editando ? undefined : '0,00'}
            value={meta}
            disabled={trancado}
            erro={erros.meta}
            ajuda={erros.meta || editando ? undefined : 'Vazio: vale a meta padrão do sistema.'}
            onChange={(e) => setMeta(e.target.value)}
          />
          <CampoLoja
            rotulo="Comissão própria (%)"
            inputMode="decimal"
            placeholder="0 a 50"
            value={comissao}
            disabled={trancado}
            erro={erros.comissao}
            ajuda={
              erros.comissao
                ? undefined
                : editando
                  ? `Hoje: ${formatarPercentual(colaborador.comissao_pct)}%. Vazio: não muda.`
                  : 'Vazio: vale a comissão da loja (Ajustes).'
            }
            onChange={(e) => setComissao(e.target.value)}
          />
        </div>
        <CampoLoja
          rotulo="Link de venda (opcional)"
          placeholder="Vazio: criado a partir do nome"
          value={slug}
          disabled={trancado}
          erro={erros.slug}
          ajuda={erros.slug ? undefined : 'Aparece no endereço que o colaborador divulga.'}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          autoComplete="off"
        />
        <fieldset disabled={trancado} className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium text-loja-secundario">Cor do círculo</legend>
          <div role="radiogroup" aria-label="Cor do círculo" className="flex gap-2">
            {CORES_COLABORADOR.map((c) => (
              <button
                key={c.valor}
                type="button"
                role="radio"
                aria-checked={cor === c.valor}
                aria-label={c.rotulo}
                onClick={() => setCor(c.valor)}
                className={cx('size-9 rounded-full border-2 transition-shadow', cor === c.valor ? 'border-loja-preto shadow-[0_0_0_2px_#fff_inset]' : 'border-transparent')}
                style={{ background: c.valor }}
              />
            ))}
          </div>
        </fieldset>
        {editando && (
          <label className="flex items-center gap-3 text-[14px]">
            <input type="checkbox" checked={ativo} disabled={trancado} onChange={(e) => setAtivo(e.target.checked)} className="size-5 accent-loja-verde" />
            <span>
              Ativo
              <small className="block text-[12.5px] text-loja-apagado">Quem fica inativo não entra mais com o PIN e deixa de aparecer para receber pedidos.</small>
            </span>
          </label>
        )}
        {erros.geral && (
          <p role="alert" className="rounded-controle bg-loja-erro/8 px-3.5 py-2.5 text-[13.5px] font-medium text-loja-erro">
            {erros.geral}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Janela>
  )
}
