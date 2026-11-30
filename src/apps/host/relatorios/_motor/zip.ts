// ZIP sem compressão (método "store"), o bastante para o .xlsx. Sem dependência.

let tabelaCrc: Uint32Array | null = null

export function crc32(dados: Uint8Array): number {
  if (!tabelaCrc) {
    tabelaCrc = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      tabelaCrc[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < dados.length; i++) crc = tabelaCrc[(crc ^ dados[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export interface ArquivoZip {
  nome: string
  dados: Uint8Array
}

/** Data e hora no formato do DOS (a do servidor, quando houver). */
export interface DataDos {
  ano: number
  mes: number
  dia: number
  hora: number
  minuto: number
  segundo: number
}

export function criarZip(arquivos: ArquivoZip[], data?: DataDos): Uint8Array {
  const d = data ?? { ano: 1980, mes: 1, dia: 1, hora: 0, minuto: 0, segundo: 0 }
  const horaDos = (d.hora << 11) | (d.minuto << 5) | Math.floor(d.segundo / 2)
  const dataDos = ((Math.max(1980, d.ano) - 1980) << 9) | (d.mes << 5) | d.dia
  const enc = new TextEncoder()
  const partes: Uint8Array[] = []
  const central: Uint8Array[] = []
  let deslocamento = 0

  for (const a of arquivos) {
    const nome = enc.encode(a.nome)
    const crc = crc32(a.dados)
    const local = new Uint8Array(30 + nome.length)
    const v = new DataView(local.buffer)
    v.setUint32(0, 0x04034b50, true)
    v.setUint16(4, 20, true) // versão
    v.setUint16(6, 0x0800, true) // nomes em UTF-8
    v.setUint16(8, 0, true) // store
    v.setUint16(10, horaDos, true)
    v.setUint16(12, dataDos, true)
    v.setUint32(14, crc, true)
    v.setUint32(18, a.dados.length, true)
    v.setUint32(22, a.dados.length, true)
    v.setUint16(26, nome.length, true)
    v.setUint16(28, 0, true)
    local.set(nome, 30)
    partes.push(local, a.dados)

    const c = new Uint8Array(46 + nome.length)
    const w = new DataView(c.buffer)
    w.setUint32(0, 0x02014b50, true)
    w.setUint16(4, 20, true)
    w.setUint16(6, 20, true)
    w.setUint16(8, 0x0800, true)
    w.setUint16(10, 0, true)
    w.setUint16(12, horaDos, true)
    w.setUint16(14, dataDos, true)
    w.setUint32(16, crc, true)
    w.setUint32(20, a.dados.length, true)
    w.setUint32(24, a.dados.length, true)
    w.setUint16(28, nome.length, true)
    w.setUint32(42, deslocamento, true)
    c.set(nome, 46)
    central.push(c)
    deslocamento += local.length + a.dados.length
  }

  const tamCentral = central.reduce((s, c) => s + c.length, 0)
  const fim = new Uint8Array(22)
  const f = new DataView(fim.buffer)
  f.setUint32(0, 0x06054b50, true)
  f.setUint16(8, arquivos.length, true)
  f.setUint16(10, arquivos.length, true)
  f.setUint32(12, tamCentral, true)
  f.setUint32(16, deslocamento, true)

  const total = deslocamento + tamCentral + fim.length
  const saida = new Uint8Array(total)
  let pos = 0
  for (const p of [...partes, ...central, fim]) {
    saida.set(p, pos)
    pos += p.length
  }
  return saida
}

/** Lê um ZIP "store" (para os testes conferirem o .xlsx). */
export function lerZip(zip: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const dec = new TextDecoder()
  const saida = new Map<string, Uint8Array>()
  let pos = 0
  while (pos + 4 <= zip.length && v.getUint32(pos, true) === 0x04034b50) {
    const crc = v.getUint32(pos + 14, true)
    const tam = v.getUint32(pos + 18, true)
    const tamNome = v.getUint16(pos + 26, true)
    const tamExtra = v.getUint16(pos + 28, true)
    const nome = dec.decode(zip.subarray(pos + 30, pos + 30 + tamNome))
    const ini = pos + 30 + tamNome + tamExtra
    const dados = zip.subarray(ini, ini + tam)
    if (crc32(dados) !== crc) throw new Error(`CRC errado em ${nome}`)
    saida.set(nome, dados)
    pos = ini + tam
  }
  return saida
}
