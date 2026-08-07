import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    include: ['src/domain/**/*.test.ts'],
    environment: 'node',
  },
  resolve: {
    // Sem isto, `@/domain/x` só funcionava em `import type` — que o TypeScript
    // apaga antes de o vitest ver. Import de VALOR quebrava, e a saída fácil
    // seria voltar para caminho relativo, contra a regra de imports absolutos
    // do projeto (Constitution Art. VI).
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
