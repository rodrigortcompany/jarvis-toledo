// SUÍTE DE TELA — renderiza componentes de verdade num DOM.
//
// Separada da suíte de domínio porque o ambiente é outro (jsdom, não node) e
// porque render é ordens de grandeza mais lento: misturar as duas faria os 1300
// testes de domínio, que rodam em 2s, esperarem o React montar.
//
// 🔴 POR QUE ISTO EXISTE (18/08/2026): três defeitos graves passaram por revisão
// de código e só apareceram na tela — entre eles um filtro que destacava o item,
// mexia no contador e não filtrava nada. Ver a regra
// `.claude/rules/testar-no-navegador-antes-de-entregar.md`. Isto não substitui
// abrir o navegador: substitui NÃO ter olhado a marcação em lugar nenhum.
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    include: ['src/**/*.tela.test.tsx'],
    environment: 'jsdom',
    globals: true,
  },
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `next/font` roda no build do Next e devolve um objeto de classes; fora
      // dele é `undefined` e o layout explode com "(0, Archivo) is not a
      // function" — ruído do ambiente, não defeito da tela.
      'next/font/google': fileURLToPath(new URL('./test-stubs/next-font.ts', import.meta.url)),
      // Ver o comentário em test-stubs/server-only.ts.
      'server-only': fileURLToPath(new URL('./test-stubs/server-only.ts', import.meta.url)),
    },
  },
})
