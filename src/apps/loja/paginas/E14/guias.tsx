/*
  Guias Smoke House: conteúdo de smokehouse-ecommerce/src/app.js (GUIDES), passado de HTML para JSX.
  `categoria` é a prateleira que o guia indica (no protótipo, "Produtos deste guia").
*/
import type { ReactNode } from 'react'
import imgCoroa from './assets/coroa.webp'
import imgSeda from './assets/seda.webp'
import imgTrevo from './assets/trevo.webp'

export interface Guia {
  id: 'seda' | 'tattoo' | 'presente'
  chamada: string
  titulo: string
  resumo: string
  leitura: string
  imagem: string
  /** Fundo do bloco da imagem (cores da marca). */
  fundo: 'amarelo' | 'verde' | 'preto'
  categoria: { nome: string; slug: string }
  Conteudo: () => ReactNode
}

export const GUIAS: Guia[] = [
  {
    id: 'seda',
    chamada: 'Guia de compra',
    titulo: 'Como escolher a sua seda',
    resumo: 'Tamanho, tipo de papel e espessura explicados em 3 minutos.',
    leitura: '3 min',
    imagem: imgSeda,
    fundo: 'amarelo',
    categoria: { nome: 'Sedas', slug: 'sedas' },
    Conteudo: () => (
      <>
        <p>
          Seda parece tudo igual na prateleira, mas três escolhas mudam a experiência: o tamanho, o tipo de papel e a
          espessura. Este guia resume cada uma para você acertar na primeira compra.
        </p>
        <h2>1. Tamanho</h2>
        <p>O tamanho define o comprimento da folha. A escolha depende de quanto você costuma usar por vez.</p>
        <div className="pg-tabela">
          <table>
            <thead>
              <tr>
                <th>Tamanho</th>
                <th>Comprimento aproximado</th>
                <th>Para quem</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Mini</td>
                <td>70 mm</td>
                <td>Quem usa pouca quantidade</td>
              </tr>
              <tr>
                <td>1¼</td>
                <td>78 mm</td>
                <td>Meio-termo, o mais versátil</td>
              </tr>
              <tr>
                <td>King Size</td>
                <td>108 a 110 mm</td>
                <td>Quem prefere folha longa</td>
              </tr>
              <tr>
                <td>King Size Slim</td>
                <td>108 mm, mais estreita</td>
                <td>Folha longa com menos papel</td>
              </tr>
              <tr>
                <td>Monster</td>
                <td>maior que KS</td>
                <td>Uso compartilhado</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h2>2. Tipo de papel</h2>
        <ul className="pg-lista">
          <li>
            <b>Branca:</b> o papel tradicional, com acabamento uniforme.
          </li>
          <li>
            <b>Brown:</b> papel não branqueado, de cor natural. Muita gente prefere por ter menos processamento.
          </li>
          <li>
            <b>Hemp (cânhamo):</b> fibra natural, com textura um pouco mais firme na hora de enrolar.
          </li>
          <li>
            <b>Alfafa e orgânicas:</b> fibras vegetais alternativas, com acabamento diferente ao toque.
          </li>
        </ul>
        <h2>3. Espessura</h2>
        <p>
          Quanto mais fina a folha, menos papel você usa. As versões <b>slim</b> e <b>ultra fina</b> pedem um pouco mais de
          prática para enrolar, enquanto a espessura normal é mais fácil para quem está começando.
        </p>
        <div className="pg-destaque">
          Ainda em dúvida? Leve um livreto de cada tipo e compare. Na promoção da semana, <b>levando 3 sedas, você paga 2</b>.
        </div>
        <h2>Livreto ou caixa?</h2>
        <p>
          Se você usa sempre o mesmo modelo, a caixa fechada sai mais em conta por livreto. É a mesma opção que tabacarias e
          conveniências usam para revenda, na categoria Atacado.
        </p>
      </>
    ),
  },
  {
    id: 'tattoo',
    chamada: 'Tattoo Supply',
    titulo: 'Começando na tatuagem: para que serve cada material',
    resumo: 'Cartucho, tinta, pele de treino e pós-tattoo sem confusão.',
    leitura: '4 min',
    imagem: imgCoroa,
    fundo: 'verde',
    categoria: { nome: 'Tattoo Supply', slug: 'tattoo-supply' },
    Conteudo: () => (
      <>
        <p>
          Quem está começando costuma comprar material demais ou o material errado. Este guia separa o que cada item faz,
          para você montar a primeira lista com segurança.
        </p>
        <h2>Cartuchos</h2>
        <p>
          São as agulhas descartáveis e estéreis que vão na máquina. A sigla na caixa indica a configuração: <b>RL</b> (round
          liner) é usada para contorno e traço; <b>RS</b> e <b>M1</b> (magnum) servem para preenchimento e sombreamento. O
          número indica quantas agulhas o cartucho tem.
        </p>
        <h2>Tintas</h2>
        <p>
          Existe tinta pensada para <b>contorno</b> e tinta pensada para <b>preenchimento</b>, além de diferentes cores e
          consistências.
        </p>
        <div className="pg-destaque pg-atencao">
          <b>Antes de comprar tinta para outra pessoa,</b> pergunte ao tatuador qual tipo e qual marca ele usa. Nossa equipe
          confirma pelo WhatsApp se temos exatamente o que foi pedido.
        </div>
        <h2>Pele artificial</h2>
        <p>
          Placa de silicone para treinar traço, sombra e profundidade antes de atender pessoas. É o melhor investimento de
          quem ainda está aprendendo.
        </p>
        <h2>Barreira e descartáveis</h2>
        <p>
          Luvas, filme plástico para cobrir a máquina e os equipamentos, batoques e papel toalha fazem parte da rotina de
          biossegurança de qualquer estúdio.
        </p>
        <h2>Pós-tattoo</h2>
        <p>
          O <b>filme protetor</b> cobre a tatuagem nas primeiras horas, e a <b>pomada cicatrizante</b> ajuda no cuidado dos
          dias seguintes, conforme a orientação do tatuador.
        </p>
        <h2>Checklist da primeira compra</h2>
        <ol className="pg-lista">
          <li>Cartuchos RL para traço e RS ou M1 para preenchimento</li>
          <li>Tinta preta de contorno</li>
          <li>Pele artificial para treino</li>
          <li>Luvas, filme de barreira e batoques</li>
          <li>Filme protetor e pomada pós-tattoo</li>
        </ol>
        <p className="pg-nota">
          Material de tatuagem não substitui formação. Procure curso e orientação de biossegurança antes de atender.
        </p>
      </>
    ),
  },
  {
    id: 'presente',
    chamada: 'Ideias de presente',
    titulo: 'Três tipos de pessoa, três ideias de presente',
    resumo: 'Do colecionador ao prático: acerte o presente sem complicar.',
    leitura: '2 min',
    imagem: imgTrevo,
    fundo: 'preto',
    categoria: { nome: 'Presentes', slug: 'presentes' },
    Conteudo: () => (
      <>
        <p>
          Escolher presente fica mais fácil quando você começa pela pessoa, não pelo produto. Separamos três perfis que
          aparecem todo dia no balcão.
        </p>
        <h2>1. O colecionador</h2>
        <p>
          Gosta de objeto bonito e durável. Um <b>Zippo clássico</b> é presente para a vida toda e ainda pode ser
          personalizado.
        </p>
        <h2>2. Quem recebe os amigos</h2>
        <p>
          Para quem gosta de reunir a turma em casa, um <b>vinho</b> da seleção da loja de LEM é aposta segura. Conte para a
          equipe a ocasião e o valor, e a gente indica.
        </p>
        <h2>3. O prático</h2>
        <p>
          Prefere coisa útil. O <b>kit presente Smoke House</b> já vem montado, com embalagem pronta para entregar.
        </p>
        <div className="pg-destaque">
          Não sabe o que a pessoa usa? Fale com a loja pelo WhatsApp: a equipe monta um kit dentro do seu orçamento.
        </div>
        <p className="pg-nota">Venda de bebidas alcoólicas e produtos de tabacaria proibida para menores de 18 anos.</p>
      </>
    ),
  },
]

export function guiaDoId(id: string | undefined) {
  return GUIAS.find((g) => g.id === id) ?? null
}
