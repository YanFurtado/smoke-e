// Motor de relatórios (RL-01): tipos da definição declarativa, dos filtros e do modelo paginado.
// Todo relatório da especificação (RL-02) é uma DefinicaoRelatorio + uma função que lê os dados.

export type TipoColuna =
  | 'texto'
  | 'codigo' // número de documento, código de cadastro, GTIN (Menlo)
  | 'inteiro'
  | 'quantidade'
  | 'dinheiro' // valor em reais (número ou texto "12.50"); a soma é feita em centavos
  | 'percentual' // fração (0,214 = 21,4%)
  | 'data' // 'AAAA-MM-DD'
  | 'dataHora' // timestamptz ISO do servidor; mostrado no fuso da loja

export type Alinhamento = 'esquerda' | 'direita'
export type ValorCelula = string | number | boolean | null | undefined
export type Linha = Readonly<Record<string, ValorCelula>>

export interface ColunaDef {
  /** Campo da linha de dados. */
  chave: string
  rotulo: string
  tipo: TipoColuna
  /** Peso na divisão da largura que sobra (padrão 1). */
  peso?: number
  /** Padrão: números à direita, o resto à esquerda. */
  alinhar?: Alinhamento
  /** Como a coluna fecha no total e no subtotal. Padrão: soma para dinheiro, inteiro e quantidade. */
  total?: 'soma' | 'contagem' | 'nenhum'
  /** Só em 'percentual': participação da linha na soma de outra coluna. O total mostra 100,0%. */
  participacaoDe?: string
  /** Só em 'percentual': razão entre duas colunas (ex.: margem = lucro ÷ venda). No total, soma ÷ soma. */
  razaoDe?: { numerador: string; denominador: string }
  /** Casas decimais de 'quantidade' (padrão 0) e de 'percentual' (padrão 1). */
  casas?: number
  /** Em 'data' e 'dataHora': esconde o ano quando o período filtrado inteiro está num ano só. */
  semAno?: boolean
}

export interface CondicaoLinha {
  chave: string
  igual?: ValorCelula
  maiorQueZero?: boolean
  menorQueZero?: boolean
}

export type CalculoResumo =
  | { tipo: 'contagem'; onde?: CondicaoLinha }
  | { tipo: 'soma'; chave: string; onde?: CondicaoLinha }
  | ((linhas: readonly Linha[]) => number)

export interface ResumoDef {
  rotulo: string
  /** Um ou mais valores na mesma linha, separados por " / " (ex.: entradas / saídas / saldo). */
  valores: Array<{ calculo: CalculoResumo; tipo: TipoColuna; casas?: number }>
}

export interface AgrupamentoDef {
  chave: string
  /** Prefixo do título do grupo: "Operador" vira "Operador: Ana". */
  rotulo?: string
  /** Linha de subtotal no fim de cada grupo (padrão true). */
  subtotal?: boolean
}

export interface SecaoDef {
  id: string
  titulo?: string
  colunas: ColunaDef[]
  agrupar?: AgrupamentoDef
  /** Linha de total no fim. Padrão: aparece quando alguma coluna soma ou conta. */
  total?: false | { rotulo?: string }
  resumo?: ResumoDef[]
  /** Texto quando a seção não tem linhas. */
  vazio?: string
  /** Sem linhas, a seção nem aparece (ex.: Divergências no fechamento). */
  ocultarSeVazia?: boolean
  /** Como a linha aparece no celular: colunas à esquerda (juntas) e a coluna de valor à direita. */
  celular?: { esquerda: string[]; direita?: string; separador?: string }
}

export interface FiltrosAceitos {
  periodo: boolean
  operador: boolean
  produto?: boolean
}

export interface DefinicaoRelatorio {
  id: string
  titulo: string
  categoria: string
  filtros: FiltrosAceitos
  /** Permissão para ver este relatório, além de `relatorios.ver` (chave do catálogo do banco). */
  permissao?: string
  orientacao?: 'retrato' | 'paisagem'
  secoes: SecaoDef[]
}

/** Linhas de cada seção, pela `SecaoDef.id`. Só leitura: o motor nunca altera os dados. */
export type DadosRelatorio = Readonly<Record<string, readonly Linha[]>>

export interface FiltrosRelatorio {
  /** 'AAAA-MM-DD' (data da loja). */
  inicio: string
  fim: string
  operadorId: string | null
  operadorNome?: string | null
  produtoId?: string | null
  produtoNome?: string | null
}

export interface EmpresaEmissora {
  nomeFantasia: string
  /** Código da loja: 'PNZ' | 'LEM'. */
  loja: string
  cidade: string
  uf: string
  /** 14 dígitos ou null enquanto a pendência P3 não vier do cliente. */
  cnpj: string | null
}

export interface ContextoEmissao {
  empresa: EmpresaEmissora
  /** Usuário logado (sai no cabeçalho). */
  usuario: string
  /** Hora do servidor (agora()), ISO. */
  emitidoEm: string
}

// ---------------------------------------------------------------------------
// Modelo: a definição aplicada aos dados (valores formatados, totais calculados).
// Serve ao paginador (folhas A4, PDF) e ao Excel. Os totais saem daqui, uma vez só.

export interface CelulaModelo {
  texto: string
  /** Valor bruto para o Excel: reais, fração, inteiro, 'AAAA-MM-DD' ou ISO; null = vazio. */
  valor: number | string | null
  tipo: TipoColuna
}

export type LinhaModelo =
  | { tipo: 'dados' | 'subtotal' | 'total'; celulas: CelulaModelo[]; /** "Total", "Subtotal Ana" */ rotulo?: string }
  | { tipo: 'grupo'; texto: string }
  | { tipo: 'resumo'; rotulo: string; valores: CelulaModelo[] }
  | { tipo: 'vazio'; texto: string }

export interface SecaoModelo {
  id: string
  titulo?: string
  colunas: ColunaDef[]
  linhas: LinhaModelo[]
  celular: { esquerda: number[]; direita: number | null; separador: string }
}

export interface ModeloRelatorio {
  definicao: DefinicaoRelatorio
  filtros: FiltrosRelatorio
  contexto: ContextoEmissao
  secoes: SecaoModelo[]
}

// ---------------------------------------------------------------------------
// Folhas: lista de desenho em pontos (1 pt = 1/72 pol), origem no canto superior esquerdo.
// A mesma lista desenha a pré-visualização, a impressão e o PDF.

export type Familia = 'sans' | 'mono'
export interface Fonte {
  familia: Familia
  /** Em pontos. */
  tamanho: number
}

export interface ElementoTexto {
  tipo: 'texto'
  x: number
  y: number
  largura: number
  alturaLinha: number
  linhas: string[]
  fonte: Fonte
  cor: string
  alinhar: Alinhamento
  papel: 'cabecalho' | 'rodape' | 'titulo' | 'coluna' | 'celula' | 'grupo' | 'total' | 'resumo' | 'vazio'
}

export interface ElementoRegua {
  tipo: 'regua'
  x: number
  y: number
  largura: number
  espessura: number
  cor: string
}

export type Elemento = ElementoTexto | ElementoRegua

/** O que a folha mostra, em termos do relatório (usado pela folha compacta do celular). */
export type BlocoPagina =
  | { tipo: 'titulo'; secao: number; texto: string; continua: boolean }
  | { tipo: 'colunas'; secao: number }
  | { tipo: 'linha'; secao: number; linha: LinhaModelo }

export interface Pagina {
  numero: number
  total: number
  largura: number
  altura: number
  elementos: Elemento[]
  blocos: BlocoPagina[]
}
