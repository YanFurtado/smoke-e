// D08 · contas da venda a prazo: datas (como o Postgres soma meses), parcelas (a última leva o resto), janela do 1º vencimento
// e as recusas do cliente (mesmo texto de finalizar_venda). O banco confere de novo ao finalizar.
import {
  lerData,
  mascaraData,
  mostrarData,
  parcelasDoPrazo,
  pequenoDemais,
  recusaDoCliente,
  recusaDoVencimento,
  somarDias,
  somarMeses,
  ultimoVencimento,
  vencimentoSugerido,
  type PrazoDoCliente,
} from './calculo'

const nbsp = (t: string | null) => (t ?? '').replace(/ /g, ' ')

describe('D08 · datas', () => {
  it('VE-06 · soma meses como date + make_interval do Postgres: o mesmo dia ou o último dia do mês, contado da data base', () => {
    expect(somarMeses('2026-12-24', 1)).toBe('2027-01-24')
    expect(somarMeses('2026-12-24', 2)).toBe('2027-02-24')
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28')
    expect(somarMeses('2027-01-31', 2)).toBe('2027-03-31') // da base, não da parcela anterior (28/02 + 1 = 28/03)
    expect(somarMeses('2028-01-31', 1)).toBe('2028-02-29') // bissexto
    expect(somarMeses('2026-11-30', 3)).toBe('2027-02-28')
    expect(somarMeses('2026-12-31', 0)).toBe('2026-12-31')
    expect(somarMeses('2026-10-31', 14)).toBe('2027-12-31')
  })

  it('VE-06 · soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-01', 30)).toBe('2026-12-31')
    expect(somarDias('2026-12-01', 31)).toBe('2027-01-01')
    expect(somarDias('2026-12-01', 120)).toBe('2027-03-31')
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('VE-06 · lê dd/mm/aaaa e recusa dia que não existe ou texto incompleto', () => {
    expect(lerData('24/12/2026')).toBe('2026-12-24')
    expect(lerData('4/1/2027')).toBe('2027-01-04')
    expect(lerData('29/02/2028')).toBe('2028-02-29')
    expect(lerData('29/02/2027')).toBeNull()
    expect(lerData('31/04/2027')).toBeNull()
    expect(lerData('24/12/26')).toBeNull()
    expect(lerData('24/12')).toBeNull()
    expect(lerData('')).toBeNull()
    expect(lerData('2026-12-24')).toBeNull()
  })

  it('VE-06 · a máscara põe as barras sozinha e só aceita dígitos', () => {
    expect(mascaraData('2')).toBe('2')
    expect(mascaraData('241')).toBe('24/1')
    expect(mascaraData('24122026')).toBe('24/12/2026')
    expect(mascaraData('24/12/2026')).toBe('24/12/2026')
    expect(mascaraData('24122026999')).toBe('24/12/2026')
    expect(mascaraData('a2b4')).toBe('24')
  })

  it('VE-06 · mostra a data como dd/mm/aaaa', () => {
    expect(mostrarData('2026-12-04')).toBe('04/12/2026')
  })

  it('VE-06 · 1º vencimento: depois de hoje e até hoje + 120 dias (os dois extremos entram)', () => {
    const hoje = '2026-12-01'
    expect(recusaDoVencimento('2026-12-01', hoje)).toBe('O primeiro vencimento precisa ser depois de hoje')
    expect(recusaDoVencimento('2026-11-30', hoje)).toBe('O primeiro vencimento precisa ser depois de hoje')
    expect(recusaDoVencimento('2026-12-02', hoje)).toBeNull()
    expect(recusaDoVencimento('2027-03-31', hoje)).toBeNull()
    expect(recusaDoVencimento('2027-04-01', hoje)).toBe('O primeiro vencimento pode ser até 31/03/2027 (120 dias)')
    expect(recusaDoVencimento(null, hoje)).toBe('Informe o 1º vencimento (dd/mm/aaaa)')
    expect(ultimoVencimento(hoje)).toBe('2027-03-31')
  })

  it('VE-06 · o vencimento sugerido é hoje mais o vencimento padrão da loja', () => {
    expect(vencimentoSugerido('2026-12-01', 30)).toBe('2026-12-31')
    expect(vencimentoSugerido('2026-12-01', 7)).toBe('2026-12-08')
  })
})

describe('D08 · parcelas', () => {
  it('VE-06 · R$ 100,00 em 3x: 33,33 + 33,33 + 33,34, mensais a partir do 1º vencimento', () => {
    const p = parcelasDoPrazo(100, 3, '2026-12-24')
    expect(p.map((x) => x.valor)).toEqual([33.33, 33.33, 33.34])
    expect(p.map((x) => x.vencimento)).toEqual(['2026-12-24', '2027-01-24', '2027-02-24'])
    expect(p.map((x) => `${x.numero} de ${x.total}`)).toEqual(['1 de 3', '2 de 3', '3 de 3'])
  })

  it('VE-06 · único é uma parcela com o valor todo; 2x divide ao centavo e a última leva o resto', () => {
    expect(parcelasDoPrazo(87.5, 1, '2026-12-31')).toEqual([{ numero: 1, total: 1, vencimento: '2026-12-31', valor: 87.5 }])
    expect(parcelasDoPrazo(100, 2, '2026-12-31').map((x) => x.valor)).toEqual([50, 50])
    // 50,005 arredonda para cima (como round(numeric, 2)) e a última fecha a conta
    expect(parcelasDoPrazo(100.01, 2, '2026-12-31').map((x) => x.valor)).toEqual([50.01, 50])
  })

  it('VE-06 · as parcelas sempre somam o valor do PRAZO, ao centavo', () => {
    for (const valor of [0.03, 0.1, 1, 33.33, 99.99, 100, 123.45, 1999.99]) {
      for (const n of [1, 2, 3]) {
        if (pequenoDemais(valor, n)) continue
        const soma = parcelasDoPrazo(valor, n, '2026-12-31').reduce((s, p) => s + Math.round(p.valor * 100), 0)
        expect(soma).toBe(Math.round(valor * 100))
      }
    }
  })

  it('VE-06 · valor pequeno demais para dividir (alguma parcela ficaria sem centavo) é recusado', () => {
    expect(pequenoDemais(0.02, 3)).toBe(true)
    expect(pequenoDemais(0.01, 2)).toBe(true)
    expect(pequenoDemais(0.03, 3)).toBe(false)
    expect(pequenoDemais(0.01, 1)).toBe(false)
    expect(pequenoDemais(100, 3)).toBe(false)
  })
})

describe('D08 · recusas do cliente', () => {
  const ok: PrazoDoCliente = { limite: 800, emAberto: 280, disponivel: 520, bloqueadoPrazo: false, clienteBloqueado: false, vencido: false }

  it('VE-06 · cliente com limite e disponível não é recusado; no limite exato entra', () => {
    expect(recusaDoCliente(ok, 100)).toBeNull()
    expect(recusaDoCliente(ok, 520)).toBeNull()
    expect(recusaDoCliente(ok, null)).toBeNull()
  })

  it('VE-06 · acima do disponível mostra quanto pode comprar', () => {
    expect(nbsp(recusaDoCliente(ok, 520.01))).toBe('Acima do disponível: pode comprar a prazo até R$ 520,00')
    expect(nbsp(recusaDoCliente({ ...ok, emAberto: 900, disponivel: 0 }, 1))).toBe('Acima do disponível: pode comprar a prazo até R$ 0,00')
  })

  it('VE-06 · limite zero não compra a prazo (antes de falar em disponível)', () => {
    expect(recusaDoCliente({ ...ok, limite: 0, disponivel: 0 }, 10)).toBe('Cliente sem limite para venda a prazo')
  })

  it('VE-06 · bloqueado a prazo e vendas bloqueadas: a ordem e os textos do banco', () => {
    expect(recusaDoCliente({ ...ok, bloqueadoPrazo: true }, 10)).toBe('Cliente bloqueado para venda a prazo')
    expect(recusaDoCliente({ ...ok, clienteBloqueado: true }, 10)).toBe('Vendas bloqueadas, fale com o gerente')
    expect(recusaDoCliente({ ...ok, clienteBloqueado: true, bloqueadoPrazo: true, limite: 0 }, 10)).toBe('Vendas bloqueadas, fale com o gerente')
    expect(recusaDoCliente({ ...ok, bloqueadoPrazo: true, limite: 0 }, 10)).toBe('Cliente bloqueado para venda a prazo')
  })

  it('VE-06 · parcela vencida não é recusa: pede a senha do supervisor (tratado no pagamento)', () => {
    expect(recusaDoCliente({ ...ok, vencido: true }, 100)).toBeNull()
  })
})
