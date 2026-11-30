// promover
// Tecla desenhada (keycap), a assinatura da direção visual. Escura dentro de botão principal.
export function Tecla({ children, escura = false }: { children: string; escura?: boolean }) {
  return (
    <kbd
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border px-[5px] pb-[2px] font-['Menlo',ui-monospace,monospace] text-[11px] font-medium leading-[14px] shadow-[inset_0_-2px_0_rgba(28,27,24,0.10)] ${
        escura ? 'border-[#1c1b18]/20 bg-[#2a2925] text-[#f4f3ef]' : 'border-[#1c1b18]/20 bg-white text-[#55534d]'
      }`}
    >
      {children}
    </kbd>
  )
}
