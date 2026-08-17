import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// Config SEPARADA da de unidade de propósito: estes testes falam com o banco de
// produção e com a rede. Rodar junto com `npm test` deixaria o gate de commit
// dependente de internet e do estado dos dados.
export default defineConfig({
  test: {
    include: ['qa/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
    // Devolve a numeracao de pedidos no fim da suite. Estes testes criam
    // pedidos REAIS e os apagam, e a sequence do Postgres nao volta atras — sem
    // isto, cada rodada queima uma dezena de numeros da numeracao da Toledo.
    globalSetup: ['./qa/_numeracao.ts'],
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
