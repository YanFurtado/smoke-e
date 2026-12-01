// N07 · o que cada rejeição da SEFAZ quer dizer, em português do balcão, e o que corrigir.
// Códigos do Manual de Orientação do Contribuinte e das NT 2025.002/2026.005. O texto da SEFAZ
// (xMotivo) sempre aparece junto; quando o código não está aqui, vale a explicação genérica.

export type CampoProduto = 'ncm' | 'cest' | 'cfop' | 'csosn' | 'ibscbs' | 'preco'

export interface Explicacao {
  oQueAconteceu: string
  oQueCorrigir: string[]
  /** Campo do cadastro do produto envolvido: a tela destaca o item e o valor. */
  campo?: CampoProduto
  /** O problema não é do cadastro: chamar o suporte (o gerente não resolve no HOST). */
  suporte?: boolean
  /** Reenviar costuma resolver (ex.: SEFAZ fora do ar, duplicidade já autorizada). */
  tentarDeNovo?: boolean
}

const CADASTRO = (campo: string, onde = 'seção Fiscal') => (codigo: string | null) => [
  `Peça ao gerente para abrir HOST › Estoque › cadastro ${codigo ?? 'do produto'}, ${onde}`,
  campo,
  'Volte aqui e emita de novo: os itens e os pagamentos continuam na venda',
]

type Modelo = Omit<Explicacao, 'oQueCorrigir'> & { oQueCorrigir: string[] | ((codigo: string | null) => string[]) }

const MAPA: Record<string, Modelo> = {
  '778': {
    oQueAconteceu: 'Um produto da venda está com o NCM (código fiscal do produto) errado no cadastro. A nota não foi autorizada e não vale como cupom fiscal.',
    oQueCorrigir: CADASTRO('Informe o NCM certo, com 8 dígitos (o da embalagem ou da nota do fornecedor)'),
    campo: 'ncm',
  },
  '806': {
    oQueAconteceu: 'Um produto com substituição tributária (cigarro, fumo) foi sem o CEST. A SEFAZ exige o CEST nesses produtos.',
    oQueCorrigir: CADASTRO('Informe o CEST do produto (7 dígitos, segmento 04 para tabaco)'),
    campo: 'cest',
  },
  '1001': {
    oQueAconteceu: 'O CEST informado não combina com o NCM do produto.',
    oQueCorrigir: CADASTRO('Confira o NCM e o CEST com a nota do fornecedor'),
    campo: 'cest',
  },
  '321': {
    oQueAconteceu: 'O CFOP do produto não serve para venda ao consumidor dentro do estado.',
    oQueCorrigir: CADASTRO('Use CFOP 5102 (produto comum) ou 5405 (produto com ST, como cigarro)'),
    campo: 'cfop',
  },
  '1115': {
    oQueAconteceu: 'A nota foi sem o grupo do IBS e da CBS (reforma tributária) que a SEFAZ passou a exigir.',
    oQueCorrigir: CADASTRO('Confira o CST e o cClassTrib do IBS/CBS no produto (padrão 000 e 000001)'),
    campo: 'ibscbs',
  },
  '629': {
    oQueAconteceu: 'O valor de um item não bate com quantidade × preço.',
    oQueCorrigir: ['Volte à venda, cancele o item e lance de novo', 'Se repetir, avise o suporte'],
    campo: 'preco',
  },
  '865': {
    oQueAconteceu: 'A soma dos pagamentos ficou menor que o total da nota.',
    oQueCorrigir: ['Volte à venda e confira as formas de pagamento (F3)', 'Emita de novo'],
  },
  '391': {
    oQueAconteceu: 'Faltaram os dados do cartão ou do Pix na nota.',
    oQueCorrigir: ['Avise o suporte: o grupo do cartão é preenchido pelo sistema', 'Enquanto isso, a venda continua aguardando com o mesmo número'],
    suporte: true,
  },
  '972': {
    oQueAconteceu: 'A nota foi sem o responsável técnico (dados da empresa do sistema), que a SEFAZ-PE exige.',
    oQueCorrigir: ['Avise o suporte: é configuração do serviço fiscal, não do produto'],
    suporte: true,
  },
  '204': {
    oQueAconteceu: 'A SEFAZ já recebeu uma nota com este número. Ela pode já estar autorizada, por isso o sistema não deixa abandonar a venda.',
    oQueCorrigir: ['Toque em Consultar na SEFAZ: se a nota já foi autorizada, a venda é finalizada com ela', 'Se continuar assim, avise o suporte: o número pode estar autorizado e não pode ser inutilizado'],
    suporte: true,
  },
  '539': {
    oQueAconteceu: 'A SEFAZ já recebeu uma nota com este número e outra chave. Ela pode já estar autorizada, por isso o sistema não deixa abandonar a venda.',
    oQueCorrigir: ['Toque em Consultar na SEFAZ: se a nota já foi autorizada, a venda é finalizada com ela', 'Se continuar assim, avise o suporte: o número pode estar autorizado e não pode ser inutilizado'],
    suporte: true,
  },
  '108': {
    oQueAconteceu: 'O serviço da SEFAZ está parado no momento.',
    oQueCorrigir: ['Espere alguns minutos e emita de novo', 'Se a SEFAZ continuar fora, a nota pode sair em contingência'],
    tentarDeNovo: true,
  },
  '109': {
    oQueAconteceu: 'O serviço da SEFAZ está fora do ar.',
    oQueCorrigir: ['Espere alguns minutos e emita de novo', 'Se a SEFAZ continuar fora, a nota pode sair em contingência'],
    tentarDeNovo: true,
  },
  '225': {
    oQueAconteceu: 'O arquivo da nota saiu com um erro de formato.',
    oQueCorrigir: ['Avise o suporte com o número da nota', 'A venda continua aguardando com o mesmo número'],
    suporte: true,
  },
}

const GENERICA: Modelo = {
  oQueAconteceu: 'A SEFAZ não autorizou a nota. Ela não vale como cupom fiscal enquanto não for emitida de novo.',
  oQueCorrigir: [
    'Leia a mensagem da SEFAZ acima e, se for de cadastro, peça ao gerente para corrigir o produto no HOST',
    'Volte aqui e emita de novo: os itens e os pagamentos continuam na venda',
    'Se não souber o que fazer, avise o suporte',
  ],
}

const MOTIVO_DENEGACAO: Record<string, string> = {
  '301': 'irregularidade fiscal da loja (o emitente)',
  '302': 'irregularidade fiscal do cliente identificado na nota (o destinatário)',
  '303': 'destinatário não habilitado a operar neste estado',
}

/** Denegação (cStat 110, 301, 302, 303): a SEFAZ negou o uso da nota por problema do emitente ou do destinatário.
 * Não se corrige no cadastro do produto e emitir de novo não resolve: é caso de suporte e do contador. */
export function explicarDenegada(cstat: string | null): Explicacao {
  const motivo = (cstat && MOTIVO_DENEGACAO[cstat]) || 'situação irregular da loja ou do cliente'
  return {
    oQueAconteceu: `A SEFAZ negou o uso desta NFC-e por ${motivo}. Isso não se corrige no cadastro do produto, e emitir de novo não resolve.`,
    oQueCorrigir: ['Avise o suporte e o contador com o número da nota e o código da SEFAZ', 'Enquanto o contador não decide, o administrador pode cancelar a venda (saída provisória); sem isso a venda fica aguardando e o caixa não fecha'],
    suporte: true,
  }
}

/** NFC-e 'pendente': a SEFAZ não respondeu (ou o serviço fiscal caiu). Pode ter sido autorizada: não se abandona nem se inutiliza. */
export function explicarSemResposta(temChave: boolean): Explicacao {
  return temChave
    ? {
        oQueAconteceu: 'A SEFAZ não respondeu a tempo. A nota pode ter sido autorizada mesmo assim, por isso o sistema não deixa abandonar a venda.',
        oQueCorrigir: ['Toque em Consultar na SEFAZ: se ela já autorizou, a venda é finalizada', 'Se a SEFAZ responder que não conhece a nota, aparece o Emitir de novo: a venda mantém o mesmo número'],
        tentarDeNovo: true,
      }
    : {
        oQueAconteceu: 'A nota ainda não foi confirmada pela SEFAZ (o serviço fiscal não respondeu ou a transmissão está desligada). Por isso o sistema não deixa abandonar a venda.',
        oQueCorrigir: ['Emita de novo: a venda mantém o mesmo número', 'Se continuar sem resposta, avise o suporte'],
        tentarDeNovo: true,
      }
}

/** cStat de duplicidade: a SEFAZ já tem uma nota com este número, que pode estar autorizada. Nunca se abandona nem se inutiliza. */
export const DUPLICIDADE = ['204', '539']
export const ehDuplicidade = (cstat: string | null | undefined) => !!cstat && DUPLICIDADE.includes(cstat)

export function explicar(cstat: string | null, codigoProduto: string | null): Explicacao {
  const m = (cstat && MAPA[cstat]) || GENERICA
  return { ...m, oQueCorrigir: typeof m.oQueCorrigir === 'function' ? m.oQueCorrigir(codigoProduto) : m.oQueCorrigir }
}

/** "Rejeição: Informado NCM inexistente [nItem:005]" → 5. A SEFAZ costuma indicar o item assim. */
export function itemDoMotivo(xmotivo: string | null): number | null {
  const m = /nItem\s*[:=]\s*(\d+)/i.exec(xmotivo ?? '')
  return m ? Number(m[1]) : null
}

/** Tira o "Rejeição:" e o "[nItem:…]" do texto da SEFAZ para o título. */
export function motivoLimpo(xmotivo: string | null): string {
  return (xmotivo ?? 'Sem mensagem da SEFAZ').replace(/^\s*Rejei[cç][aã]o\s*:\s*/i, '').replace(/\s*\[nItem\s*[:=]\s*\d+\]\s*/i, '').trim()
}

/** NCM, CEST e CFOP como a SEFAZ e o cadastro mostram (9614.00.99, 04.001.00). */
export function formatarCampo(campo: CampoProduto | undefined, valor: string | null): string {
  if (!valor) return 'não informado'
  if (campo === 'ncm' && valor.length === 8) return `${valor.slice(0, 4)}.${valor.slice(4, 6)}.${valor.slice(6)}`
  if (campo === 'cest' && valor.length === 7) return `${valor.slice(0, 2)}.${valor.slice(2, 5)}.${valor.slice(5)}`
  return valor
}

export const ROTULO_CAMPO: Record<CampoProduto, string> = {
  ncm: 'NCM',
  cest: 'CEST',
  cfop: 'CFOP',
  csosn: 'CSOSN',
  ibscbs: 'CST/cClassTrib',
  preco: 'Preço',
}

export const AVISO_CAMPO: Record<CampoProduto, string> = {
  ncm: 'Não existe na tabela de NCM',
  cest: 'CEST ausente ou não combina com o NCM',
  cfop: 'CFOP não serve para esta venda',
  csosn: 'CSOSN não serve para esta venda',
  ibscbs: 'Classificação do IBS/CBS ausente',
  preco: 'Valor do item não confere',
}
