import { useState, type ReactNode } from 'react'
import { reais, useTamanho } from '@/ui'
import { BotaoLoja, CampoLoja, CartaoProduto, ChipFiltro, FolhaDeBaixoLoja, Selo, TituloPincel, logoBranco } from '@/ui/loja'

/* Catálogo vivo da base da Loja (DS-02). Os eco-* montam as telas da vitrine em cima destas peças. */

interface Produto {
  nome: string
  preco: number
  antigo?: number
  selo?: string
  marca?: string
  esgotado?: boolean
}

const PRODUTOS: Produto[] = [
  { nome: 'Seda Zomo King Size Brown', preco: 5, selo: '3 por 2' },
  { nome: 'Seda Aleda KS Clássica Vermelha', preco: 6 },
  { nome: 'Seda Papelito King Size Brown Large', preco: 7, selo: '3 por 2' },
  { nome: 'Lion Rolling Circus KS Alfafa', preco: 9, marca: 'Lion Rolling Circus' },
  { nome: 'Piteira de vidro Squadafum 6 mm', preco: 25, antigo: 29.9, selo: '-16%' },
  { nome: 'Isqueiro Zippo Classic Brushed Chrome', preco: 289 },
  { nome: 'Seda Raw KS Slim Organic Hemp', preco: 12, esgotado: true },
  { nome: 'OCB King Size Slim Premium', preco: 8 },
]

const MARCAS: Array<[string, number]> = [
  ['Aleda', 1],
  ['Bem Bolado', 0],
  ['Lion Rolling Circus', 1],
  ['OCB', 2],
  ['Papelito', 2],
  ['Raw', 2],
  ['Zomo', 2],
]

export default function Catalogo() {
  const tamanho = useTamanho()
  const [carrinho, setCarrinho] = useState<string[]>(['Seda Aleda KS Clássica Vermelha'])
  const [marcas, setMarcas] = useState<string[]>(['OCB', 'Raw'])
  const [folha, setFolha] = useState(false)

  const alternar = (m: string) => setMarcas((l) => (l.includes(m) ? l.filter((x) => x !== m) : [...l, m]))

  return (
    <div className="loja min-h-dvh">
      <header className="loja-escuro bg-loja-preto text-white">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-4 px-4 tablet:px-6">
          <img src={logoBranco} alt="Smoke House" width={48} height={42} className="h-10 w-auto" />
          <span className="text-xs text-white/70">
            Catálogo · DS-02 · tela <span className="font-semibold text-loja-amarelo">{tamanho}</span>
          </span>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1240px] flex-col gap-10 px-4 py-8 tablet:px-6">
        <div className="flex flex-col gap-1">
          <TituloPincel como="h1" tamanho="pagina">
            Componentes <em>da loja</em>
          </TituloPincel>
          <p className="text-[13px] text-loja-apagado">Base do e-commerce: Poppins no texto, pincel nos títulos, preto, verde e amarelo da marca.</p>
        </div>

        <Secao titulo="Títulos pincelados">
          <div className="flex flex-col gap-3">
            <TituloPincel tamanho="pagina">Sedas</TituloPincel>
            <TituloPincel>
              Mais <em>vendidos</em>
            </TituloPincel>
            <div className="w-fit rounded-cartao bg-loja-preto px-5 py-4">
              <TituloPincel claro>
                Revenda <em>no atacado</em>
              </TituloPincel>
            </div>
          </div>
        </Secao>

        <Secao titulo="Botões e selos">
          <div className="flex flex-wrap items-center gap-3">
            <BotaoLoja variante="verde">Continuar</BotaoLoja>
            <BotaoLoja>Adicionar ao carrinho</BotaoLoja>
            <BotaoLoja variante="amarelo">Ver ofertas</BotaoLoja>
            <BotaoLoja variante="contorno" icone="filtro">
              Filtrar
            </BotaoLoja>
            <BotaoLoja variante="texto">Limpar tudo</BotaoLoja>
            <BotaoLoja disabled>Esgotado</BotaoLoja>
            <BotaoLoja variante="verde" tamanho="grande" icone="whats">
              Enviar pedido pelo WhatsApp
            </BotaoLoja>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Selo>3 por 2</Selo>
            <Selo>-16%</Selo>
            <Selo tom="escuro">Esgotado</Selo>
            <Selo tom="verde">Novo</Selo>
            <Selo tom="claro">Retire na loja</Selo>
          </div>
        </Secao>

        <Secao titulo="Cartão de produto">
          <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3 tablet:gap-4 computador:grid-cols-4 computador:gap-5">
            {PRODUTOS.map((p) => {
              const pix = Math.round(p.preco * 95) / 100
              return (
                <CartaoProduto
                  key={p.nome}
                  nome={p.nome}
                  marca={p.marca}
                  precoPix={pix}
                  precoCartao={p.preco}
                  parcelas={p.preco >= 60 ? { vezes: 3, valor: p.preco / 3 } : undefined}
                  precoAntigo={p.antigo}
                  selo={p.selo ? <Selo>{p.selo}</Selo> : undefined}
                  esgotado={p.esgotado}
                  adicionado={carrinho.includes(p.nome)}
                  aoAdicionar={() => setCarrinho((c) => (c.includes(p.nome) ? c : [...c, p.nome]))}
                />
              )
            })}
          </div>
          <p className="text-[13px] text-loja-apagado">
            No carrinho: {carrinho.length} {carrinho.length === 1 ? 'item' : 'itens'}
          </p>
        </Secao>

        <Secao titulo="Campos">
          <div className="grid gap-4 tablet:grid-cols-2 computador:grid-cols-3">
            <CampoLoja rotulo="Nome completo" defaultValue="Mariana Albuquerque" autoComplete="name" />
            <CampoLoja rotulo="WhatsApp" defaultValue="(87) 98841-2207" inputMode="tel" />
            <CampoLoja rotulo="Data de nascimento" defaultValue="27/11/2012" erro="É preciso ter 18 anos para comprar" />
            <CampoLoja rotulo="Buscar" icone="busca" placeholder="Seda, isqueiro, Tattoo Supply" />
            <CampoLoja rotulo="CEP" placeholder="00000-000" ajuda="Entregamos em Petrolina de 20 a 60 min" />
          </div>
        </Secao>

        <Secao titulo="Chips de filtro e folha de baixo">
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold">Marca</span>
            <div className="flex flex-wrap gap-2">
              {MARCAS.map(([m, n]) => (
                <ChipFiltro key={m} rotulo={m} contagem={n} ativo={marcas.includes(m)} desativado={n === 0} aoAlternar={() => alternar(m)} />
              ))}
            </div>
          </div>
          <div>
            <BotaoLoja variante="contorno" icone="filtro" onClick={() => setFolha(true)}>
              Abrir filtros
            </BotaoLoja>
          </div>
        </Secao>
      </main>

      <FolhaDeBaixoLoja
        aberta={folha}
        titulo="Filtros"
        aoFechar={() => setFolha(false)}
        acaoTopo={
          <BotaoLoja variante="texto" onClick={() => setMarcas([])}>
            Limpar tudo
          </BotaoLoja>
        }
        rodape={
          <BotaoLoja variante="verde" tamanho="grande" onClick={() => setFolha(false)}>
            Ver {marcas.length + 1} produtos
          </BotaoLoja>
        }
      >
        <div className="flex flex-col gap-3">
          <span className="text-sm font-semibold">Marca</span>
          <div className="flex flex-wrap gap-2">
            {MARCAS.map(([m, n]) => (
              <ChipFiltro key={m} rotulo={m} contagem={n} ativo={marcas.includes(m)} desativado={n === 0} aoAlternar={() => alternar(m)} />
            ))}
          </div>
          <span className="mt-3 text-sm font-semibold">Preço</span>
          <div className="flex flex-wrap gap-2">
            <ChipFiltro rotulo="Até R$ 10" contagem={1} ativo={false} aoAlternar={() => {}} />
            <ChipFiltro rotulo={`${reais(10)} a ${reais(30)}`} contagem={3} ativo aoAlternar={() => {}} />
            <ChipFiltro rotulo="Acima de R$ 100" contagem={0} ativo={false} desativado aoAlternar={() => {}} />
          </div>
        </div>
      </FolhaDeBaixoLoja>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-loja-linha pt-8">
      <h2 className="text-base font-semibold">{titulo}</h2>
      {children}
    </section>
  )
}
