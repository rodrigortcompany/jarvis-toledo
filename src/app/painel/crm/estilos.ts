// Estilos de UI do CRM — client-safe (sem imports de servidor). Separado de
// shared.ts de propósito: shared.ts importa @/lib/data (next/headers) e não pode
// ser puxado por um Client Component. O board (client) importa daqui; os Server
// Components continuam importando via shared.ts, que re-exporta TEMP_ESTILO.

export const TEMP_ESTILO: Record<string, { rotulo: string; classe: string }> = {
  NOVO: { rotulo: 'Novo', classe: 'text-verde-escuro' },
  MORNO: { rotulo: 'Morno', classe: 'text-amber-600' },
  FRIO: { rotulo: 'Frio', classe: 'text-red-600' },
}
