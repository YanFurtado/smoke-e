// promover: senha do supervisor dentro da própria janela (usada pelo D16 Alterar forma de pagamento e pelo D17
// Cancelar venda finalizada). Quem já tem a permissão da ação não digita nada (o banco confere); quem não tem
// escolhe quem autoriza e digita a senha: autorizadores() lista, autorizar() confere e devolve o token de uso
// único (2 minutos) que a RPC da ação recebe em p_token. Tudo fica em `autorizacoes` no banco.
// Ação que só o banco sabe qual é (troca e devolução: dentro do prazo, fora do prazo ou com senha ligada): chame
// useSupervisor() sem ação e, quando a RPC recusar com senha_supervisor, exigir(e.detalhe) com a chave que ela mandou.
import { useCallback, useEffect, useState, type Ref } from 'react'
import { Aviso, Campo, CampoSelecao } from '@/ui'
import { autorizadores, autorizar, ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'

export interface Supervisor {
  id: string
  nome: string
  perfil: string
}

export type ResultadoSenha = { ok: true; token: string | null } | { ok: false }

export interface EstadoSupervisor {
  /** A janela precisa pedir a senha (quem está logado não tem a permissão, ou o banco recusou sem ela). */
  pede: boolean
  /** Chave da permissão que a senha autoriza (a da ação, ou a que o banco mandou em exigir). */
  acao: string | undefined
  /** O banco recusou por falta de permissão: passa a pedir a senha (da ação que ele mandou, se vier). */
  exigir: (acaoDoBanco?: string) => void
  lista: Supervisor[]
  carregando: boolean
  autorizadorId: string
  escolher: (id: string) => void
  senha: string
  digitar: (senha: string) => void
  erro: string | undefined
  /** Confere a senha e devolve o token (null quando não precisa). Em caso de erro, mostra no campo e devolve { ok: false }. */
  conferir: (motivo: string) => Promise<ResultadoSenha>
}

const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')

export function useSupervisor(acaoInicial?: string): EstadoSupervisor {
  const { temPermissao } = useSessao()
  const [acao, setAcao] = useState(acaoInicial)
  const [pede, setPede] = useState(() => !!acaoInicial && !temPermissao(acaoInicial))
  const [lista, setLista] = useState<Supervisor[]>([])
  const [carregando, setCarregando] = useState(pede)
  const [autorizadorId, escolher] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | undefined>()

  useEffect(() => {
    if (!pede || !acao) return
    let vivo = true
    setCarregando(true)
    autorizadores({ p_acao: acao })
      .then((l) => {
        if (!vivo) return
        setLista(l ?? [])
        escolher((atual) => (l?.some((x) => x.id === atual) ? atual : l?.[0]?.id || ''))
      })
      .catch(() => vivo && setLista([]))
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
  }, [pede, acao])

  const conferir = useCallback(
    async (motivo: string): Promise<ResultadoSenha> => {
      if (!pede || !acao) return { ok: true, token: null }
      if (!autorizadorId) {
        setErro('Escolha quem autoriza')
        return { ok: false }
      }
      if (!senha) {
        setErro('Informe a senha')
        return { ok: false }
      }
      try {
        const token = await autorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
        return { ok: true, token }
      } catch (e) {
        setSenha('')
        setErro(mensagem(e))
        return { ok: false }
      }
    },
    [pede, acao, autorizadorId, senha],
  )

  return {
    pede,
    acao,
    exigir: (acaoDoBanco) => {
      if (acaoDoBanco && acaoDoBanco !== acao) {
        setAcao(acaoDoBanco)
        setLista([])
        setSenha('')
        setErro(undefined)
      }
      setPede(true)
    },
    lista,
    carregando,
    autorizadorId,
    escolher,
    senha,
    digitar: (s) => {
      setSenha(s)
      setErro(undefined)
    },
    erro,
    conferir,
  }
}

/** Quem autoriza + senha. */
export function CamposSupervisor({ s, campoSenha }: { s: EstadoSupervisor; campoSenha?: Ref<HTMLInputElement> }) {
  if (!s.carregando && s.lista.length === 0) {
    return <Aviso tom="erro" titulo="Nenhum supervisor disponível para autorizar">Peça ao administrador para liberar a função.</Aviso>
  }
  return (
    <div className="flex flex-col gap-3">
      <CampoSelecao rotulo="Quem autoriza" value={s.autorizadorId} onChange={(e) => s.escolher(e.target.value)}>
        {s.lista.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nome} · {a.perfil}
          </option>
        ))}
      </CampoSelecao>
      <Campo ref={campoSenha} rotulo="Senha" type="password" autoComplete="off" value={s.senha} erro={s.erro} onChange={(e) => s.digitar(e.target.value)} />
    </div>
  )
}
