import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErroDispositivo, ehAppInstalado } from './ambiente'
import {
  _zerarConfig,
  aplicarEquipamentosDaLoja,
  carregarConfig,
  configAtual,
  interpretarEquipamento,
  interpretarGaveta,
  salvarConfig,
} from './config'
import { criarDocumento } from './documento/documento'
import { emHex } from './escpos/gerar-escpos'
import { abrirGavetaSeDinheiro, deveAbrirGaveta, escolherSaida, imprimir, resolverDestino, usarSaida } from './impressora'
import { criarSaidaMemoria } from './saida/memoria'

function instalarTauriFalso() {
  const chamadas: Array<{ comando: string; args?: Record<string, unknown> }> = []
  let arquivo: unknown = null
  window.__TAURI__ = {
    core: {
      invoke: async <T,>(comando: string, args?: Record<string, unknown>): Promise<T> => {
        chamadas.push({ comando, args })
        if (comando === 'ler_config_local') return arquivo as T
        if (comando === 'salvar_config_local') arquivo = args?.config
        if (comando === 'listar_impressoras') return ['ELGIN i9', 'Microsoft Print to PDF'] as T
        return undefined as T
      },
    },
  }
  return chamadas
}

beforeEach(() => {
  _zerarConfig()
  usarSaida(null)
  localStorage.clear()
})
afterEach(() => {
  delete window.__TAURI__
  delete window.__TAURI_INTERNALS__
  usarSaida(null)
})

describe('DV-02 · gaveta só no pagamento em dinheiro', () => {
  it('regra: abre só com pagamento em dinheiro maior que zero', () => {
    expect(deveAbrirGaveta([{ tipo: 'dinheiro', valor: 60 }])).toBe(true)
    expect(deveAbrirGaveta([{ tipo: 'Dinheiro', valor: '10.00' }])).toBe(true)
    expect(deveAbrirGaveta([{ tipo: 'pix', valor: 45 }, { tipo: 'dinheiro', valor: 60 }])).toBe(true)
    expect(deveAbrirGaveta([{ tipo: 'pix', valor: 95 }])).toBe(false)
    expect(deveAbrirGaveta([{ tipo: 'credito', valor: 95 }, { tipo: 'debito', valor: 5 }])).toBe(false)
    expect(deveAbrirGaveta([{ tipo: 'credito_cliente', valor: 95 }])).toBe(false)
    expect(deveAbrirGaveta([{ tipo: 'prazo', valor: 95 }])).toBe(false)
    expect(deveAbrirGaveta([{ tipo: 'dinheiro', valor: 0 }])).toBe(false)
    expect(deveAbrirGaveta([])).toBe(false)
  })

  it('manda o pulso pela saída só quando há dinheiro', async () => {
    const saida = criarSaidaMemoria()
    usarSaida(saida)
    expect(await abrirGavetaSeDinheiro([{ tipo: 'pix', valor: 95 }])).toBe('sem_dinheiro')
    expect(saida.pulsos).toHaveLength(0)
    expect(await abrirGavetaSeDinheiro([{ tipo: 'dinheiro', valor: 60 }])).toBe('aberta')
    expect(saida.pulsos).toHaveLength(1)
  })

  it('loja sem gaveta não manda pulso', async () => {
    const saida = criarSaidaMemoria()
    usarSaida(saida)
    aplicarEquipamentosDaLoja({ gaveta: 'nenhuma' })
    expect(await abrirGavetaSeDinheiro([{ tipo: 'dinheiro', valor: 60 }])).toBe('sem_gaveta')
    expect(saida.pulsos).toHaveLength(0)
  })

  it('no navegador sem impressora pareada a gaveta não abre (sem suporte), sem erro', async () => {
    expect(await abrirGavetaSeDinheiro([{ tipo: 'dinheiro', valor: 60 }])).toBe('sem_suporte')
  })

  it('no app instalado chama o comando abrir_gaveta na impressora do cupom', async () => {
    const chamadas = instalarTauriFalso()
    await carregarConfig()
    await salvarConfig({ impressoras: { cupom: { tipo: 'windows', nome: 'ELGIN i9' } }, gaveta: { ligada: true, pino: 5, pulsoMs: 100 } })
    expect(await abrirGavetaSeDinheiro([{ tipo: 'dinheiro', valor: 20 }])).toBe('aberta')
    expect(chamadas.at(-1)).toEqual({
      comando: 'abrir_gaveta',
      args: { destino: { tipo: 'windows', nome: 'ELGIN i9' }, pino: 5, pulsoMs: 100 },
    })
  })

  it('a biblioteca não exporta abertura de gaveta sem pagamento', async () => {
    const api = await import('./index')
    expect(Object.keys(api).filter((k) => /gaveta/i.test(k)).sort()).toEqual(['abrirGavetaSeDinheiro', 'deveAbrirGaveta', 'interpretarGaveta'])
  })
})

describe('DV-02 · impressão e saída trocável', () => {
  const doc = criarDocumento({ titulo: 'DAV 000001' }).linha('teste').cortar().documento()

  it('sem impressora configurada: impressão do sistema (navegador)', () => {
    expect(resolverDestino('cupom')).toEqual({ tipo: 'sistema' })
    expect(escolherSaida({ tipo: 'sistema' }).saida.tipo).toBe('navegador')
  })

  it('DANFE usa a impressora do cupom quando não tem a sua', () => {
    aplicarEquipamentosDaLoja({ impressora_cupom: 'ELGIN i9' })
    expect(resolverDestino('danfe')).toEqual({ tipo: 'windows', nome: 'ELGIN i9' })
    aplicarEquipamentosDaLoja({ impressora_cupom: 'ELGIN i9', impressora_danfe: 'rede:192.168.0.50' })
    expect(resolverDestino('danfe')).toEqual({ tipo: 'rede', endereco: '192.168.0.50' })
  })

  it('impressora do Windows fora do app cai na impressão do sistema, com aviso', () => {
    const r = escolherSaida({ tipo: 'windows', nome: 'ELGIN i9' })
    expect(r.saida.tipo).toBe('navegador')
    expect(r.aviso).toMatch(/app instalado/)
  })

  it('WebUSB e Web Serial só quando o navegador tem', () => {
    expect(escolherSaida({ tipo: 'webusb', vendorId: 1, productId: 2 }).saida.tipo).toBe('navegador')
    Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [] }, configurable: true })
    Object.defineProperty(navigator, 'serial', { value: { getPorts: async () => [] }, configurable: true })
    try {
      expect(escolherSaida({ tipo: 'webusb', vendorId: 1, productId: 2 }).saida.tipo).toBe('webusb')
      expect(escolherSaida({ tipo: 'webserial' }).saida.tipo).toBe('webserial')
    } finally {
      delete (navigator as unknown as Record<string, unknown>).usb
      delete (navigator as unknown as Record<string, unknown>).serial
    }
  })

  it('no app instalado manda os bytes ESC/POS pelo comando imprimir_escpos', async () => {
    const chamadas = instalarTauriFalso()
    expect(ehAppInstalado()).toBe(true)
    await carregarConfig()
    await salvarConfig({ impressoras: { cupom: { tipo: 'windows', nome: 'ELGIN i9' } } })
    const r = await imprimir(doc)
    expect(r).toEqual({ saida: 'app' })
    const ultima = chamadas.at(-1)!
    expect(ultima.comando).toBe('imprimir_escpos')
    expect(ultima.args?.destino).toEqual({ tipo: 'windows', nome: 'ELGIN i9' })
    expect(ultima.args?.titulo).toBe('DAV 000001')
    expect(emHex(ultima.args?.dados as number[])).toBe('1b 40 1b 74 02 74 65 73 74 65 0a 1d 56 42 03')
  })

  it('a ponte __TAURI_INTERNALS__ também serve', async () => {
    const invoke = vi.fn(async () => undefined)
    window.__TAURI_INTERNALS__ = { invoke } as never
    await salvarConfig({ impressoras: { cupom: { tipo: 'rede', endereco: '10.0.0.9:9100' } } })
    await imprimir(doc)
    expect(invoke).toHaveBeenLastCalledWith('imprimir_escpos', expect.objectContaining({ destino: { tipo: 'rede', endereco: '10.0.0.9:9100' } }))
  })

  it('erro do app vira ErroDispositivo com a mensagem do Windows', async () => {
    await salvarConfig({ impressoras: { cupom: { tipo: 'windows', nome: 'X' } } })
    window.__TAURI__ = { core: { invoke: async () => Promise.reject('Impressora "X" não encontrada no Windows (erro 1801)') } }
    await expect(imprimir(doc)).rejects.toThrow(ErroDispositivo)
    await expect(imprimir(doc)).rejects.toThrow(/não encontrada/)
  })

  it('vias: repete o documento com corte entre elas', async () => {
    const saida = criarSaidaMemoria()
    usarSaida(saida)
    await imprimir(criarDocumento().linha('via').documento(), { vias: 2 })
    const blocos = saida.trabalhos[0].documento.blocos
    expect(blocos.filter((b) => b.tipo === 'corte')).toHaveLength(2)
    expect(blocos.filter((b) => b.tipo === 'texto')).toHaveLength(2)
  })

  it('pelo navegador abre o diálogo de impressão com a página de 80 mm', async () => {
    const original = HTMLIFrameElement.prototype
    const printSpy = vi.fn()
    const descritor = Object.getOwnPropertyDescriptor(original, 'contentWindow')!
    Object.defineProperty(original, 'contentWindow', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        const janela = descritor.get!.call(this) as Window
        if (janela) {
          janela.focus = () => undefined
          janela.print = () => {
            printSpy(this.srcdoc)
            janela.dispatchEvent(new Event('afterprint'))
          }
        }
        return janela
      },
    })
    try {
      const promessa = imprimir(doc)
      expect(document.querySelector('iframe')).not.toBeNull()
      await expect(promessa).resolves.toEqual({ saida: 'navegador' })
      expect(printSpy).toHaveBeenCalledTimes(1)
      expect(printSpy.mock.calls[0][0]).toContain('size: 80mm auto')
    } finally {
      Object.defineProperty(original, 'contentWindow', descritor)
    }
  })
})

describe('DV-02 · equipamentos da loja (HOST) e deste aparelho', () => {
  it('lê o texto de HOST › Equipamentos', () => {
    expect(interpretarEquipamento('ELGIN i9')).toEqual({ tipo: 'windows', nome: 'ELGIN i9' })
    expect(interpretarEquipamento('windows:EPSON TM-T20X')).toEqual({ tipo: 'windows', nome: 'EPSON TM-T20X' })
    expect(interpretarEquipamento('rede:192.168.0.50:9100')).toEqual({ tipo: 'rede', endereco: '192.168.0.50:9100' })
    expect(interpretarEquipamento('serial:COM3@115200')).toEqual({ tipo: 'serial', porta: 'COM3', baud: 115200 })
    expect(interpretarEquipamento('serial:COM4')).toEqual({ tipo: 'serial', porta: 'COM4' })
    expect(interpretarEquipamento('sistema')).toEqual({ tipo: 'sistema' })
    expect(interpretarEquipamento('  ')).toBeUndefined()
    expect(interpretarEquipamento(null)).toBeUndefined()
    expect(interpretarGaveta('pino5')).toEqual({ ligada: true, pino: 5 })
    expect(interpretarGaveta('nenhuma')).toEqual({ ligada: false })
    expect(interpretarGaveta(undefined)).toBeUndefined()
  })

  it('o que foi gravado neste aparelho vale mais que o da loja', async () => {
    aplicarEquipamentosDaLoja({ impressora_cupom: 'ELGIN i9', impressora_danfe: 'ELGIN i9' })
    await salvarConfig({ impressoras: { cupom: { tipo: 'rede', endereco: '10.0.0.9' } }, terminalId: 't-02' })
    const c = configAtual()
    expect(c.impressoras.cupom).toEqual({ tipo: 'rede', endereco: '10.0.0.9' })
    expect(c.impressoras.danfe).toEqual({ tipo: 'windows', nome: 'ELGIN i9' })
    expect(c.terminalId).toBe('t-02')
    // navegador: fica no localStorage e volta ao recarregar
    _zerarConfig()
    expect((await carregarConfig()).terminalId).toBe('t-02')
  })

  it('no app instalado a configuração vai para o arquivo do app', async () => {
    const chamadas = instalarTauriFalso()
    await salvarConfig({ terminalId: 't-01' })
    expect(chamadas.at(-1)).toEqual({ comando: 'salvar_config_local', args: { config: { terminalId: 't-01' } } })
    _zerarConfig()
    expect((await carregarConfig()).terminalId).toBe('t-01')
    expect(localStorage.getItem('smoke.dispositivos')).toBeNull()
  })
})
