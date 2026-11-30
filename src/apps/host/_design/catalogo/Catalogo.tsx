import { useRef, useState, type ReactNode } from 'react'
import {
  Abas,
  Aviso,
  BarraBusca,
  BarraCelular,
  BarraSuperior,
  BlocoTotal,
  Bobina,
  Botao,
  Campo,
  CampoCombo,
  CampoSelecao,
  Chave,
  CupomTela,
  Filtros,
  FolhaDeBaixo,
  Janela,
  Marcacao,
  MenuLateral,
  Opcao,
  Quadro,
  RodapeTeclas,
  SenhaSupervisor,
  SimNao,
  Situacao,
  Tabela,
  Tecla,
  reais,
  useTamanho,
  useTeclas,
  type AppPdv,
  type ColunaTabela,
  type GrupoMenu,
  type ItemCupom,
  type LinhaBobina,
  type TomSituacao,
} from '@/ui'

/* Catálogo vivo dos componentes do PDV (DS-02). Mostra cada peça nos três tamanhos com dados reais da loja. */

const ITENS: ItemCupom[] = [
  { cadastro: '006264', descricao: 'Seda Zomo King Size Brown', quantidade: 2, unitario: 5 },
  { cadastro: '004120', descricao: 'Papelito Marrom c/ Piteira + Bandeja', quantidade: 1, unitario: 15 },
  { cadastro: '002210', descricao: 'Isqueiro Clipper Largo Estampado', quantidade: 1, unitario: 14 },
  { cadastro: '005514', descricao: 'Essência Zomo Love 66 50 g', quantidade: 2, unitario: 18 },
  { cadastro: '007702', descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 1, unitario: 25 },
]

interface Dav {
  numero: string
  hora: string
  cliente: string
  pagamento: string
  vendedor: string
  desconto: number
  total: number
  situacao: string
  tom: TomSituacao
}

const DAVS: Dav[] = [
  { numero: '004812', hora: '17:42', cliente: 'Mariana Albuquerque', pagamento: 'Pix + Dinheiro', vendedor: 'Arthur', desconto: 5, total: 100, situacao: 'Finalizada', tom: 'positivo' },
  { numero: '004811', hora: '17:31', cliente: '', pagamento: 'Débito', vendedor: 'Arthur', desconto: 0, total: 32, situacao: 'Finalizada', tom: 'positivo' },
  { numero: '004810', hora: '17:20', cliente: 'Rafael Coelho Nunes', pagamento: 'PRAZO', vendedor: 'Ana', desconto: 0, total: 289, situacao: 'Finalizada', tom: 'positivo' },
  { numero: '004809', hora: '17:02', cliente: '', pagamento: 'Dinheiro', vendedor: 'Ana', desconto: 0, total: 18, situacao: 'Cancelada', tom: 'erro' },
  { numero: '004808', hora: '16:51', cliente: 'João Victor Sampaio', pagamento: 'Crédito', vendedor: 'Arthur', desconto: 0, total: 54, situacao: 'Importado', tom: 'info' },
  { numero: '004807', hora: '16:40', cliente: 'Larissa Menezes', pagamento: 'Pix', vendedor: 'Ana', desconto: 2, total: 76, situacao: 'Devolvido', tom: 'aviso' },
]

const COLUNAS: ColunaTabela<Dav>[] = [
  { id: 'numero', titulo: 'Número', largura: '76px', mono: true, principal: true, celula: (d) => d.numero },
  { id: 'hora', titulo: 'Hora', largura: '56px', mono: true, celula: (d) => d.hora },
  { id: 'cliente', titulo: 'Cliente', largura: 'minmax(0,1.6fr)', celula: (d) => d.cliente || '—' },
  { id: 'pagamento', titulo: 'Pagamento', largura: 'minmax(0,1fr)', celula: (d) => d.pagamento },
  { id: 'vendedor', titulo: 'Vendedor', largura: '88px', ocultarNoTablet: true, celula: (d) => d.vendedor },
  { id: 'desconto', titulo: 'Desconto', largura: '80px', alinhar: 'direita', mono: true, ocultarNoTablet: true, celula: (d) => (d.desconto ? reais(d.desconto, { simbolo: false }) : '') },
  { id: 'total', titulo: 'Total', largura: '88px', alinhar: 'direita', mono: true, celula: (d) => reais(d.total, { simbolo: false }) },
  { id: 'situacao', titulo: 'Situação', largura: '112px', celula: (d) => <Situacao tom={d.tom}>{d.situacao}</Situacao> },
]

const BOBINA: LinhaBobina[] = [
  { tipo: 'forte', texto: 'SMOKE HOUSE TABACARIA' },
  { tipo: 'centro', texto: 'Loja PNZ · Petrolina-PE' },
  { tipo: 'centro', texto: 'CNPJ a informar' },
  { tipo: 'divisor' },
  { tipo: 'par', esquerda: 'DAV 000482', direita: '24/11/2026 17:46' },
  { tipo: 'par', esquerda: 'Caixa de Arthur', direita: 'Terminal 01' },
  { tipo: 'par', esquerda: 'Cliente Mariana Albuquerque', direita: '' },
  { tipo: 'divisor' },
  'ITEM DESCRIÇÃO',
  '    CÓD.    QTDE × UNIT.        TOTAL',
  '001 Seda Zomo King Size Brown',
  { tipo: 'par', esquerda: '    006264  2 × 5,00', direita: '10,00' },
  '002 Papelito Marrom c/ Piteira + Bandeja',
  { tipo: 'par', esquerda: '    004120  1 × 15,00', direita: '15,00' },
  '003 Isqueiro Clipper Largo Estampado',
  { tipo: 'par', esquerda: '    002210  1 × 14,00', direita: '14,00' },
  { tipo: 'divisor' },
  'CANCELAMENTOS',
  '    Carvão de coco Zomo 1 kg',
  { tipo: 'par', esquerda: '    004401  1 × 32,00', direita: '-32,00' },
  { tipo: 'divisor' },
  { tipo: 'par', esquerda: 'Qtde de itens', direita: '4' },
  { tipo: 'par', esquerda: 'Subtotal', direita: '39,00' },
  { tipo: 'par', esquerda: 'Desconto', direita: '-4,00' },
  { tipo: 'parForte', esquerda: 'TOTAL', direita: 'R$ 35,00' },
  { tipo: 'divisor' },
  { tipo: 'par', esquerda: 'Pix', direita: '20,00' },
  { tipo: 'par', esquerda: 'Dinheiro', direita: '20,00' },
  { tipo: 'par', esquerda: 'Troco', direita: '5,00' },
  { tipo: 'divisor' },
  'Obs.: embalar para presente',
  { tipo: 'forte', texto: 'PARABÉNS POR SUA COMPRA!' },
]

const MENU: GrupoMenu[] = [
  {
    itens: [
      { id: 'inicio', rotulo: 'Início', icone: 'grafico' },
      { id: 'caixas', rotulo: 'Caixas', icone: 'caixa' },
      { id: 'clientes', rotulo: 'Clientes', icone: 'pessoas' },
      { id: 'estoque', rotulo: 'Estoque', icone: 'pacote' },
      { id: 'receber', rotulo: 'Contas a receber', icone: 'moeda' },
      { id: 'pagar', rotulo: 'Contas a pagar', icone: 'doc' },
      { id: 'relatorios', rotulo: 'Relatórios', icone: 'doc' },
      { id: 'chamados', rotulo: 'Chamados', icone: 'chat', contagem: 3 },
    ],
  },
  {
    titulo: 'Cadastros',
    itens: [
      { id: 'fornecedores', rotulo: 'Fornecedores', icone: 'caminhao' },
      { id: 'formas', rotulo: 'Formas de pagamento', icone: 'cartao' },
      { id: 'usuarios', rotulo: 'Usuários', icone: 'pessoa' },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { id: 'config', rotulo: 'Configurações', icone: 'engrenagem' },
      { id: 'fiscal', rotulo: 'Fiscal', icone: 'nota' },
      { id: 'integracoes', rotulo: 'Integrações', icone: 'link' },
    ],
  },
]

const NEUTROS: Array<[string, string, string]> = [
  ['Fundo', '#f4f3ef', 'bg-fundo'],
  ['Faixa', '#ebe9e3', 'bg-faixa'],
  ['Cartão', '#ffffff', 'bg-cartao'],
  ['Campo', '#eeece6', 'bg-campo'],
  ['Seleção', '#e6e4de', 'bg-selecao'],
  ['Papel do cupom', '#fffdf8', 'bg-papel'],
  ['Texto', '#1c1b18', 'bg-tinta'],
  ['Secundário', '#55534d', 'bg-secundario'],
]
const CORES: Array<[string, string, string]> = [
  ['Frente de caixa', '#256d45', 'bg-dav'],
  ['Cupom fiscal', '#1b6670', 'bg-nfce'],
  ['Retaguarda', '#134a52', 'bg-host'],
  ['Positivo', '#256d45', 'bg-positivo'],
  ['Erro', '#b4332f', 'bg-erro'],
  ['Aviso', '#9a6400', 'bg-aviso'],
  ['Interrogação', '#1b6670', 'bg-pergunta'],
  ['Apagado', '#77746c', 'bg-apagado'],
]

const TECLAS_RODAPE = [
  { tecla: 'F1', rotulo: 'Cliente' },
  { tecla: 'F3', rotulo: 'Pagamento' },
  { tecla: 'F6', rotulo: 'Cancelar cupom' },
  { tecla: 'F7', rotulo: 'Nova venda' },
  { tecla: 'F8', rotulo: 'Trocar venda' },
  { tecla: 'F10', rotulo: 'Alterar valor' },
  { tecla: 'F11', rotulo: 'Menu' },
]

export default function Catalogo() {
  const tamanho = useTamanho()
  const [app, setApp] = useState<AppPdv>('dav')
  const [filtro, setFiltro] = useState('todos')
  const [aba, setAba] = useState('venda')
  const [dav, setDav] = useState<string | null>('004811')
  const [aberto, setAberto] = useState<string | null>(null)
  const [janela, setJanela] = useState<null | 'janela' | 'simnao' | 'senha' | 'folha'>(null)
  const [resultado, setResultado] = useState('Nenhuma janela aberta ainda')
  const [erroSenha, setErroSenha] = useState<string>()
  const [tecla, setTecla] = useState('nenhuma')
  const [chave, setChave] = useState(true)
  const [busca, setBusca] = useState('')
  const [menu, setMenu] = useState('clientes')
  const [operador, setOperador] = useState('Arthur')
  const valor = useRef<HTMLInputElement>(null)

  const registrar = (t: string) => () => setTecla(t)
  useTeclas({
    F1: registrar('F1'),
    F3: registrar('F3'),
    F6: registrar('F6'),
    F7: registrar('F7'),
    F8: registrar('F8'),
    F10: registrar('F10'),
    F11: registrar('F11'),
  })

  const fechar = (texto: string) => {
    setJanela(null)
    setResultado(texto)
  }

  return (
    <div data-app={app} className="min-h-dvh bg-fundo pb-[88px] tablet:pb-0">
      <BarraSuperior app={app} usuario="Arthur" subtitulo="Catálogo · DS-02" aoTrocarApp={(a) => setApp(a)} aoAbrirMenu={() => setJanela('folha')} />

      <main className="mx-auto flex w-full max-w-[1392px] flex-col gap-10 px-4 py-6 tablet:px-5 tablet:py-8 computador:px-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-pagina-celular font-medium tablet:text-pagina">Componentes do PDV</h1>
          <p className="text-celula text-secundario">
            DS-02 · direção visual de pdv/02-direcao-visual.md (método unslop, de Damir Sokolovsky, CC BY 4.0) · tela atual:{' '}
            <span className="font-mono text-tinta">{tamanho}</span> · última tecla: <span className="font-mono text-tinta">{tecla}</span>
          </p>
        </header>

        <Secao titulo="Barra superior" descricao="Com apps, só os aplicativos liberados para o usuário aparecem (ex.: operador de caixa vê DAV e NFC-e). No celular os aplicativos vão para o menu ☰.">
          <div className="overflow-hidden rounded-cartao border border-linha">
            <BarraSuperior app="dav" usuario="Ana" subtitulo="Terminal 02" apps={['dav', 'nfce']} />
          </div>
        </Secao>

        <Secao titulo="Cor de cada aplicativo" descricao="A cor muda com data-app na moldura e aparece só no botão principal, no foco, na aba ativa e no ponto do topo.">
          <Abas
            rotulo="Aplicativo"
            itens={[
              { id: 'dav', rotulo: 'Frente de caixa' },
              { id: 'nfce', rotulo: 'Cupom fiscal' },
              { id: 'host', rotulo: 'Retaguarda' },
            ]}
            ativa={app}
            aoMudar={(id) => setApp(id as AppPdv)}
          />
          <Amostras titulo="Neutros" cores={NEUTROS} />
          <Amostras titulo="Aplicativos e sentido" cores={CORES} />
        </Secao>

        <Secao titulo="Teclas e botões" descricao="A tecla desenhada é a assinatura: só no rodapé, nos botões e nas janelas. Botão de 40, 64 na tela de venda.">
          <div className="flex flex-wrap items-center gap-2">
            {['F1', 'F3', 'F6', 'F7', 'F8', 'F10', 'F11', 'Esc', 'Enter'].map((t) => (
              <Tecla key={t}>{t}</Tecla>
            ))}
            <span className="mx-2 h-5 w-px bg-linha" />
            <Tecla escura>F3</Tecla>
            <Tecla escura>Enter</Tecla>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Botao variante="principal" tecla="F3">
              Formas de pagamento
            </Botao>
            <Botao variante="escuro" tecla="Enter">
              Finalizar
            </Botao>
            <Botao tecla="F6">Cancelar cupom</Botao>
            <Botao variante="perigo">Cancelar venda</Botao>
            <Botao variante="fantasma" tecla="Esc">
              Voltar
            </Botao>
            <Botao icone="impressora">Reimprimir</Botao>
            <Botao variante="principal" icone="mais" tamanho="compacto">
              Novo cliente
            </Botao>
            <Botao disabled tecla="F8">
              Desconto
            </Botao>
          </div>
          <div className="grid gap-3 tablet:grid-cols-[minmax(0,1fr)_auto] tablet:max-w-[600px]">
            <Botao variante="principal" tamanho="venda" tecla="F3" sub="Finalizar a venda" larguraTotal>
              Formas de pagamento
            </Botao>
            <Botao tamanho="venda" tecla="F6" larguraTotal>
              Cancelar cupom
            </Botao>
          </div>
        </Secao>

        <Secao titulo="Campos e escolhas" descricao="Rótulo 13 acima, caixa de 40, foco com a cor do aplicativo, erro embaixo em vermelho.">
          <div className="grid gap-4 tablet:grid-cols-2 computador:grid-cols-4">
            <Campo rotulo="Fundo de troco" defaultValue="150,00" mono sufixo="R$" />
            <Campo rotulo="Senha" type="password" defaultValue="1234" />
            <Campo rotulo="Código de barras" defaultValue="7898920550017" mono erro="Dígito verificador não confere" />
            <CampoSelecao rotulo="Forma" defaultValue="dinheiro">
              <option value="dinheiro">Dinheiro</option>
              <option value="pix">Pix</option>
              <option value="debito">Débito</option>
              <option value="credito">Crédito</option>
              <option value="prazo">PRAZO</option>
            </CampoSelecao>
            <Campo rotulo="Usuário do terminal" defaultValue="Arthur" readOnly ajuda="Fixo do terminal 01" />
            <Campo rotulo="Buscar cliente" icone="busca" placeholder="CPF, CNPJ, telefone ou nome" />
            <Campo rotulo="Valor recebido" grande mono defaultValue="45,00" />
            <CampoCombo
              rotulo="Operador (com sugestões)"
              texto={operador}
              opcoes={[
                { login: 'arthur', nome: 'Arthur' },
                { login: 'ana', nome: 'Ana' },
                { login: 'carla', nome: 'Carla' },
              ]}
              chaveDe={(u) => u.login}
              rotuloDe={(u) => u.nome}
              detalheDe={(u) => u.login}
              aoMudar={(t) => setOperador(t)}
              rotuloBotao="Escolher operador"
            />
          </div>
          <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
            <Chave ligada={chave} aoMudar={setChave} rotulo="Venda a prazo" sub={chave ? 'Ligada, a forma PRAZO aparece no caixa' : 'Desligada, a forma PRAZO some do caixa'} />
            <Marcacao rotulo="Exigir ticket na troca" defaultChecked />
            <div role="radiogroup" aria-label="Vencimento" className="flex flex-wrap gap-x-6">
              <Opcao name="venc" rotulo="Vencimento único" defaultChecked />
              <Opcao name="venc" rotulo="2x" />
              <Opcao name="venc" rotulo="Até 3x" />
            </div>
          </div>
        </Secao>

        <Secao titulo="Filtros com contagem e situação" descricao="Um filtro ativo por vez (setas trocam). Situação é sempre um ponto de 8 px e texto.">
          <Filtros
            rotulo="Filtrar clientes"
            opcoes={[
              { id: 'todos', rotulo: 'Todos', contagem: 1284 },
              { id: 'vip', rotulo: 'VIP', contagem: 46 },
              { id: 'recorrentes', rotulo: 'Recorrentes', contagem: 57 },
              { id: 'sumidos', rotulo: 'Sumidos 30+ dias', contagem: 318 },
              { id: 'inativos', rotulo: 'Inativos 60+ dias', contagem: 402 },
              { id: 'aniversariantes', rotulo: 'Aniversariantes', contagem: 9 },
            ]}
            ativo={filtro}
            aoMudar={setFiltro}
          />
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Situacao tom="positivo">Finalizada</Situacao>
            <Situacao tom="erro">Cancelada</Situacao>
            <Situacao tom="aviso">Pendente</Situacao>
            <Situacao tom="info">Em contingência</Situacao>
            <Situacao tom="apagado">Inativo</Situacao>
          </div>
        </Secao>

        <Secao titulo="Quadros e avisos" descricao="Números do dia no HOST. Aviso com faixa lateral na cor do sentido.">
          <div className="grid grid-cols-2 gap-3 computador:grid-cols-4 computador:gap-4">
            <Quadro rotulo="Vendido hoje" valor={reais(4812.4)} nota="+8% sobre a segunda passada" />
            <Quadro rotulo="Caixas abertos" valor="2" nota="Terminal 01 e 02" />
            <Quadro rotulo="Vendas identificadas" valor="29 de 47" nota="62% das vendas" />
            <Quadro rotulo="Vencido" valor={reais(1236.9)} nota="7 clientes" tom="erro" />
          </div>
          <div className="grid gap-3 computador:grid-cols-2">
            <Aviso tom="aviso" titulo="Sem estoque na frente de loja">
              Há 14 no fundo de loja. Peça a reposição
            </Aviso>
            <Aviso tom="erro" titulo="Rejeição 778 da SEFAZ" acao={<Botao tamanho="compacto">Ver produto</Botao>}>
              NCM inválido no produto 006264
            </Aviso>
            <Aviso tom="info" titulo="Seda Zomo King Size Rosa ficou com 2 na frente · mínimo 6" />
            <Aviso tom="positivo" titulo="Nota autorizada">
              Protocolo 126260000412345 · DANFE impresso
            </Aviso>
          </div>
        </Secao>

        <Secao
          titulo="Tabela com seleção"
          descricao="Clique ou setas para escolher, Enter ou duplo clique para abrir. No tablet saem Vendedor e Desconto; no celular as linhas viram cartões."
        >
          <Abas
            rotulo="Telas da frente de caixa"
            itens={[
              { id: 'venda', rotulo: 'Venda' },
              { id: 'davs', rotulo: 'DAVs emitidos', contagem: 48 },
              { id: 'fechamento', rotulo: 'Fechamento de caixa' },
            ]}
            ativa={aba}
            aoMudar={setAba}
          />
          <Tabela
            rotulo="DAVs emitidos"
            colunas={COLUNAS}
            linhas={DAVS}
            chave={(d) => d.numero}
            selecionada={dav}
            aoSelecionar={(k) => setDav(k)}
            aoAbrir={(d) => setAberto(d.numero)}
            cartao={(d) => ({
              titulo: d.cliente || 'Consumidor',
              sub: `DAV ${d.numero} · ${d.hora} · ${d.pagamento}`,
              direita: reais(d.total),
              direitaSub: <Situacao tom={d.tom}>{d.situacao}</Situacao>,
            })}
          />
          <p className="text-celula text-secundario">
            Selecionado: <span className="font-mono text-tinta">{dav ?? '—'}</span> · aberto: <span className="font-mono text-tinta">{aberto ?? '—'}</span>
          </p>
        </Secao>

        <Secao titulo="Venda: busca, cupom na tela e total" descricao="O momento do PDV: o cupom como bobina térmica, o último item destacado e o TOTAL grande ao lado.">
          <div className="grid gap-5 tablet:grid-cols-[minmax(0,440px)_minmax(0,1fr)] computador:grid-cols-[560px_minmax(0,1fr)] computador:gap-6">
            <CupomTela className="h-[460px]" itens={ITENS} cliente={{ nome: 'Mariana Albuquerque', documento: '123.456.789-09' }} />
            <div className="flex flex-col gap-5">
              <BarraBusca value={busca} onChange={(e) => setBusca(e.target.value)} aoMenu={() => setJanela('folha')} />
              <BlocoTotal total={100} itens={7} className="mt-auto" />
              <div className="hidden grid-cols-[minmax(0,1fr)_auto] gap-3 tablet:grid">
                <Botao variante="principal" tamanho="venda" tecla="F3" sub="Finalizar a venda" onClick={() => setJanela('janela')}>
                  Formas de pagamento
                </Botao>
                <Botao tamanho="venda" tecla="F6" onClick={() => setJanela('simnao')}>
                  Cancelar cupom
                </Botao>
              </div>
            </div>
          </div>
        </Secao>

        <Secao titulo="Janelas" descricao="Esc fecha e volta; no celular viram folha de baixo. Sim/Não aceita S ou Enter e N ou Esc. Senha do supervisor: setas escolhem, Enter autoriza (senha de teste 1234).">
          <div className="flex flex-wrap gap-3">
            <Botao onClick={() => setJanela('janela')}>Janela</Botao>
            <Botao onClick={() => setJanela('simnao')}>Sim/Não</Botao>
            <Botao onClick={() => setJanela('senha')}>Senha do supervisor</Botao>
            <Botao onClick={() => setJanela('folha')}>Folha de baixo</Botao>
          </div>
          <p className="text-celula text-secundario" aria-live="polite">
            Resultado: <span className="text-tinta">{resultado}</span>
          </p>
        </Secao>

        <Secao titulo="Bobina impressa (80 mm)" descricao="Prévia do cupom DAV, do DANFE e dos comprovantes: Menlo 12/18 no papel creme, serrilha embaixo.">
          <div className="flex justify-center rounded-cartao bg-faixa px-4 py-8 tablet:justify-start tablet:px-10">
            <Bobina linhas={BOBINA} rotulo="Cupom DAV 000482" />
          </div>
        </Secao>

        <Secao titulo="Menu lateral do HOST" descricao="248 no computador, 216 no tablet; no celular vai para o menu ☰ (lista dentro da folha de baixo).">
          <div className="flex overflow-hidden rounded-cartao border border-linha bg-fundo tablet:h-[780px] computador:h-[640px]">
            <MenuLateral grupos={MENU} ativo={menu} aoEscolher={(id) => setMenu(id)} rodape={<MenuRodape />} />
            <MenuLateral grupos={MENU} ativo={menu} aoEscolher={(id) => setMenu(id)} modo="lista" className="w-full p-2 tablet:hidden" />
            <div className="hidden flex-1 flex-col gap-1 p-8 tablet:flex">
              <span className="text-celula text-secundario">Página atual</span>
              <span className="text-pagina font-medium">{MENU.flatMap((g) => g.itens).find((i) => i.id === menu)?.rotulo}</span>
            </div>
          </div>
        </Secao>

        <Secao titulo="Rodapé de teclas e barra do celular" descricao="Computador: teclas e situação do servidor. Tablet: botões de toque com a tecla. Celular: sem rodapé, barra fixa com total e botão principal (embaixo desta página).">
          <div className="hidden overflow-hidden rounded-cartao border border-linha tablet:block">
            <RodapeTeclas teclas={TECLAS_RODAPE.map((t) => ({ ...t, aoAcionar: registrar(t.tecla) }))} />
            <RodapeTeclas teclas={TECLAS_RODAPE.slice(0, 3)} servidor={false} />
          </div>
          <p className="text-celula text-secundario tablet:hidden">No celular o rodapé não aparece; veja a barra fixa embaixo.</p>
        </Secao>
      </main>

      <BarraCelular legenda="7 itens" valor={reais(100)}>
        <Botao variante="principal" tecla="F3" className="h-11" onClick={() => setJanela('janela')}>
          Pagamento
        </Botao>
      </BarraCelular>

      <Janela
        aberta={janela === 'janela'}
        titulo="Formas de pagamento"
        aoFechar={() => fechar('Janela fechada com Esc ou Fechar')}
        focoInicial={valor}
        rodape={
          <>
            <Botao onClick={() => fechar('Voltou')}>Voltar</Botao>
            <Botao variante="principal" tecla="Enter" onClick={() => fechar('Pagamento lançado')}>
              Lançar
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between">
            <span className="text-celula text-secundario">Total</span>
            <span className="numeros text-quadro font-medium">{reais(100)}</span>
          </div>
          <CampoSelecao rotulo="Forma" defaultValue="pix">
            <option value="dinheiro">Dinheiro</option>
            <option value="pix">Pix</option>
            <option value="debito">Débito</option>
          </CampoSelecao>
          <Campo ref={valor} rotulo="Valor" grande mono defaultValue="100,00" data-autofoco />
        </div>
      </Janela>

      <SimNao
        aberta={janela === 'simnao'}
        pergunta="Cancelar o item?"
        detalhe={
          <div className="flex flex-col gap-1">
            <span className="font-mono text-meta text-apagado">Item 002</span>
            <span className="text-corpo text-tinta">Papelito Marrom c/ Piteira + Bandeja</span>
            <span className="font-mono text-tinta">1 × {reais(15)} = {reais(15)}</span>
          </div>
        }
        aoSim={() => fechar('Sim: item 002 cancelado')}
        aoNao={() => fechar('Não: voltou para a venda')}
      />

      <SenhaSupervisor
        aberta={janela === 'senha'}
        motivo="Desconto de 8% acima do limite de 5%"
        detalhe={`Venda 1 · desconto de ${reais(8)} em ${reais(100)}`}
        autorizadores={[
          { usuario: 'carla', nome: 'Carla', perfil: 'Supervisor de caixa' },
          { usuario: 'lucas', nome: 'Lucas', perfil: 'Administrador' },
        ]}
        erro={erroSenha}
        aoConfirmar={(usuario, senha) => {
          if (senha === '1234') {
            setErroSenha(undefined)
            fechar(`Autorizado por ${usuario}`)
          } else setErroSenha('Senha incorreta')
        }}
        aoCancelar={() => {
          setErroSenha(undefined)
          fechar('Autorização cancelada')
        }}
      />

      <FolhaDeBaixo aberta={janela === 'folha'} titulo="Menu" aoFechar={() => fechar('Menu fechado')}>
        <MenuLateral
          grupos={MENU}
          ativo={menu}
          modo="lista"
          aoEscolher={(id) => {
            setMenu(id)
            fechar(`Menu: ${id}`)
          }}
        />
      </FolhaDeBaixo>
    </div>
  )
}

function Secao({ titulo, descricao, children }: { titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-linha pt-8">
      <header className="flex flex-col gap-1">
        <h2 className="text-janela font-medium">{titulo}</h2>
        {descricao && <p className="max-w-[80ch] text-celula text-secundario">{descricao}</p>}
      </header>
      {children}
    </section>
  )
}

function Amostras({ titulo, cores }: { titulo: string; cores: Array<[string, string, string]> }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-celula text-secundario">{titulo}</span>
      <ul className="grid grid-cols-2 gap-3 tablet:grid-cols-4 computador:grid-cols-8">
        {cores.map(([nome, hex, classe]) => (
          <li key={nome} className="flex flex-col gap-1">
            <span className={`h-12 rounded-controle border border-linha ${classe}`} />
            <span className="text-meta text-tinta">{nome}</span>
            <span className="font-mono text-tecla text-apagado">{hex}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MenuRodape() {
  return (
    <div className="flex flex-col gap-1">
      <span>Loja PNZ · Petrolina</span>
      <span className="font-mono">Versão 1.2.02</span>
    </div>
  )
}
