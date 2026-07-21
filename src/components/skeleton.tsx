// Skeleton genérico de carregamento (usado pelos loading.tsx por rota). Mostra a
// silhueta da página enquanto o Server Component resolve as queries — no wifi/4G da
// fábrica, evita a sensação de "travou" com a tela anterior congelada.

export function PaginaSkeleton() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="h-7 w-56 rounded bg-gray-200" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl border border-gray-200/70 bg-gray-100" />
        ))}
      </div>
      <div className="h-72 rounded-xl border border-gray-200/70 bg-gray-100" />
    </div>
  )
}
