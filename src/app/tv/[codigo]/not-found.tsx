// A PAREDE DA FÁBRICA NÃO ABRIU — casca do Next para este segmento.
//
// Renderiza DENTRO de `layout.tsx` (o fundo escuro `.parede-tv`), porque essa
// é a mesma rota pública sem chrome: se o banco cair, a TV não pode piscar
// para a tela de erro genérica do navegador.
//
// 🔴 SÓ o `default` sai daqui — export a mais em `not-found.tsx`/`page.tsx`
// quebra a validação de página do Next (`tsc --noEmit` não pega isso, só
// `next build`). O componente de verdade, com a função de recarga injetável
// para teste, mora em `nao-encontrado-tv.tsx`.
export { NaoEncontradoTv as default } from './nao-encontrado-tv'
