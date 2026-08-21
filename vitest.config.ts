import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    // Era só `src/domain/**`. Um teste posto em qualquer outro lugar de `src/`
    // ficava invisível — rodava verde no comando avulso e NUNCA no `npm test`,
    // que é onde a proteção precisa estar. `.tela.test.tsx` fica de fora por
    // extensão: aquela suíte pede jsdom e tem config própria.
    include: ['src/**/*.test.ts'],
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
