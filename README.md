# Cold Wallet Check

Free, read-only scanner for cold wallets in the age of tampered hardware wallets.
Paste a Solana, Bitcoin or EVM (Ethereum / Base / BNB Chain / Arbitrum) address and get a red / yellow / green report:

- **Pre-made seed check:** was the address used before you bought the device?
- **Seller check:** sellers with reported tampering cases (`data/sellers.json`, keep it updated)
- **Device advisories:** `data/advisories.json`
- **Solana:** durable-nonce "time bombs" (Drift pattern), owner hijack (`assign`), token delegates, authority changes
- **EVM:** EIP-7702 delegation takeovers, approvals pointer to revoke.cash
- **Canary alerts:** Telegram ping when a watched wallet moves (Helius webhook for Solana, 5-minute cron for Bitcoin/EVM)

It never asks for a seed phrase, never connects a wallet, never signs anything.

## Dev
```
npm install
npx vitest run      # tests
npm run dev
```

## Deploy checklist
See `.env.example`. After deploying:
1. Telegram webhook: `https://api.telegram.org/bot<TOKEN>/setWebhook?url=<PUBLIC_BASE_URL>/api/telegram&secret_token=<TELEGRAM_WEBHOOK_SECRET>`
2. Helius: create one **raw** webhook (any address to start), set its ID in `HELIUS_WEBHOOK_ID`. The app rewrites its address list whenever someone links a Solana wallet.
3. The cron in `vercel.json` runs every 5 minutes (Vercel Pro).

Design: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.

## License
Free to read, use, and share for **noncommercial** purposes under the [PolyForm Noncommercial License 1.0.0](LICENSE.md).
Want to use it commercially (in a paid product or service)? Reach out for a commercial license: nottoskr@proton.me
