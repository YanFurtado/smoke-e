// D14 · Cadastro rápido (F2). Aberto pelo F1 (D13) ou pela venda. Enter salva e já usa o cliente na venda:
// quem chama recebe o cliente em aoSalvar e põe na venda (definir_cliente_venda).
import { useState, type ChangeEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, Janela, Marcacao, useTeclas, type MapaTeclas } from '@/ui'
import { cadastrarCliente, ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import {
  campoDoTexto,
  CAMPO_DO_ERRO,
  dataParaIso,
  mascaraData,
  mascaraDocumento,
  mascaraTelefone,
  soDigitos,
  UFS,
  validar,
  type Erros,
  type Formulario,
} from './formato'

/** Cliente recém-cadastrado (o mesmo formato do cliente escolhido no F1). */
export interface ClienteCadastrado {
  id: string
  nome: string
  telefone: string | null
}

export interface CadastroRapidoProps {
  aberta: boolean
  /**
   * Cliente gravado: "Salvar e usar na venda". Pode devolver uma promessa; se ela falhar (ErroRpc), a mensagem
   * aparece na janela. Quem chama fecha a janela quando der certo.
   */
  aoSalvar: (cliente: ClienteCadastrado) => void | Promise<void>
  /** Esc ou ×: fecha sem gravar. */
  aoFechar: () => void
  /** O que foi digitado na busca do F1: vai para o campo certo (CPF/CNPJ, telefone ou nome). */
  textoInicial?: string
}

export function CadastroRapido({ aberta, ...props }: CadastroRapidoProps) {
  if (!aberta) return null
  return <JanelaCadastro {...props} />
}

function inicial(texto: string | undefined): Formulario {
  const f: Formulario = { documento: '', telefone: '', nome: '', nascimento: '', email: '', cidade: '', uf: 'BA', aceitaOfertas: false }
  const c = campoDoTexto(texto ?? '')
  if (c) f[c.campo] = c.valor
  return f
}

function JanelaCadastro({ aoSalvar, aoFechar, textoInicial }: Omit<CadastroRapidoProps, 'aberta'>) {
  const { sessao } = useSessao()
  const [f, setF] = useState<Formulario>(() => inicial(textoInicial))
  const [erros, setErros] = useState<Erros>({})
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // Depois de gravar, uma falha ao usar na venda não pode cadastrar de novo (documento repetido).
  const [gravado, setGravado] = useState<ClienteCadastrado | null>(null)

  // Primeiro campo vazio entre documento, telefone e nome recebe o foco.
  const [foco] = useState<keyof Formulario>(() => (['documento', 'telefone', 'nome'] as const).find((k) => !f[k]) ?? 'nascimento')

  const mudar =
    (campo: keyof Formulario, mascara?: (t: string) => string) =>
    (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const valor = e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : mascara ? mascara(e.target.value) : e.target.value
      setF((atual) => ({ ...atual, [campo]: valor }))
      setErros((atual) => {
        const resto = { ...atual }
        delete resto[campo as keyof Erros]
        // "documento ou telefone": preencher o telefone também tira o aviso do documento
        if (campo === 'telefone' && resto.documento === 'Informe o documento ou o telefone com DDD') delete resto.documento
        return resto
      })
      setErroGeral(null)
    }

  async function usar(cliente: ClienteCadastrado) {
    try {
      await aoSalvar(cliente)
    } catch (e) {
      setErroGeral(e instanceof ErroRpc ? e.message : 'Erro no servidor. Tente de novo')
    }
  }

  async function salvar() {
    if (salvando) return
    if (gravado) {
      setSalvando(true)
      await usar(gravado)
      setSalvando(false)
      return
    }
    const v = validar(f)
    setErros(v)
    setErroGeral(null)
    if (Object.keys(v).length > 0) {
      const primeiro = (['documento', 'telefone', 'nome', 'nascimento', 'email'] as const).find((k) => v[k])
      document.getElementById(`d14-${primeiro}`)?.focus()
      return
    }
    setSalvando(true)
    const telefone = soDigitos(f.telefone) || null
    try {
      const id = await cadastrarCliente({
        p_dados: {
          nome: f.nome.trim(),
          documento: soDigitos(f.documento) || null,
          telefone,
          nascimento: f.nascimento.trim() ? dataParaIso(f.nascimento) : null,
          email: f.email.trim() || null,
          cidade: f.cidade.trim() || null,
          uf: f.uf || null,
          aceita_ofertas: f.aceitaOfertas,
        },
        p_loja_id: sessao?.loja.id,
      })
      const cliente = { id, nome: f.nome.trim(), telefone }
      setGravado(cliente)
      await usar(cliente)
    } catch (e) {
      if (e instanceof ErroRpc && CAMPO_DO_ERRO[e.codigo]) {
        const campo = CAMPO_DO_ERRO[e.codigo]
        setErros({ [campo]: e.message })
        document.getElementById(`d14-${campo}`)?.focus()
      } else {
        setErroGeral(e instanceof ErroRpc ? e.message : 'Erro no servidor. Tente de novo')
      }
    } finally {
      setSalvando(false)
    }
  }

  const teclas: MapaTeclas = { Enter: () => void salvar() }
  const auto = (campo: keyof Formulario) => (campo === foco ? { 'data-autofoco': true } : {})
  const bloqueado = !!gravado

  return (
    <Janela
      aberta
      titulo="Novo cliente"
      aoFechar={aoFechar}
      largura={640}
      rodape={
        <Botao variante="principal" tecla="Enter" onClick={() => void salvar()} disabled={salvando}>
          Salvar e usar na venda
        </Botao>
      }
    >
      <TeclasDaJanela mapa={teclas} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
        className="grid grid-cols-1 gap-x-4 gap-y-4 tablet:grid-cols-2"
      >
        {erroGeral && <Aviso tom="erro" titulo={erroGeral} className="tablet:col-span-2" />}
        {gravado && !erroGeral && <Aviso tom="positivo" titulo="Cliente cadastrado" className="tablet:col-span-2" />}
        <Campo
          id="d14-documento"
          rotulo="CPF ou CNPJ"
          mono
          inputMode="numeric"
          autoComplete="off"
          value={f.documento}
          onChange={mudar('documento', mascaraDocumento)}
          erro={erros.documento}
          readOnly={bloqueado}
          {...auto('documento')}
        />
        <Campo
          id="d14-telefone"
          rotulo="Telefone/WhatsApp"
          mono
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={f.telefone}
          onChange={mudar('telefone', mascaraTelefone)}
          erro={erros.telefone}
          readOnly={bloqueado}
          {...auto('telefone')}
        />
        <Campo
          id="d14-nome"
          rotulo="Nome"
          autoComplete="off"
          value={f.nome}
          onChange={mudar('nome')}
          erro={erros.nome}
          className="tablet:col-span-2"
          readOnly={bloqueado}
          {...auto('nome')}
        />
        <Campo
          id="d14-nascimento"
          rotulo="Data de nascimento"
          mono
          inputMode="numeric"
          placeholder="dd/mm/aaaa"
          autoComplete="off"
          value={f.nascimento}
          onChange={mudar('nascimento', mascaraData)}
          erro={erros.nascimento}
          readOnly={bloqueado}
          {...auto('nascimento')}
        />
        <Campo
          id="d14-email"
          rotulo="E-mail (opcional)"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={f.email}
          onChange={mudar('email')}
          erro={erros.email}
          readOnly={bloqueado}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-x-4 tablet:col-span-2 tablet:grid-cols-2">
          <Campo id="d14-cidade" rotulo="Cidade" autoComplete="off" value={f.cidade} onChange={mudar('cidade')} readOnly={bloqueado} />
          <CampoSelecao id="d14-uf" rotulo="Estado" value={f.uf} onChange={mudar('uf')} disabled={bloqueado}>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </CampoSelecao>
        </div>
        <Marcacao
          rotulo="Aceita ofertas pelo WhatsApp"
          checked={f.aceitaOfertas}
          onChange={mudar('aceitaOfertas')}
          disabled={bloqueado}
          className="tablet:col-span-2"
        />
      </form>
    </Janela>
  )
}

/** As teclas precisam ficar dentro da Janela (camada de teclado dela). */
function TeclasDaJanela({ mapa }: { mapa: MapaTeclas }) {
  useTeclas(mapa, { tambemEmCampo: true })
  return null
}
