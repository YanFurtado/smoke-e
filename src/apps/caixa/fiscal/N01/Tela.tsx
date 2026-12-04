// N01 · Venda no cupom fiscal (/caixa/nfce). É a Venda em andamento (D04) em modo NFC-e: o modo vem do endereço, então o cupom é fiscal
// (série e próximo número, CPF na nota), a venda nasce com tipo 'nfce' e, ao finalizar no D07, abre a N02 (emissão) no lugar da D10.
// Esta tela só confere a permissão nfce.vender (a D04 pede caixa.vender para o DAV); o resto está na D04 e no encaixe dela (D04/encaixes.ts).
import { useSessao } from '@/lib/sessao'
import VendaEmAndamento from '@/apps/caixa/venda/D04/Tela'

export default function VendaNoCupomFiscal() {
  const { situacao, temPermissao } = useSessao()
  if (situacao === 'carregando') return null
  if (situacao === 'pronta' && !temPermissao('nfce.vender')) return <SemPermissao />
  return <VendaEmAndamento />
}

function SemPermissao() {
  return (
    <div role="alert" className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-pagina-celular font-medium tablet:text-pagina">Sem permissão para vender no cupom fiscal</h1>
      <p className="mt-3 max-w-[420px] text-corpo text-secundario">
        Seu perfil não pode emitir NFC-e neste terminal. Peça ao gerente a permissão &ldquo;Vender no NFC-e&rdquo; ou use a Frente de caixa.
      </p>
    </div>
  )
}
