import { describe, expect, test } from 'vitest'
import { CONFIG_COMPLETA, CONFIG_SEM_SEGREDOS } from './exemplo'
import { diasRestantes, faltas, lerConfig, numeroNota, situacaoCertificado, tituloAguardando, validarCsc, validarInutilizacao } from './regras'

describe('H25 · regras', () => {
  test('FS-01 · lê config_fiscal e nunca traz o CSC, só se existe', () => {
    const c = lerConfig('loja-pnz', { ...CONFIG_COMPLETA, csc: 'NAO-DEVERIA-VIR' })
    expect(c).toMatchObject({ ambiente: 2, cscId: '000001', temCsc: true, temCertificado: true, certificadoValidade: '2027-03-12' })
    expect(JSON.stringify(c)).not.toContain('NAO-DEVERIA-VIR')
    expect(c.producaoLiberadaEm).toBeNull()
  })

  test('FS-01 · 0820: produção liberada (quando e por quem) e NFC-e aguardando autorização', () => {
    const c = lerConfig('loja-pnz', { ...CONFIG_COMPLETA, producao_liberada_em: '2026-12-02T10:00:00-03:00', producao_liberada_por_nome: 'Lucas', aguardando_autorizacao: 2 })
    expect(c).toMatchObject({ producaoLiberadaEm: '2026-12-02T10:00:00-03:00', producaoLiberadaPor: 'Lucas', aguardandoAutorizacao: 2 })
  })

  test('FS-01 · dias restantes e situação do certificado pela data do servidor', () => {
    expect(diasRestantes('2027-03-12', '2026-11-30')).toBe(102)
    expect(situacaoCertificado({ temCertificado: true, certificadoValidade: '2027-03-12' }, '2026-11-30')).toBe('valido')
    expect(situacaoCertificado({ temCertificado: true, certificadoValidade: '2026-12-20' }, '2026-11-30')).toBe('vencendo')
    expect(situacaoCertificado({ temCertificado: true, certificadoValidade: '2026-11-29' }, '2026-11-30')).toBe('vencido')
    expect(situacaoCertificado({ temCertificado: false, certificadoValidade: null }, '2026-11-30')).toBe('ausente')
  })

  test('FS-01 · "Aguardando certificado e CSC" enquanto faltar algum', () => {
    const f = faltas(lerConfig('x', CONFIG_SEM_SEGREDOS))
    expect(f).toEqual(['certificado A1', 'CSC'])
    expect(tituloAguardando(f)).toBe('Aguardando certificado e CSC')
    expect(tituloAguardando(['CSC'])).toBe('Aguardando CSC')
    expect(faltas(lerConfig('x', CONFIG_COMPLETA))).toEqual([])
  })

  test('FS-01 · CSC: id até 6 dígitos e código de 16 a 36', () => {
    expect(validarCsc('1', 'ABCDEF0123456789')).toEqual({ id: undefined, codigo: undefined })
    expect(validarCsc('1234567', 'curto')).toEqual({ id: 'Id com até 6 dígitos', codigo: 'Código com 16 a 36 letras e números' })
  })

  test('FS-02 · inutilização só na série de um terminal e até o último número usado', () => {
    const series = lerConfig('x', CONFIG_COMPLETA).series
    expect(validarInutilizacao({ serie: '1', de: '1.190', ate: '1.190', justificativa: 'Número pulado por rejeição da SEFAZ' }, series)).toEqual({})
    expect(validarInutilizacao({ serie: '3', de: '5', ate: '4', justificativa: 'curta' }, series)).toEqual({
      serie: 'Série de um terminal da loja', ate: 'Maior ou igual ao inicial', justificativa: 'Pelo menos 15 caracteres',
    })
    expect(validarInutilizacao({ serie: '2', de: '900', ate: '900', justificativa: 'Número pulado por rejeição' }, series).ate).toBe('Só até o último usado (872)')
  })

  test('FS-02 · próximo número como na prévia', () => {
    expect(numeroNota(1248)).toBe('000.001.248')
  })
})
