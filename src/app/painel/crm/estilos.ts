// Estilos de UI do CRM — client-safe (sem imports de servidor). Separado de
// shared.ts de propósito: shared.ts importa @/lib/data (next/headers) e não pode
// ser puxado por um Client Component. O board (client) importa daqui; os Server
// Components continuam importando via shared.ts, que re-exporta TEMP_ESTILO.

export const TEMP_ESTILO: Record<string, { rotulo: string; classe: string }> = {
  NOVO: { rotulo: 'Novo', classe: 'text-verde-escuro' },
  MORNO: { rotulo: 'Morno', classe: 'text-amber-600' },
  FRIO: { rotulo: 'Frio', classe: 'text-red-600' },
}

// Tokens de cor do board do funil — centralizados aqui para manter o kanban na
// identidade Toledo (grafite no cabeçalho + acento verde), em vez da paleta
// slate/azul genérica que a auditoria apontou. Usados só pelo board (client).
export const BOARD = {
  coluna: 'w-72 shrink-0',
  header: 'mb-3 overflow-hidden rounded-xl bg-grafite text-white',
  headerAcento: 'h-1 w-full bg-verde',
  headerConteudo: 'px-3.5 py-2.5',
  headerTitulo: 'text-sm font-bold uppercase tracking-wide',
  headerValor: 'mt-0.5 text-[11px] text-white/60 tnum',
} as const
