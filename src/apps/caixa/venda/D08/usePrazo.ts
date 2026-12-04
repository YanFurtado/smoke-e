// D08 · o estado da venda a prazo dentro do pagamento (F3 › PRAZO): o que o banco diz do cliente, o dia de hoje do servidor,
// parcelas, 1º vencimento, a tabela de parcelas e a liberação do supervisor para cliente com parcela vencida.
// Só se carrega quando a forma PRAZO é escolhida. Quem confere de verdade é finalizar_venda.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { autorizacaoCancelada } from '@/lib/sessao'
import * as banco from './banco'
import {
  lerData,
  mascaraData,
  mostrarData,
  parcelasDoPrazo,
  pequenoDemais,
  recusaDoCliente,
  recusaDoVencimento,
  rotuloDasParcelas,
  ultimoVencimento,
  vencimentoSugerido,
  type ParcelaPrazo,
  type PrazoDoCliente,
} from './calculo'
import type { ConfigPrazo } from './banco'

/** O que vai para finalizar_venda (p_prazo). */
export interface DadosDoPrazo {
  parcelas: number
  /** 'AAAA-MM-DD' */
  primeiroVencimento: string
}

export interface OpcoesPrazo {
  /** A forma PRAZO está escolhida: só então se consulta o banco. */
  ativo: boolean
  lojaId?: string | null
  cliente: { id: string; nome: string } | null
  /** O que está no campo Valor (null se não é dinheiro). */
  valor: number | null
  /** O usuário tem venda.prazo_cliente_vencido: o banco aceita sem a senha de outro. */
  liberaVencido: boolean
  /** Abre a senha do supervisor (D09) e devolve o token de uso único. Rejeita com `autorizacaoCancelada` no Esc. */
  pedirSenha: () => Promise<string>
}

type Carga =
  | { estado: 'carregando' }
  | { estado: 'erro'; mensagem: string }
  | { estado: 'pronta'; hoje: string; config: ConfigPrazo; cliente: PrazoDoCliente | null }

export interface UsoPrazo {
  carga: Carga['estado']
  erroDeCarga: string | null
  recarregar: () => void
  hoje: string | null
  config: ConfigPrazo | null
  /** Quantas parcelas a loja aceita: [1], [1, 2] ou [1, 2, 3]. */
  opcoesDeParcelas: number[]
  cliente: PrazoDoCliente | null
  parcelas: number
  escolherParcelas: (n: number) => void
  /** O que está escrito no campo do 1º vencimento (dd/mm/aaaa). */
  vencimentoTexto: string
  escreverVencimento: (texto: string) => void
  /** Texto de ajuda do campo: "Depois de hoje, até 24/03/2027 (120 dias)". */
  ajudaDoVencimento: string | null
  erroDoVencimento: string | null
  /** Parcelas com data e valor (vazio enquanto o valor ou a data não servem). */
  tabela: ParcelaPrazo[]
  /** Cliente com parcela vencida e sem liberação: a senha do supervisor ainda falta. */
  faltaSenha: boolean
  /** A senha do supervisor foi dada nesta venda (token ainda não usado). */
  liberadoPorSenha: boolean
  /** O usuário libera o vencido sozinho. */
  liberaSozinho: boolean
  /** Recusa do cliente (bloqueio, sem limite, acima do disponível) ou null. */
  recusaDoCliente: string | null
  /** O valor é pequeno demais para as parcelas escolhidas, ou null. */
  valorPequeno: string | null
  /** Qualquer coisa que impede de lançar (sem cliente, consulta, cliente, data, valor) ou null. A senha do supervisor não entra aqui. */
  recusa: string | null
  senhaOcupada: boolean
  erroDaSenha: string | null
  pedirSenhaDoSupervisor: () => Promise<boolean>
  /** Token do supervisor (p_token_prazo), se foi dado. */
  token: string | null
  esquecerToken: () => void
  /** Tudo certo para lançar o PRAZO: devolve os dados de p_prazo, ou null. */
  paraLancar: () => DadosDoPrazo | null
}

export function usePrazo({ ativo, lojaId, cliente, valor, liberaVencido, pedirSenha }: OpcoesPrazo): UsoPrazo {
  const [carga, setCarga] = useState<Carga>({ estado: 'carregando' })
  const [tentativa, setTentativa] = useState(0)
  const [parcelas, setParcelas] = useState(1)
  const [vencimentoTexto, setVencimentoTexto] = useState('')
  const [vencimentoMexido, setVencimentoMexido] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [senhaOcupada, setSenhaOcupada] = useState(false)
  const [erroDaSenha, setErroDaSenha] = useState<string | null>(null)
  const clienteId = cliente?.id ?? null

  // A liberação é deste cliente nesta venda: outro cliente pede de novo.
  useEffect(() => {
    setToken(null)
    setErroDaSenha(null)
  }, [clienteId])

  // Hoje, as regras da loja e a ficha do cliente: lidos de novo toda vez que a forma PRAZO é escolhida.
  useEffect(() => {
    if (!ativo || !lojaId) return
    let vivo = true
    setCarga({ estado: 'carregando' })
    void (async () => {
      try {
        const [hoje, config, ficha] = await Promise.all([
          banco.lerHoje(),
          banco.lerConfigPrazo(lojaId),
          clienteId ? banco.lerPrazoDoCliente(clienteId) : Promise.resolve(null),
        ])
        if (vivo) setCarga({ estado: 'pronta', hoje, config, cliente: ficha })
      } catch (e) {
        if (vivo) setCarga({ estado: 'erro', mensagem: e instanceof Error && e.message ? e.message : 'Não foi possível consultar o cliente' })
      }
    })()
    return () => {
      vivo = false
    }
  }, [ativo, lojaId, clienteId, tentativa])

  const pronta = carga.estado === 'pronta' ? carga : null
  const hoje = pronta?.hoje ?? null
  const config = pronta?.config ?? null
  const ficha = pronta?.cliente ?? null

  // 1º vencimento sugerido (hoje + vencimento padrão) até o operador mexer; parcelas dentro do que a loja aceita
  useEffect(() => {
    if (!hoje || !config) return
    if (!vencimentoMexido) setVencimentoTexto(mostrarData(vencimentoSugerido(hoje, config.vencimentoDias)))
    setParcelas((n) => Math.min(n, config.maxParcelas))
  }, [hoje, config, vencimentoMexido])

  const opcoesDeParcelas = useMemo(() => Array.from({ length: config?.maxParcelas ?? 1 }, (_, i) => i + 1), [config])
  const vencimento = lerData(vencimentoTexto)
  const erroDoVencimento = hoje ? recusaDoVencimento(vencimento, hoje) : null
  const ajudaDoVencimento = hoje ? `Depois de hoje, até ${mostrarData(ultimoVencimento(hoje))} (120 dias)` : null
  const faltaSenha = !!ficha?.vencido && !liberaVencido && !token
  const liberaSozinho = !!ficha?.vencido && liberaVencido
  const liberadoPorSenha = !!ficha?.vencido && !liberaVencido && !!token

  const doCliente = ficha ? recusaDoCliente(ficha, valor) : null
  const valorPequeno = valor != null && valor > 0 && pequenoDemais(valor, parcelas) ? `Valor pequeno demais para dividir em ${rotuloDasParcelas(parcelas)}` : null
  const recusa = !cliente
    ? 'Venda a prazo exige o cliente identificado (F1)'
    : carga.estado === 'erro'
      ? carga.mensagem
      : carga.estado === 'carregando' || !ficha
        ? 'Consultando o cliente'
        : (doCliente ?? erroDoVencimento ?? valorPequeno)

  const tabela = useMemo(
    () => (vencimento && !erroDoVencimento && valor != null && valor > 0 && !pequenoDemais(valor, parcelas) ? parcelasDoPrazo(valor, parcelas, vencimento) : []),
    [vencimento, erroDoVencimento, valor, parcelas],
  )

  const pedirSenhaDoSupervisor = useCallback(async () => {
    setErroDaSenha(null)
    setSenhaOcupada(true)
    try {
      setToken(await pedirSenha())
      return true
    } catch (e) {
      if (!autorizacaoCancelada(e)) setErroDaSenha(e instanceof Error ? e.message : 'Não foi possível pedir a senha')
      return false
    } finally {
      setSenhaOcupada(false)
    }
  }, [pedirSenha])

  const paraLancar = (): DadosDoPrazo | null => {
    if (recusa || faltaSenha || !vencimento) return null
    return { parcelas, primeiroVencimento: vencimento }
  }

  return {
    carga: carga.estado,
    erroDeCarga: carga.estado === 'erro' ? carga.mensagem : null,
    recarregar: () => setTentativa((n) => n + 1),
    hoje,
    config,
    opcoesDeParcelas,
    cliente: ficha,
    parcelas,
    escolherParcelas: setParcelas,
    vencimentoTexto,
    escreverVencimento: (texto) => {
      setVencimentoMexido(true)
      setVencimentoTexto(mascaraData(texto))
    },
    ajudaDoVencimento,
    erroDoVencimento: vencimentoMexido ? erroDoVencimento : null,
    tabela,
    faltaSenha,
    liberadoPorSenha,
    liberaSozinho,
    recusaDoCliente: doCliente,
    valorPequeno,
    recusa,
    senhaOcupada,
    erroDaSenha,
    pedirSenhaDoSupervisor,
    token,
    esquecerToken: () => setToken(null),
    paraLancar,
  }
}
