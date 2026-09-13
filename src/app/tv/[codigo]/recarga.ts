// RECARREGAR A PAREDE SÓ QUANDO HÁ REDE PARA RECARREGAR.
//
// 🔴 POR QUE EXISTE (revisão final, 13/09/2026): a parede recarrega sozinha
// (a cada 6h para pegar deploy; a cada minuto na tela de "não abriu"). Sem
// internet, `location.reload()` troca a parede — que ainda mostrava o último
// dado bom e o aviso de dado parado — pela página de erro do NAVEGADOR, que não
// tem timer nenhum: a TV fica presa nela até alguém subir na escada.
//
// Por isso a recarga pergunta antes: qualquer resposta HTTP (200, 404, 503…)
// prova que há rede e o servidor responde, e aí recarregar leva a uma página
// nossa, que se recupera sozinha. Falha de REDE (o `fetch` rejeita) não
// recarrega — quem chama tenta de novo no próximo intervalo.

/**
 * Sonda `sonda` e, se veio QUALQUER resposta HTTP, chama `recarregar`.
 * Devolve se recarregou.
 */
export async function recarregarSeHouverRede(sonda: string, recarregar: () => void): Promise<boolean> {
  try {
    await fetch(sonda, { cache: 'no-store' })
  } catch {
    return false
  }
  recarregar()
  return true
}
