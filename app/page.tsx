import { COPY } from '@/lib/copy'

const BRANDS = ['Ledger', 'Trezor', 'Coldcard', 'Tangem', 'Keystone', 'BitBox', 'SafePal', 'Ellipal', 'NGRAVE', 'Other']

export default function Home() {
  return (
    <main>
      <section className="hero">
        <h1>Is your cold wallet really yours?</h1>
        <p className="lead">{COPY.tagline}</p>
        <p className="muted">
          In 2026, tampered hardware wallets sold by resellers and even stores leaked people&apos;s seeds before they ever opened the box. Paste your
          address and we&apos;ll check for the warning signs.
        </p>
      </section>

      <form className="card form" action="/report" method="get">
        <label>
          <span>Wallet address</span>
          <input name="address" required autoComplete="off" spellCheck={false} placeholder="Solana, Bitcoin or 0x… address" />
          <small>Your public address only. Never your seed phrase.</small>
        </label>

        <label>
          <span>When did you buy the device?</span>
          <input name="purchaseDate" type="date" />
          <small>Lets us check whether the address was used before you owned it.</small>
        </label>

        <div className="row">
          <label>
            <span>Device</span>
            <select name="brand" defaultValue="">
              <option value="">Choose…</option>
              {BRANDS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Model (optional)</span>
            <input name="model" placeholder="e.g. Nano X" />
          </label>
        </div>

        <label>
          <span>Where did you buy it?</span>
          <select name="sellerType" defaultValue="">
            <option value="">Choose…</option>
            <option value="official">The manufacturer&apos;s own website</option>
            <option value="retail">A store or authorized reseller</option>
            <option value="marketplace">Amazon, eBay or another marketplace</option>
            <option value="social">Telegram, TikTok or social media</option>
            <option value="secondhand">Secondhand or from a person</option>
          </select>
        </label>
        <label>
          <span>Store or seller name (optional)</span>
          <input name="sellerName" placeholder="e.g. Virgin Megastore Dubai" />
        </label>

        <button className="btn btn-primary" type="submit">Scan my wallet</button>
        <p className="muted small">Works with Solana, Bitcoin, and Ethereum / Base / BNB Chain / Arbitrum.</p>
      </form>

      <section className="how">
        <h2>What we check</h2>
        <ul>
          <li><strong>Pre-made seed:</strong> was the address used before you bought the device?</li>
          <li><strong>Seller reports:</strong> has your seller been tied to tampered devices?</li>
          <li><strong>Time bombs:</strong> pre-signed Solana transactions waiting to land (the Drift drain setup).</li>
          <li><strong>Hidden control:</strong> delegates, owner changes, EIP-7702 takeovers.</li>
          <li><strong>Canary test (the big one):</strong> fund a small amount, and we ping you on Telegram the second it moves. A pre-made seed can&apos;t hide from this.</li>
        </ul>
      </section>
    </main>
  )
}
