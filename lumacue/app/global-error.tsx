'use client'

/** Last-resort screen if even the page layout crashes (see app/error.tsx). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0a0a', color: '#fff', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ textAlign: 'center', maxWidth: 420, padding: 24 }}>
          <p style={{ fontSize: 18, fontWeight: 600 }}>LumaCue hit an error</p>
          <p style={{ opacity: 0.6, fontSize: 14 }}>Your show is saved, and costumes keep playing their stored show.</p>
          <button onClick={reset} style={{ marginTop: 16, padding: '8px 16px', borderRadius: 6, border: '1px solid #a855f7', background: '#a855f733', color: '#fff' }}>Try again</button>
        </div>
      </body>
    </html>
  )
}
