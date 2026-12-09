import type { Metadata } from 'next'
import './globals.css'
import ConfirmHost from '@/components/ConfirmHost'

export const metadata: Metadata = {
  title: 'LumaCue — Lighting Control',
  description: 'LED dance show control — powered by Aswin Samuel',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <ConfirmHost />
        {process.env.NEXT_PUBLIC_LUMACUE_TEST === '1' && (
          // `npm run dev:test`: its own address (127.0.0.1:3100), so its saved people and shows never touch the real ones.
          <div className="fixed bottom-2 left-1/2 -translate-x-1/2 z-[200] pointer-events-none px-3 py-1 rounded-full bg-amber-400 text-black text-[10px] font-bold tracking-widest">
            TEST COPY · separate data
          </div>
        )}
      </body>
    </html>
  )
}
