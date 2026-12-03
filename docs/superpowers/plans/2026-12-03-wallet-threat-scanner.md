# Wallet Threat Scanner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A read-only website where someone pastes a Solana or Bitcoin cold-wallet address and gets a red/yellow/green threat report, plus Telegram "canary" alerts when a watched wallet changes.

**Architecture:** Next.js (App Router, TypeScript) on Vercel. Pure check functions take already-fetched chain data and return `CheckResult`s; thin clients fetch data (Helius RPC for Solana, mempool.space for Bitcoin). Watches live in Upstash Redis. Solana alerts come from a Helius webhook, Bitcoin alerts from a Vercel cron that polls every 5 minutes, and both are delivered by a Telegram bot.

**Tech Stack:** Next.js 15, TypeScript, Vitest, `@solana/web3.js` (PublicKey validation only), `bitcoin-address-validation`, `@upstash/redis`, `@upstash/ratelimit`, Telegram Bot API (plain fetch).

**Spec:** `docs/superpowers/specs/2026-12-03-wallet-threat-scanner-design.md`

## Global Constraints

- Read-only. No wallet connect, no signing, no transactions, no custody. No code path may accept a seed phrase or private key.
- Copy never uses the word "safe" about a wallet. A clean result reads exactly: **"No red flags found."** It is always followed by: **"This scan can't see inside your device. A tampered device can still leak your seed."**
- Every page shows the banner: **"We will never ask for your seed phrase or private key. Anyone who does is scamming you."**
- Each report lists which checks apply to the chain scanned. Checks that don't apply show `na` with the reason.
- Chains: `solana`, `bitcoin`, and `evm`. One `0x…` address is scanned on Ethereum (1), Base (8453), BNB Chain (56) and Arbitrum (42161). Bitcoin takes a single address; xpubs are rejected with a message.
- EVM data comes from the Blockscout PRO API (`https://api.blockscout.com/v2/api?chain_id=…`, Etherscan-compatible; its free tier covers all chains, unlike Etherscan's, which no longer includes Base/BNB). Code lookups use the public RPCs `https://ethereum-rpc.publicnode.com`, `https://base-rpc.publicnode.com`, `https://bsc-rpc.publicnode.com`, `https://arbitrum-one-rpc.publicnode.com`. Env var: `BLOCKSCOUT_API_KEY`.
- Hosting: Michael's Vercel Pro account. Secrets live only in Vercel env vars: `HELIUS_API_KEY`, `HELIUS_WEBHOOK_ID`, `HELIUS_WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `PUBLIC_BASE_URL`.
- No payments in v1. Canary alerts are free during beta.
- Michael is new to coding: any step he must do himself goes to him as a tap-able link plus short steps.

## Review Focus

1. **Busy wallets** (thousands of transactions): the fresh-wallet check must say it couldn't reach the oldest transaction (yellow), never imply a clean result. → Task 4 and Task 5 tests.
2. **Never-funded addresses** (Solana `getAccountInfo` returns null, Bitcoin `tx_count` 0): report green "empty wallet," with no crash. → Task 4, Task 5.
3. **Upstream outage or rate limit** (Helius or mempool.space returns 429/500): the affected checks show `error` ("couldn't check"), and the overall grade is at least yellow. Never green. → Task 6.
4. **Wrong input**: an xpub, an EVM `0x…` address, whitespace or mixed case. Trim it, reject it with a clear message, and never call upstream. → Task 1.
5. **Scan-endpoint abuse** burning Helius credits: rate limit to 20 scans per IP per hour. → Task 6.

---

### Task 1: Scaffold, shared types, and address detection

**Files:**
- Create: Next.js app (`npx create-next-app@latest wallet-threat-scanner --ts --app --eslint --no-tailwind --src-dir=false --import-alias "@/*"`), `vitest.config.ts`, `lib/types.ts`, `lib/address.ts`
- Test: `tests/address.test.ts`

**Interfaces:**
- Produces:
  - `type Chain = 'solana' | 'bitcoin' | 'evm'`
  - `type Status = 'red' | 'yellow' | 'green' | 'na' | 'error'`
  - `interface CheckResult { id: string; title: string; status: Status; detail: string; chains: Chain[] }`
  - `interface ScanInput { chain: Chain; address: string; purchaseDate?: string /* YYYY-MM-DD */; deviceBrand?: string; deviceModel?: string; seller?: string }`
  - `detectAddress(raw: string): { ok: true; chain: Chain; address: string } | { ok: false; reason: string }`

- [ ] **Step 1: Write failing tests** in `tests/address.test.ts`
```ts
expect(detectAddress('  So11111111111111111111111111111111111111112 ')).toEqual({ ok: true, chain: 'solana', address: 'So11111111111111111111111111111111111111112' })
expect(detectAddress('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toMatchObject({ ok: true, chain: 'bitcoin' })
expect(detectAddress('xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz')).toEqual({ ok: false, reason: 'Paste a single address, not an xpub. Full-wallet scans are coming later.' })
expect(detectAddress('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toEqual({ ok: true, chain: 'evm', address: '0x742d35cc6634c0532925a3b844bc454e4438f44e' })
expect(detectAddress('0x123')).toEqual({ ok: false, reason: "That doesn't look like a valid address." })
expect(detectAddress('hello')).toEqual({ ok: false, reason: "That doesn't look like a valid address." })
```
- [ ] **Step 2: Run `npx vitest run tests/address.test.ts`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement `lib/types.ts` and `detectAddress` in `lib/address.ts`.** Trim first. Order: xpub/ypub/zpub/tpub prefix → EVM `/^0x[0-9a-fA-F]{40}$/` (lowercased) → `validate()` from `bitcoin-address-validation` → `new PublicKey()` (any valid 32-byte base58; PDAs are allowed).
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: scaffold app, shared types, address detection`

### Task 2: Seller check and device advisories

**Files:**
- Create: `data/sellers.json`, `data/advisories.json`, `lib/checks/seller.ts`, `lib/checks/advisory.ts`
- Test: `tests/seller.test.ts`, `tests/advisory.test.ts`

**Interfaces:**
- Produces: `checkSeller(seller?: string, brand?: string): CheckResult` (id `seller`), `checkAdvisory(brand?: string, model?: string): CheckResult` (id `device-advisory`), both with `chains: ['solana','bitcoin']`.
- Data shapes: `sellers.json` = `{ name: string; aliases: string[]; country: string; brands: string[]; summary: string; sourceUrl: string; reported: string }[]`. `advisories.json` = `{ brand: string; models: string[]; severity: 'red'|'yellow'; summary: string; sourceUrl: string }[]`.
- Seed data: CryptoBilis (MY/PH/ID, Ledger) and Virgin Megastore Dubai (AE, Ledger), from the CryptoBilis disclosure (Oct 2026) and Cointelegraph (Nov 18 2026). Advisory: Coldcard weak-randomness seed generation (red), Coinkite advisory/PYMNTS. Each `sourceUrl` must be a real article URL the implementer verified.

- [ ] **Step 1: Write failing tests**
```ts
expect(checkSeller(undefined).status).toBe('na')
expect(checkSeller('cryptobilis', 'Ledger').status).toBe('red')
expect(checkSeller('Virgin Megastore Dubai').status).toBe('red')
expect(checkSeller('ledger.com').status).toBe('green')        // official manufacturer stores: ledger.com, trezor.io, coinkite.com, store.coldcard.com
expect(checkSeller('some guy on telegram').status).toBe('yellow')
expect(checkAdvisory('Coldcard', 'Mk4').status).toBe('red')
expect(checkAdvisory('Ledger', 'Nano X').status).toBe('green')
expect(checkAdvisory(undefined).status).toBe('na')
```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use case-insensitive substring matching against `name` + `aliases`. A red `detail` includes the summary and "Source: {sourceUrl}". Yellow text: "We don't know this seller. Tampered devices are mostly sold through resellers, marketplaces and social media. Buying direct from the manufacturer is safest."
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: seller and device advisory checks`

### Task 3: Solana data client

**Files:**
- Create: `lib/solana/client.ts`, `tests/fixtures/solana/*.json`
- Test: `tests/solana-client.test.ts` (mocked `fetch`)

**Interfaces:**
- Produces:
  - `interface SolanaData { account: { owner: string; lamports: number } | null; signatures: { signature: string; blockTime: number | null; err: unknown }[]; reachedOldest: boolean; tokenAccounts: { pubkey: string; mint: string; delegate?: string; delegatedAmount?: string }[]; recentTxs: ParsedTx[] }`
  - `interface ParsedTx { signature: string; blockTime: number | null; feePayer: string; signers: string[]; instructions: { program: string; type: string; info: Record<string, any> }[] }` (top-level plus inner `jsonParsed` instructions, flattened)
  - `fetchSolanaData(address: string, rpcUrl: string): Promise<SolanaData>`
- Limits: page `getSignaturesForAddress` (limit 1000) up to **5 pages**. `reachedOldest = true` only when a page returns fewer than 1000. Parse only the **200 most recent** transactions (`getTransaction`, `encoding: 'jsonParsed'`, `maxSupportedTransactionVersion: 0`) via JSON-RPC batch requests of 50. Token accounts come from `getTokenAccountsByOwner` for both `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` and `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`.

- [ ] **Step 1: Write failing tests** with recorded fixtures: an unfunded address → `account === null`, empty arrays, `reachedOldest === true`; a 1000-signature page → a second page is requested; a non-2xx RPC response → the function throws `UpstreamError` (exported, with `.service = 'helius'`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with plain `fetch` JSON-RPC to `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: solana data client`

### Task 4: Solana checks

**Files:**
- Create: `lib/solana/checks.ts`, `lib/checks/common.ts`
- Test: `tests/solana-checks.test.ts`

**Interfaces:**
- Consumes: `SolanaData`, `ParsedTx` (Task 3).
- Produces (all pure, take `(address: string, data: SolanaData, now: Date, purchaseDate?: string)` where needed, return `CheckResult`):
  - `checkFreshWallet` (id `fresh-wallet`, both chains), shared logic lives in `common.ts` as `freshWalletResult(oldestTime: number | null, reachedOldest: boolean, purchaseDate?: string): CheckResult`
  - `checkDormancy` (id `dormancy`, both chains), shared as `dormancyResult(lastOutgoing: number | null, now: Date): CheckResult`
  - `checkOwnerHijack` (id `owner-hijack`, solana)
  - `checkDelegates` (id `hidden-permissions`, solana)
  - `checkTimeBomb` (id `time-bomb`, solana)
  - `checkAuthorityChanges` (id `authority-changes`, solana)
- Rules:
  - fresh-wallet: no purchaseDate → `na` ("Add your purchase date to run this check"). No history → green. Any tx with blockTime before purchaseDate (UTC start of day) → red ("This address was used before you bought the device. The seed may have been made before you got it. Do not fund it."). Oldest not reached → yellow. Otherwise green.
  - dormancy: an outgoing tx (Solana: wallet is in `signers`) within 30 days of `now` → yellow ("Activity in the last 30 days. If this wasn't you, treat it as a red flag.") Otherwise green.
  - owner-hijack: `account === null` → green ("Empty wallet: never funded"). `owner !== '11111111111111111111111111111111'` → red. Otherwise green.
  - hidden-permissions: any token account with `delegate` and `delegatedAmount !== '0'` → red, listing mint and delegate. Otherwise green.
  - time-bomb: `system` `initializeNonce` with `info.nonceAuthority === address` and `feePayer !== address` → red ("Someone else created a nonce account you control. This is the setup used in the Drift drain."). `authorizeNonce` with `info.newAuthorized === address` and `info.nonceAuthority !== address` → red. An `initializeNonce` paid by the wallet itself → yellow ("You have a durable nonce account. Only keep it if you set it up."). Otherwise green, with detail noting only the latest 200 transactions were checked.
  - authority-changes: `spl-token` `setAuthority` with `info.authority === address` (or `multisigAuthority`) and `info.newAuthority !== address` → red. `stake` `authorize` with `info.authority === address` and `info.newAuthority !== address` → red. Otherwise green.

- [ ] **Step 1: Write failing tests**, one fixture-driven test per rule branch above, including: `purchaseDate` with a tx one day earlier → red; `reachedOldest:false` with no early tx → yellow; `account:null` → owner-hijack green; owner = Token program → red; nonce initialized by a different fee payer → red; self-paid nonce → yellow.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: solana threat checks`

### Task 5: Bitcoin client and checks

**Files:**
- Create: `lib/bitcoin/client.ts`, `lib/bitcoin/checks.ts`, `tests/fixtures/bitcoin/*.json`
- Test: `tests/bitcoin.test.ts`

**Interfaces:**
- Consumes: `freshWalletResult`, `dormancyResult` (Task 4), `UpstreamError` (Task 3).
- Produces:
  - `interface BitcoinData { txCount: number; oldestTime: number | null; reachedOldest: boolean; lastOutgoingTime: number | null }`
  - `fetchBitcoinData(address: string, base = 'https://mempool.space/api'): Promise<BitcoinData>`. `GET /address/:a` for `chain_stats.tx_count`, then page `GET /address/:a/txs/chain[/:last_seen_txid]` (25 per page) up to **20 pages**. Outgoing = any `vin[].prevout.scriptpubkey_address === address`. Non-2xx → `UpstreamError` with service `mempool`.
  - `bitcoinChecks(address: string, data: BitcoinData, now: Date, purchaseDate?: string): CheckResult[]` returns fresh-wallet and dormancy, plus `na` results for time-bomb, owner-hijack, hidden-permissions and authority-changes ("Solana-only check").
- [ ] **Step 1: Write failing tests**: `tx_count: 0` → green empty; a tx before purchaseDate → red; more than 500 txs → yellow (oldest not reached); a spend 3 days ago → dormancy yellow; a 429 response → throws `UpstreamError`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: bitcoin client and checks`

### Task 5b: EVM client and checks (Ethereum, Base, BNB, Arbitrum)

**Files:**
- Create: `lib/evm/chains.ts`, `lib/evm/client.ts`, `lib/evm/checks.ts`, `tests/fixtures/evm/*.json`
- Test: `tests/evm.test.ts`

**Interfaces:**
- Consumes: `freshWalletResult`, `dormancyResult` (Task 4), `UpstreamError` (Task 3).
- Produces:
  - `EVM_CHAINS: { id: number; name: string; rpc: string; explorer: string }[]` (the four chains in Global Constraints; explorers `etherscan.io`, `basescan.org`, `bscscan.com`, `arbiscan.io`).
  - `interface EvmChainData { chainId: number; txCount: number; oldestTime: number | null; reachedOldest: boolean; lastOutgoingTime: number | null; code: string }`
  - `fetchEvmData(address: string): Promise<EvmChainData[]>`, one per chain, fetched in parallel. History: `module=account&action=txlist&sort=asc&page=1&offset=100` gives the oldest; a second `sort=desc` call gives the latest outgoing (`from === address`). `reachedOldest` is always true with an ascending sort. Code: JSON-RPC `eth_getCode(address,'latest')`. A failing chain becomes an `UpstreamError` with service `evm:{chainId}`.
  - `evmChecks(address: string, data: EvmChainData[], now: Date, purchaseDate?: string): CheckResult[]` returns:
    - fresh-wallet and dormancy, using the earliest oldestTime and the latest outgoing time across all chains; detail names the chain.
    - `id: 'delegation'` (EVM only): any chain where `code` starts with `0xef0100` → red ("This wallet has been delegated to a smart contract (EIP-7702) on {chain}. Drainers use this to take everything. If you didn't do this, move your funds."). Other non-empty code → yellow ("This address is a contract, not a normal wallet."). Otherwise green.
    - `id: 'approvals'` → yellow with a link: "Check and revoke token approvals at https://revoke.cash/address/{address}". v1 doesn't compute approvals itself.
    - `na` for the Solana-only checks.
- [ ] **Step 1: Write failing tests**: a code of `0xef0100` + 40 hex on Base → delegation red naming Base; a first tx on BNB before purchaseDate → fresh-wallet red naming BNB Chain; all chains empty → fresh-wallet green; one chain throwing → its checks become `error`, not green.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: evm multichain client and checks`

### Task 6: Scan orchestrator, grading, and `/api/scan`

**Files:**
- Create: `lib/scan.ts`, `lib/ratelimit.ts`, `app/api/scan/route.ts`
- Test: `tests/scan.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `interface Report { chain: Chain; address: string; overall: Exclude<Status,'na'|'error'>; checks: CheckResult[]; scannedAt: string }`
  - `overallGrade(checks: CheckResult[]): 'red'|'yellow'|'green'`: any red → red; any yellow or error → yellow; else green.
  - `runScan(input: ScanInput, deps?: { solana?: typeof fetchSolanaData; bitcoin?: typeof fetchBitcoinData; evm?: typeof fetchEvmData; now?: Date }): Promise<Report>`. Always includes seller and advisory. An `UpstreamError` turns every chain check into `{ status: 'error', detail: "Couldn't check right now. Try again in a minute." }`.
  - `POST /api/scan` body `ScanInput` (address raw) → 200 `Report` | 400 `{ error: reason }` | 429 `{ error: 'Too many scans. Try again in an hour.' }`. Rate limit: `@upstash/ratelimit` sliding window of 20 per hour, keyed by `x-forwarded-for`.
- [ ] **Step 1: Write failing tests**: `overallGrade` table (red wins; error → yellow; all green/na → green); a stubbed Solana throwing `UpstreamError` → overall is not green; an invalid address returns 400 without calling deps.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: scan orchestrator and API`

### Task 7: Pages (home, report, rescue)

**Files:**
- Create: `app/layout.tsx` (banner), `app/page.tsx` (form: address, purchase date, device brand/model select, "where did you buy it?"), `app/report/page.tsx` (reads query params, calls `runScan` server-side, renders), `app/rescue/page.tsx`, `components/CheckCard.tsx`
- Test: `tests/copy.test.ts`

**Interfaces:**
- Consumes: `runScan`, `Report`.
- Report URL: `/report?chain=…&address=…&purchaseDate=…&brand=…&model=…&seller=…` so it's shareable. Big overall grade on top; red heading "Red flags found: do not put more money in this wallet" with a link to `/rescue`; yellow "Check these before you fund"; green exactly "No red flags found." plus the device disclaimer (Global Constraints).
- Rescue page copy, in order: 1. Stop sending anything to this wallet. 2. Buy a new device directly from the manufacturer's own website. 3. Set it up yourself and write down the new seed. Never use a seed that came in the box. 4. Move your funds to the new wallet yourself. 5. Report the seller to the manufacturer and local police. Then: "We will never ask for your seed phrase or private key."
- Mobile-first layout: Michael tests on his phone.
- [ ] **Step 1: Write failing test**: render each page's text and assert the banner string is present, the word "safe" never appears next to "wallet" (`/\bsafe\b/i` must not match any report-copy constant), and the exact green copy is present.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests and `npm run build`.** Expected: PASS, build succeeds.
- [ ] **Step 5: Commit** `feat: home, report and rescue pages`

### Task 8: Watches and Telegram linking

**Files:**
- Create: `lib/store.ts`, `lib/telegram.ts`, `app/api/watch/route.ts`, `app/api/telegram/route.ts`, plus a "Watch this wallet (canary)" button on the report page
- Test: `tests/watch.test.ts` (Redis and fetch mocked)

**Interfaces:**
- Produces:
  - `interface Watch { id: string; chain: Chain; address: string; chatId?: number; createdAt: string; lastTxCount?: number }`
  - `store.createWatch(chain, address): Promise<Watch>`, `store.linkChat(id, chatId): Promise<Watch | null>`, `store.watchesForAddress(chain, address): Promise<Watch[]>`, `store.bitcoinWatches(): Promise<Watch[]>`, `store.solanaAddresses(): Promise<string[]>`, `store.setLastTxCount(id, n)`
  - Keys: `watch:{id}` (JSON), set `addr:{chain}:{address}`, set `chain:{chain}:watches`. `id` = `crypto.randomUUID()`.
  - `sendTelegram(chatId: number, text: string): Promise<void>`
  - `POST /api/watch {chain,address}` → `{ id, telegramLink: 'https://t.me/${TELEGRAM_BOT_USERNAME}?start=${id}' }`, rate limited like the scan endpoint.
  - `POST /api/telegram`: rejects with 401 unless the `x-telegram-bot-api-secret-token` header equals `TELEGRAM_WEBHOOK_SECRET`. On `/start {id}`, calls `linkChat` and replies "✅ Canary on. I'll message you the moment {short address} changes." An unknown id gets the reply "That link expired. Make a new one on the site." For Solana watches, calls `syncHeliusAddresses()` (Task 9).
- [ ] **Step 1: Write failing tests**: a bad secret → 401; `/start` with a valid id links the chat and sends the confirmation; an unknown id sends the expiry message.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: canary watches and telegram linking`

### Task 9: Alerts (Helius webhook and Bitcoin cron)

**Files:**
- Create: `lib/helius-sync.ts`, `app/api/helius/route.ts`, `app/api/cron/btc/route.ts`, `vercel.json` (`{"crons":[{"path":"/api/cron/btc","schedule":"*/5 * * * *"}]}`)
- Test: `tests/alerts.test.ts`

**Interfaces:**
- Consumes: `store`, `sendTelegram`, `fetchBitcoinData`.
- Produces:
  - `syncHeliusAddresses(): Promise<void>` → `PUT https://api.helius.xyz/v0/webhooks/${HELIUS_WEBHOOK_ID}?api-key=…` with `{ webhookURL: '${PUBLIC_BASE_URL}/api/helius', webhookType: 'raw', transactionTypes: ['ANY'], accountAddresses: await store.solanaAddresses(), authHeader: HELIUS_WEBHOOK_SECRET }`.
  - `POST /api/helius`: 401 unless `authorization` equals `HELIUS_WEBHOOK_SECRET`. For each tx in the body array, collect the account keys that match watched addresses and send each linked chat: "🚨 Something just happened on your watched Solana wallet {short}. If this wasn't you, don't send anything and follow these steps: ${PUBLIC_BASE_URL}/rescue". The tx signature links to `https://solscan.io/tx/{sig}`.
  - `GET /api/cron/btc` (also handles EVM watches; summed `txCount` across the four chains): 401 unless `authorization === 'Bearer ' + CRON_SECRET`. For each linked Bitcoin or EVM watch, `txCount > lastTxCount` → send the same alert (Bitcoin wording, link `https://mempool.space/address/{a}`), then store the new count. The first run only stores the count. A per-watch `UpstreamError` is skipped and logged; one failure never stops the loop.
- [ ] **Step 1: Write failing tests**: wrong auth → 401 on both routes; a Helius payload touching a watched address sends one message per linked chat; a cron run with an increased count sends and updates; the first run sends nothing; one watch throwing doesn't stop the others.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: solana webhook and bitcoin cron alerts`

### Task 10: Ship it (Michael + Claude)

Michael's steps go to him as links plus short steps. Claude does the rest.

- [ ] **Michael:** create the GitHub repo `NottoSkr/wallet-threat-scanner` (or Claude pushes it once access is granted).
- [ ] **Michael:** create the Telegram bot with @BotFather (`/newbot`) and send Claude the bot username. The token goes straight into Vercel env vars, never into the chat.
- [ ] **Michael:** import the repo into Vercel, add the Upstash Redis integration from the Vercel Marketplace, and add the env vars from Global Constraints.
- [ ] **Michael:** create a free Blockscout API key at dev.blockscout.com and put it in `BLOCKSCOUT_API_KEY`.
- [ ] **Michael:** in the Helius dashboard, create one raw webhook pointing to `${PUBLIC_BASE_URL}/api/helius` and put its id in `HELIUS_WEBHOOK_ID`.
- [ ] **Claude:** register the Telegram webhook (`setWebhook` with `secret_token`). Run a smoke test: scan a known-clean Solana address, a known-used Bitcoin address with a recent purchase date (expect red), and an xpub (expect a rejection). Link Telegram on a test watch and confirm the confirmation message arrives.
- [ ] **Claude:** send the live link plus a short "what to check" list for the auditor friend's review before the public launch.
