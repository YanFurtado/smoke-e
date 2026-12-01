// Novo chamado (H20 e F11 do DAV): para quem, categoria, assunto e descrição. O destino respeita quem abre:
// vendedor → supervisor; supervisor → vendedor ou gerente. O banco confere assunto, categoria e destino.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Janela } from '@/ui'
import { fonteH20 } from './fonte'
import { CATEGORIAS, destinosPermitidos, ondeFicaNovo, validarNovo, type Destino, type ErrosNovo, type FormNovo, type PerfilH20, type PessoaH20 } from './regras'

export interface JanelaNovoChamadoProps {
  /** Chamado criado: o id novo. A tela recarrega a lista. */
  aoCriar: (id: string) => void
  aoFechar: () => void
  /** Categoria sugerida (o F11 do DAV pode mandar "Caixa"). */
  categoriaInicial?: string
}

export function JanelaNovoChamado({ aoCriar, aoFechar, categoriaInicial }: JanelaNovoChamadoProps) {
  const { sessao } = useSessao()
  const idForm = useId()
  const refDestino = useRef<HTMLSelectElement>(null)
  const [gente, setGente] = useState<{ pessoas: PessoaH20[]; perfis: PerfilH20[] } | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [f, setF] = useState<FormNovo>({ destino: '', categoria: categoriaInicial ?? '', titulo: '', descricao: '' })
  const [erros, setErros] = useState<ErrosNovo>({})
  const [gravando, setGravando] = useState(false)

  useEffect(() => {
    let vivo = true
    fonteH20()
      .pessoasEPerfis()
      .then((g) => vivo && setGente(g))
      .catch((e) => vivo && setErroCarga(e instanceof Error ? e.message : 'Erro no servidor'))
    return () => {
      vivo = false
    }
  }, [])

  const destinos = useMemo<Destino[]>(
    () => (gente && sessao ? destinosPermitidos(sessao.usuario.id, sessao.usuario.perfil.codigo, gente.pessoas, gente.perfis) : []),
    [gente, sessao],
  )

  function mudar<K extends keyof FormNovo>(campo: K, valor: FormNovo[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
    setErros((e) => ({ ...e, [campo]: undefined, geral: undefined }))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (gravando) return
    const v = validarNovo(f)
    setErros(v)
    if (Object.keys(v).length) return
    const d = destinos.find((x) => x.chave === f.destino)
    if (!d) return setErros({ destino: 'Escolha para quem é o chamado' })
    setGravando(true)
    try {
      const id = await fonteH20().abrir(sessao?.loja.id ?? null, {
        categoria: f.categoria,
        titulo: f.titulo.trim(),
        descricao: f.descricao.trim() || null,
        paraUsuario: d.tipo === 'usuario' ? d.id : null,
        paraPerfil: d.tipo === 'perfil' ? d.id : null,
      })
      aoCriar(id)
    } catch (x) {
      const campo = ondeFicaNovo(x instanceof ErroRpc ? x.codigo : 'erro')
      setErros({ [campo]: x instanceof Error ? x.message : 'Erro no servidor' })
    } finally {
      setGravando(false)
    }
  }

  const categorias = f.categoria && !CATEGORIAS.includes(f.categoria) ? [...CATEGORIAS, f.categoria] : CATEGORIAS

  return (
    <Janela
      aberta
      titulo="Novo chamado"
      aoFechar={aoFechar}
      largura={560}
      focoInicial={refDestino}
      rodape={
        <>
          <Botao onClick={aoFechar} tecla="Esc">
            Cancelar
          </Botao>
          <Botao type="submit" form={idForm} variante="principal" disabled={gravando || !gente}>
            {gravando ? 'Abrindo' : 'Abrir chamado'}
          </Botao>
        </>
      }
    >
      <form id={idForm} noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
        {erroCarga && <Aviso tom="erro" titulo="Não foi possível carregar quem recebe chamados">{erroCarga}</Aviso>}
        {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
        <CampoSelecao ref={refDestino} rotulo="Para" value={f.destino} onChange={(x) => mudar('destino', x.target.value)} erro={erros.destino}>
          <option value="">Escolha para quem</option>
          {destinos.map((d) => (
            <option key={d.chave} value={d.chave}>
              {d.rotulo}
            </option>
          ))}
        </CampoSelecao>
        <CampoSelecao rotulo="Categoria" value={f.categoria} onChange={(x) => mudar('categoria', x.target.value)} erro={erros.categoria}>
          <option value="">Escolha a categoria</option>
          {categorias.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </CampoSelecao>
        <Campo rotulo="Assunto" value={f.titulo} onChange={(x) => mudar('titulo', x.target.value)} erro={erros.titulo} maxLength={120} autoComplete="off" />
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${idForm}-descricao`} className="text-celula leading-4 text-secundario">
            Descrição
          </label>
          <textarea
            id={`${idForm}-descricao`}
            value={f.descricao}
            onChange={(x) => mudar('descricao', x.target.value)}
            rows={4}
            maxLength={1000}
            className="w-full resize-none rounded-controle border border-linha-forte bg-cartao px-3 py-2 text-corpo text-tinta outline-none placeholder:text-apagado focus:border-app focus:ring-1 focus:ring-app"
          />
        </div>
      </form>
    </Janela>
  )
}
