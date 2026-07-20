export default function SemAcessoPage() {
  return (
    <main className="bg-toledo-verde min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="brand-rule rounded-t-2xl" />
        <div className="bg-white rounded-b-2xl shadow-2xl p-8 text-center space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo.png" alt="Toledo Metais" className="h-10 w-auto mx-auto" />
          <p className="text-gray-700 font-medium">Sua conta não tem acesso ao sistema.</p>
          <p className="text-sm text-gray-500">Fale com o administrador para liberar o seu perfil.</p>
          <form action="/api/auth/sair" method="post">
            <button className="mt-2 rounded-lg bg-grafite text-white px-4 py-2 text-sm hover:bg-grafite-800 transition">Sair</button>
          </form>
        </div>
      </div>
    </main>
  )
}
