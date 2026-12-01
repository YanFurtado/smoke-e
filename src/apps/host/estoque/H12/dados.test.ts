import { beforeEach, describe, expect, test, vi } from 'vitest'
import * as rpc from '@/lib/rpc'
import { cadastrarProduto, darEntrada, lerArquivoXml, TAMANHO_MAXIMO } from './dados'

vi.mock('@/lib/rpc', async (orig) => ({ ...(await orig<typeof import('@/lib/rpc')>()), importarXmlCompra: vi.fn(), salvarProduto: vi.fn() }))
const r = vi.mocked(rpc)

/** Arquivo com os bytes dados (sem depender do jsdom). */
const arquivo = (bytes: number[] | Uint8Array, size?: number) =>
  ({ size: size ?? bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }) as unknown as File
const latin1 = (texto: string) => Array.from(texto, (c) => c.charCodeAt(0))
const utf8 = (texto: string) => Array.from(new TextEncoder().encode(texto))

beforeEach(() => vi.clearAllMocks())

describe('H12 · dados', () => {
  test('ES-06 · lê o XML em UTF-8 (com ou sem BOM)', async () => {
    const xml = '<?xml version="1.0" encoding="UTF-8"?><emit><xNome>Distribuidora Sertão</xNome></emit>'
    expect(await lerArquivoXml(arquivo(utf8(xml)))).toBe(xml)
    expect(await lerArquivoXml(arquivo([0xef, 0xbb, 0xbf, ...utf8(xml)]))).toBe(xml)
  })

  test('ES-06 · XML que declara ISO-8859-1 sai com os acentos certos', async () => {
    const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><emit><xNome>Distribuidora Sertão Tabacaria</xNome></emit>'
    expect(await lerArquivoXml(arquivo(latin1(xml)))).toBe(xml.replace('ISO-8859-1', 'UTF-8'))
  })

  test('ES-06 · depois de decodificar, a declaração do arquivo vira UTF-8 (o banco não pode reler como ISO)', async () => {
    const iso = '<?xml version="1.0" encoding="ISO-8859-1"?><emit><xNome>Sertão</xNome></emit>'
    expect(await lerArquivoXml(arquivo(latin1(iso)))).toBe('<?xml version="1.0" encoding="UTF-8"?><emit><xNome>Sertão</xNome></emit>')
    const aspas = "<?xml version='1.0' encoding='windows-1252' standalone='yes'?><a/>"
    expect(await lerArquivoXml(arquivo(latin1(aspas)))).toBe("<?xml version='1.0' encoding='UTF-8' standalone='yes'?><a/>")
    expect(await lerArquivoXml(arquivo(utf8('<a>encoding="ISO-8859-1"</a>')))).toBe('<a>encoding="ISO-8859-1"</a>') // só a declaração do início
  })

  test('ES-06 · arquivo grande demais para uma nota é recusado', async () => {
    await expect(lerArquivoXml(arquivo([60], TAMANHO_MAXIMO + 1))).rejects.toThrow('máximo 5 MB')
  })

  test('ES-06 · dar entrada manda a nota, os itens, o destino e o vencimento pela RPC em transação', async () => {
    r.importarXmlCompra.mockResolvedValue('nota-1')
    const id = await darEntrada({ lojaId: 'loja-pnz', xml: '<x/>', itens: [{ n_item: 1, produto_id: 'p1' }, { n_item: 2, produto_id: null }], destino: 'fundo', vencimento: '2026-12-18' })
    expect(id).toBe('nota-1')
    expect(r.importarXmlCompra).toHaveBeenCalledWith({
      p_loja_id: 'loja-pnz',
      p_xml: '<x/>',
      p_itens: [{ n_item: 1, produto_id: 'p1' }, { n_item: 2, produto_id: null }],
      p_destino: 'fundo',
      p_vencimento: '2026-12-18',
    })
  })

  test('ES-06 · produto novo: cadastro com os dados da nota e o preço digitado', async () => {
    r.salvarProduto.mockResolvedValue('prod-novo')
    const id = await cadastrarProduto('loja-pnz', { descricao: ' Seda Slim ', codigo_barras: ' ', unidade: 'UN', custo: 2.9, preco_venda: 6.9 }, 'tok')
    expect(id).toBe('prod-novo')
    expect(r.salvarProduto).toHaveBeenCalledWith({
      p_id: null,
      p_loja_id: 'loja-pnz',
      p_token: 'tok',
      // fora do site até completar os dados fiscais
      p_dados: { descricao: 'Seda Slim', codigo_barras: null, unidade: 'UN', custo: 2.9, preco_venda: 6.9, visivel_site: false },
    })
    await cadastrarProduto('loja-pnz', { descricao: 'Fumo', codigo_barras: '', unidade: 'UN', custo: 5, preco_venda: 9, ncm: '24039900', cest: '0200100', origem: 0 }, null)
    expect(r.salvarProduto).toHaveBeenLastCalledWith(
      expect.objectContaining({ p_dados: expect.objectContaining({ visivel_site: false, ncm: '24039900', cest: '0200100', origem: 0 }) }),
    )
  })
})
