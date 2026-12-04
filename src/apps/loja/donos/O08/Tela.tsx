/*
  O08 · Ajustes (prévias: smokehouse-ecommerce/design/figcraft/previas/O08_*). As regras de uma loja por vez: comissão e
  margem (o cartão da prévia), desconto no Pix, 3 por 2, horário e prazo de entrega, e os bairros atendidos com a taxa.
  Tudo lido do banco (loja_config e bairros_entrega) e gravado por salvar_ajustes_loja e salvar_bairro_entrega, que pedem
  loja.painel e a loja visível. Ficaram de fora: "Estoque mínimo" (valor fixo do protótipo, o banco não guarda), "Dados do
  protótipo / Restaurar dados de exemplo" (não existe no sistema de verdade) e os dados públicos da loja (nota do Google,
  mapa, descrição: salvar_dados_publicos_loja pede autorização de supervisor e é do HOST › Configurações).
*/
import { useSessao } from '@/lib/sessao'
import { CascaDonos } from '../_comum/Casca'
import { FiltrosDonos, lojaEscolhida, useFiltros } from '../_comum/filtros'
import { CabecalhoDaTela, EstadoDaCarga } from '../_comum/pecas'
import { useDados } from '../_comum/useDados'
import { lerBairros, lerConfig } from './ajustes'
import { CartaoBairros } from './CartaoBairros'
import { CartaoComissao } from './CartaoComissao'
import { CartaoVitrine } from './CartaoVitrine'

export default function Ajustes() {
  return (
    <CascaDonos aba="ajustes">
      <Conteudo />
    </CascaDonos>
  )
}

function Conteudo() {
  const { loja } = useFiltros()
  const { sessao } = useSessao()
  const lojas = sessao?.lojas ?? []
  const sigla = lojaEscolhida(loja, lojas.map((l) => l.sigla))
  const daSessao = lojas.find((l) => l.sigla === sigla)

  const { dados, erro, carregando, recarregar } = useDados(async () => {
    if (!daSessao) return null
    const [config, bairros] = await Promise.all([lerConfig(daSessao.id), lerBairros(daSessao.id)])
    return { lojaId: daSessao.id, config, bairros }
  }, [daSessao?.id])

  // só vale o que foi lido para esta loja: com a leitura da outra ainda na tela, gravar mexeria na loja errada
  const lido = dados && daSessao && dados.lojaId === daSessao.id ? dados : null

  return (
    <>
      <CabecalhoDaTela titulo="Ajustes" apoio="Regras que valem para o painel, para a área do colaborador e para a vitrine" />
      <FiltrosDonos periodo={false} umaLoja className="mb-5" />
      {!daSessao ? (
        <p role="alert" className="rounded-[14px] border border-loja-linha bg-loja-cartao p-6 text-center text-[14px] text-loja-secundario">
          Nenhuma loja disponível para este usuário.
        </p>
      ) : (
        <EstadoDaCarga erro={erro} carregando={carregando && !lido} tentar={recarregar} />
      )}
      {lido && daSessao && (
        <div className={carregando ? 'opacity-70 transition-opacity' : undefined}>
          <div key={daSessao.id} className="grid gap-4 tablet:grid-cols-2 tablet:items-start">
            <div className="grid gap-4">
              <CartaoComissao sigla={daSessao.sigla} lojaId={daSessao.id} config={lido.config} aoGravar={recarregar} />
              <CartaoVitrine sigla={daSessao.sigla} lojaId={daSessao.id} config={lido.config} aoGravar={recarregar} />
            </div>
            <CartaoBairros sigla={daSessao.sigla} lojaId={daSessao.id} bairros={lido.bairros} aoMudar={recarregar} />
          </div>
        </div>
      )}
    </>
  )
}
