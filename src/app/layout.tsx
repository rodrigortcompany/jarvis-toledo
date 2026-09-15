import type { Metadata } from 'next'
import { Archivo } from 'next/font/google'
import { Clarity } from '@/components/Clarity'
import { EnterComoTab } from '@/components/enter-como-tab'
import './globals.css'

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-archivo',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Toledo OS',
  description: 'Sistema Toledo Metais — Comercial · PCP · Logística',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={archivo.variable}>
      {/* 🔴 TUDO NASCE MASCARADO PARA A CLARITY. É a marcação que realmente
          esconde — não existe API de JavaScript para isso, e o modo padrão da
          ferramenta só esconde número e e-mail, deixando nome de cliente e
          descrição de produto subirem legíveis. Vale para o nó e todos os
          filhos, e sobrepõe o que estiver no painel da Clarity. Ver
          `components/Clarity.tsx`. Para liberar um trecho:
          `data-clarity-unmask="true"` naquele elemento, um a um. */}
      <body data-clarity-mask="true">
        <Clarity />
        {/* Enter pula para o próximo campo; salvar é no botão (15/09/2026). */}
        <EnterComoTab />
        {children}
      </body>
    </html>
  )
}
