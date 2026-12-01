// Tipos mínimos do Deno só para o tsc local (tsconfig.json desta pasta). No Edge Runtime vale o Deno real.
declare namespace Deno {
  const env: { get(nome: string): string | undefined }
  function serve(handler: (req: Request) => Response | Promise<Response>): unknown
}
