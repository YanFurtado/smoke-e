// Dados fictícios da H25 (testes, vitrine e capturas). Retorno de config_fiscal como o banco devolve.
export const CONFIG_COMPLETA = {
  loja_id: 'loja-pnz',
  ambiente: 2,
  csc_id: '000001',
  certificado_validade: '2027-03-12',
  certificado_titular: 'SMOKE HOUSE TABACARIA LTDA',
  ibscbs_opcao: 'dentro_das',
  rtc_versao: 'V0074',
  atualizado_em: '2026-11-03T14:20:00-03:00',
  tem_csc: true,
  tem_certificado: true,
  series: [
    { terminal: 'Terminal 01', serie: 1, ultimo: 1247 },
    { terminal: 'Terminal 02', serie: 2, ultimo: 872 },
  ],
  contingencias_pendentes: 3,
}

export const CONFIG_SEM_SEGREDOS = {
  ...CONFIG_COMPLETA,
  csc_id: null,
  certificado_validade: null,
  certificado_titular: null,
  tem_csc: false,
  tem_certificado: false,
  contingencias_pendentes: 0,
}

export const VERSAO_TABELAS = { versao: 'V0074', dataVersao: '2026-11-26', sincronizadoEm: '2026-11-30T03:15:00-03:00' }
export const MAIS_ANTIGA = '2026-11-24T08:14:00-03:00'
export const ULTIMA_INUT = { serie: 2, numero: 851, criadoEm: '2026-11-12T10:00:00-03:00' }
