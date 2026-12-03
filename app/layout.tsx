import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Banner } from '@/components/Banner'
import { COPY } from '@/lib/copy'

export const metadata: Metadata = {
  title: `${COPY.appName}: tampered hardware wallet scanner`,
  description: 'Free check for Solana, Bitcoin and Ethereum cold wallets: tampered devices, pre-made seeds, time-bomb transactions and hidden permissions.',
}

export const viewport: Viewport = { themeColor: '#0b0f17', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <Banner />
        <div className="wrap">
          <nav className="nav">
            <a href="/" className="logo">🛡️ {COPY.appName}</a>
            <a href="/rescue" className="nav-link">Rescue steps</a>
          </nav>
          {children}
          <footer className="footer">
            <p>{COPY.readOnly}</p>
            <p>Free beta. Not financial or legal advice.</p>
          </footer>
        </div>
      </body>
    </html>
  )
}
