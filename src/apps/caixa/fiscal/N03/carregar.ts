// N03 · do id da NFC-e ao DANFE pronto: lê a nota no banco (situação que vale), lê o XML, monta o Documento. A tela e a impressão automática
// da N02 usam o mesmo caminho, então o papel que sai é sempre o que a tela mostra.
import { configAtual, imprimir, resolverDestino, type Documento, type ResultadoImpressao } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { documentoDanfe, viasDoDanfe, type ViaDoDanfe } from './danfe'
import { lerNota, lerXml, type NotaEmitida } from './dados'
import { lerNfce, type NfceDoXml } from './xml'

export interface DanfePronto {
  nota: NotaEmitida
  xml: NfceDoXml
  /** O texto do XML (para "Enviar XML"). */
  xmlTexto: string
  documento: Documento
  vias: ViaDoDanfe[]
}

/** Situações com DANFE: autorizada, em contingência (sai com a marca) e cancelada (reimpressão da nota que existiu). */
const COM_DANFE = new Set(['autorizada', 'contingencia', 'cancelada'])

export async function carregarDanfe(nfceId: string): Promise<DanfePronto> {
  const nota = await lerNota(nfceId)
  if (!COM_DANFE.has(nota.situacao)) {
    throw new ErroRpc('nfce_sem_danfe', 'Esta NFC-e ainda não foi autorizada: não há DANFE para imprimir')
  }
  const xmlTexto = await lerXml(nfceId)
  const xml = lerNfce(xmlTexto)
  if (nota.chave && xml.chave !== nota.chave) {
    throw new ErroRpc('xml_diferente', 'O XML guardado não é o desta nota. Chame o suporte fiscal antes de imprimir')
  }
  // autorizada no banco e XML guardado sem o protNFe (o arquivo novo não pôde ser gravado): o protocolo do banco é o da mesma chave
  if (!xml.protocolo && nota.situacao !== 'contingencia' && nota.protocolo) {
    xml.protocolo = nota.protocolo
    xml.dhRecbto = xml.dhRecbto ?? nota.dhRecbto
  }
  return { nota, xml, xmlTexto, documento: documentoDanfe(xml, { colunas: configAtual().colunas, cancelada: nota.situacao === 'cancelada' }), vias: viasDoDanfe(xml) }
}

/** Imprime o Documento do DANFE na impressora do papel "danfe" (a do cupom, se a loja não tem uma só para o DANFE). */
export async function imprimirDocumentoDanfe(documento: Documento): Promise<ResultadoImpressao> {
  return await imprimir(documento, { papel: 'danfe' })
}

/**
 * O encaixe da N02: imprime o DANFE da nota sozinho depois de autorizar. Falha de leitura ou de impressora volta como erro com a mensagem
 * para a tela mostrar e oferecer "Imprimir de novo".
 */
export async function imprimirDanfeNfce(nfceId: string): Promise<{ aviso?: string }> {
  const { documento } = await carregarDanfe(nfceId)
  const r = await imprimirDocumentoDanfe(documento)
  return r.aviso ? { aviso: r.aviso } : {}
}

/** Nome da impressora do DANFE como o operador entende ("Impressão do navegador", "Térmica do caixa", "Rede 192.168.0.50"…). */
export function nomeDaImpressora(): string {
  const d = resolverDestino('danfe')
  switch (d.tipo) {
    case 'windows':
      return d.nome
    case 'rede':
      return `Rede ${d.endereco}`
    case 'serial':
      return `Serial ${d.porta}`
    case 'webusb':
      return 'Térmica USB'
    case 'webserial':
      return 'Térmica serial'
    default:
      return 'Impressão do navegador'
  }
}
