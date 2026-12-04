// N05 · Fila de contingência pelo endereço /caixa/nfce/contingencia: as NFC-e emitidas em contingência que ainda não chegaram à SEFAZ, com o
// prazo restante na hora do servidor, "Transmitir agora" (Enter) e, escrito na tela, o motivo de a emissão em contingência estar desligada.
// Esc volta de onde veio (ou às Notas emitidas).
import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useHoraServidor, useTeclasDaTela } from '@/apps/caixa/_moldura'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Icone } from '@/ui'
import { FilaTransmissao } from './FilaTransmissao'
import { emissaoOffline } from './flags'
import { PRAZO_HORAS, contarUrgentes, inicioDaContingencia, prazoDaContingencia } from './regras'
import { useFila } from './useFila'

const NOTAS = '/caixa/nfce/notas'

export default function TelaContingencia() {
  const navigate = useNavigate()
  const local = useLocation()
  const { situacao, temPermissao } = useSessao()
  const hora = useHoraServidor()
  const fila = useFila()
  const offline = useMemo(() => emissaoOffline(), [])
  const voltar = () => (local.key !== 'default' ? navigate(-1) : navigate(NOTAS))
  const podeTransmitir = !fila.transmitindo && !!fila.notas?.length

  useTeclasDaTela([
    { tecla: 'Enter', rotulo: 'Transmitir agora', acao: () => void fila.transmitirAgora(), desativada: !podeTransmitir },
    { tecla: 'Esc', rotulo: 'Voltar', acao: () => !fila.transmitindo && voltar() },
  ])

  if (situacao === 'carregando') return null
  if (situacao === 'pronta' && !temPermissao('venda.ver_emitidas') && !temPermissao('nfce.vender')) {
    return (
      <div role="alert" className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Sem permissão para ver a fila</h1>
        <p className="mt-3 max-w-[420px] text-corpo text-secundario">Peça ao gerente a permissão &ldquo;Ver emitidas&rdquo; para acompanhar as notas em contingência.</p>
      </div>
    )
  }
  const urgentes = fila.notas ? contarUrgentes(fila.notas.map((n) => prazoDaContingencia(inicioDaContingencia(n), hora))) : 0

  return (
    <div data-testid="n05-tela" className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-4 pt-4 pb-24 [&>*]:shrink-0 tablet:mx-auto tablet:w-full tablet:max-w-[860px] tablet:px-5 tablet:py-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-pagina-celular font-medium tablet:text-pagina">Fila de contingência</h1>
          <p className="text-celula text-secundario">
            Notas emitidas em contingência (tpEmis 9) que a SEFAZ ainda não autorizou. Prazo de até {PRAZO_HORAS} h por nota, contado da entrada em contingência · a confirmar.
          </p>
        </div>
        <Botao tamanho="compacto" variante="fantasma" onClick={voltar} disabled={fila.transmitindo} className="tablet:hidden">
          Voltar
        </Botao>
      </div>

      {urgentes > 0 && (
        <Aviso tom="erro" titulo={`${urgentes} ${urgentes === 1 ? 'nota perto do fim do prazo ou vencida' : 'notas perto do fim do prazo ou vencidas'}`}>
          Transmita agora. Nota vencida pode ser recusada pela SEFAZ: o que fazer com ela é do contador (a confirmar).
        </Aviso>
      )}

      <section aria-label="Fila de transmissão" className="flex flex-col gap-3">
        {fila.erro ? (
          <Aviso tom="erro" titulo="Não foi possível ler a fila" acao={<Botao tamanho="compacto" onClick={() => void fila.recarregar()}>Tentar de novo</Botao>}>
            {fila.erro}
          </Aviso>
        ) : fila.notas === null ? (
          <p role="status" className="py-10 text-center text-celula text-apagado">
            Lendo a fila
          </p>
        ) : (
          <FilaTransmissao notas={fila.notas} situacoes={fila.situacoes} agora={hora} />
        )}
        {fila.resumo && (
          <Aviso tom={fila.resumo.tom} titulo={fila.resumo.titulo}>
            {fila.resumo.texto}
          </Aviso>
        )}
      </section>

      <Aviso tom={offline.ligada ? 'info' : 'aviso'} titulo={offline.ligada ? 'Emissão em contingência ligada' : 'Emissão em contingência desligada'}>
        <span data-testid="n05-flag">{offline.motivo}</span>
      </Aviso>

      <p className="flex items-start gap-2 text-meta text-secundario">
        <Icone nome="relogio" className="mt-0.5 shrink-0" />
        <span>A transmissão automática ainda não está ligada: transmita por aqui. Nota perto do fim do prazo aparece em destaque também em Notas emitidas.</span>
      </p>

      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:static tablet:mt-1 tablet:justify-end tablet:border-0 tablet:bg-transparent tablet:p-0">
        <Botao variante="fantasma" tecla="Esc" onClick={voltar} disabled={fila.transmitindo} className="max-tablet:hidden">
          Voltar
        </Botao>
        <Botao variante="principal" tecla="Enter" onClick={() => void fila.transmitirAgora()} disabled={!podeTransmitir} className="max-tablet:min-h-12 max-tablet:flex-1" data-testid="n05-transmitir">
          {fila.transmitindo ? 'Transmitindo' : 'Transmitir agora'}
        </Botao>
      </div>
    </div>
  )
}
