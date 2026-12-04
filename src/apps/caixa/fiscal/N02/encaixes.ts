// Encaixe da N02 com a N03 (DANFE NFC-e na bobina): a N03 chega noutro branch. Quando a pasta dela existir, a N02 imprime o DANFE
// sozinha ao autorizar (glob, como a D04 acha a D06); até lá, só o DANFE em PDF (fiscal-arquivo) fica disponível.

/** O que a N03 exporta em src/apps/caixa/fiscal/N03/index.ts. */
export interface ImpressaoDanfe {
  /**
   * Monta o DANFE NFC-e 80 mm da nota (autorizada ou em contingência) e manda para a impressora configurada.
   * Falha da impressora vem como exceção com a mensagem para a tela. `aviso` = saiu por outro caminho que o configurado.
   */
  imprimirDanfeNfce: (nfceId: string) => Promise<{ aviso?: string } | void>
}

export const impressaoDanfe: ImpressaoDanfe | null = Object.values(import.meta.glob<ImpressaoDanfe>('../N03/index.ts', { eager: true }))[0] ?? null
