// TODO COMPONENTE CLIENT PRECISA PELO MENOS CARREGAR.
//
// 🔴 O modo de falha que isto tranca é o mais barato de cometer e o mais caro de
// descobrir: um import que explode no MÓDULO, antes de qualquer render. Foi o
// que derrubou a bancada de pixel em 18/08 ("process is not defined") — o
// arquivo compila, o tipo fecha, o build passa, e a tela fica branca em runtime.
//
// Não afirma que a tela está certa. Afirma que ela EXISTE: o módulo avalia e o
// componente é uma função. Um render de verdade, com props, mora nos arquivos
// `*.tela.test.tsx` de cada tela.

/// <reference types="vite/client" />
// A referência acima é o que ensina o TypeScript sobre `import.meta.glob`, que
// é do Vite e não do runtime padrão. Sem ela: TS2339 no `npx tsc --noEmit`.
import { describe, it, expect } from 'vitest'

// `import.meta.glob` com `eager: false` deixa cada módulo ser carregado dentro
// do seu próprio `it` — assim UM que quebre não leva os outros 33 junto.
const MODULOS = import.meta.glob('./**/*.tsx')

const CLIENT = Object.keys(MODULOS).filter((p) => !p.includes('.test.'))

describe('componentes client carregam', () => {
  it('a varredura achou arquivos (senão o teste passa vazio e não protege nada)', () => {
    expect(CLIENT.length).toBeGreaterThan(20)
  })

  for (const caminho of CLIENT) {
    it(caminho.replace('./', ''), async () => {
      const mod = (await MODULOS[caminho]()) as Record<string, unknown>
      const exportados = Object.values(mod).filter((v) => typeof v === 'function')
      // Página/componente sem nenhuma função exportada é arquivo morto ou
      // export quebrado — os dois valem um vermelho.
      expect(exportados.length).toBeGreaterThan(0)
    })
  }
})
