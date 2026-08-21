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
    // 🔴 UM ARQUIVO DE CADA VEZ.
    //
    // Estas suítes escrevem no MESMO banco de produção, e algumas afirmam
    // coisas sobre o estado GLOBAL — "não sobrou lixo no funil das vendedoras",
    // por exemplo. Em paralelo, uma enxerga os registros vivos das outras e
    // acusa lixo que é só trabalho em curso: foi assim que
    // `cadencia-por-etapa` ficou vermelho em 18/08 listando `[QA-ESTEIRA]` e
    // `[QA-EDICAO]`, criados por suítes irmãs no mesmo instante. O banco depois
    // estava limpo — o defeito era do arranjo, não do produto.
    //
    // Sequencial custa segundos e devolve um vermelho que significa alguma
    // coisa. Também evita interleaving de escrita na base do cliente.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` é um marcador do bundler do Next: ele existe para EXPLODIR
      // se um módulo de servidor for arrastado para o client. Aqui já estamos no
      // servidor, então vira no-op. Ver test-stubs/server-only.ts.
      'server-only': fileURLToPath(new URL('./test-stubs/server-only.ts', import.meta.url)),
    },
  },
})
