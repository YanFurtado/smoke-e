// Stub de tipo da H02: o que a tela precisa de inicio_hoje além do contrato atual (pedido no relatório).
//
// Pedido ao pdv-banco, em public.inicio_hoje(p_loja_id):
//   'vendas_dav'  int  — vendas de hoje no DAV (o desenho mostra "DAV 41 · NFC-e 6" embaixo de Vendas)
//   'vendas_nfce' int  — vendas de hoje no NFC-e
// Os dois campos são opcionais aqui: enquanto o banco não manda, a linha de apoio de Vendas não aparece.
import type { InicioHoje } from '@/lib/rpc'

export type InicioHojeH02 = InicioHoje & {
  vendas_dav?: number
  vendas_nfce?: number
}
