'use client'

// A PAREDE NÃO ABRIU POR ERRO DE SERVIDOR — casca do Next para este segmento.
//
// 🔴 POR QUE EXISTE (revisão final, 13/09/2026): `resolverCodigoTv` passou a
// LANÇAR quando o banco falha. Antes devolvia `null`, e a página chamava
// `notFound()` — erro de banco e código errado eram a mesma coisa só por
// acidente. Agora o erro cai aqui, e a TV mostra a MESMA tela de "tentando de
// novo": o texto não pode diferenciar banco fora do ar de código inválido ou
// parede desligada (ver `nao-encontrado-tv.tsx`), e a tela se recupera sozinha.
//
// 🔴 SÓ o `default` sai daqui — export a mais em arquivo de rota quebra a
// validação de página do Next (ver `not-found.tsx`). As props `error` e `reset`
// que o Next passa ficam de fora de propósito: mostrar `error.message` numa
// rota pública entregaria detalhe do banco a quem abrisse a TV, e `reset`
// re-renderiza sem buscar de novo no servidor — quem recupera de verdade é a
// recarga da tela.
import { NaoEncontradoTv } from '@/app/tv/[codigo]/nao-encontrado-tv'

export default function ErroDaParedeTv() {
  return <NaoEncontradoTv />
}
