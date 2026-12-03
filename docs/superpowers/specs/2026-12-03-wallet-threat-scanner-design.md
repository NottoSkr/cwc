# Wallet Threat Scanner — Design (v1)

*Working name. Date: 2026-12-03. Owner: Michael (Clovista).*

## Why this exists
AI hasn't broken wallet cryptography, but it has made attacks faster and found weak spots around it (2026: Coldcard weak-randomness drain, Drift durable-nonce drain). The fastest-growing threat to cold-wallet holders is **tampered hardware wallets**: devices bought from resellers or stores that already leak or come with the seed (CryptoBilis in SE Asia, resellers in Europe, Virgin Megastore in Dubai). Genuine Check can't catch some of them, and buyers can't open the device to check.

The scanner protects people at the moment that matters: **before they put real money on a new cold wallet**, and while it sits there.

## Who it's for
- **Main audience:** holders overseas where the attacks are happening (UAE, SE Asia, Europe/UK, India), often with large cold-wallet balances.
- **Launch audience:** Michael's US crowd via KY Crypto Degen + GB content.
- **Early access / push:** Dweet (India) and Michael's friend in England, who does audits at Phage. The friend reviews the checks before public launch (he's named only if he and his employer agree).

## Goals (v1)
1. Paste a wallet address → get a clear report with a red / yellow / green grade per check.
2. **Chains: Solana, Bitcoin, and EVM (Ethereum, Base, BNB Chain, Arbitrum)**, all in v1 (Michael's decision). A tampered device leaks the seed, and the seed unlocks every chain, so coverage matters. One `0x` address is scanned on all four EVM chains. EVM adds a delegation check (EIP-7702 drainers) and links to revoke.cash for token approvals.
3. Checks (✅ = all chains, ◎ = Solana only, EVM-only checks listed in item 2):
   - ✅ **Seller check:** user picks device brand + where they bought it; flag sellers/stores with reported tampering cases (a list Michael/Claude keep updated from news).
   - ✅ **Fresh-wallet check:** a brand-new device should give an address with no history. Activity from before the purchase date = likely pre-made seed → red.
   - ✅ **Dormancy check:** unexpected outgoing activity on a wallet meant to be cold.
   - ✅ **Device advisory:** known published issues for the chosen device/firmware (e.g. Coldcard weak-randomness firmware).
   - ◎ **Time-bomb check:** durable nonce accounts with the wallet as authority (someone may hold a pre-signed transaction).
   - ◎ **Owner-hijack check:** wallet's account owner is no longer the System Program.
   - ◎ **Hidden-permission check:** token delegates, changed token-account or stake authorities.
   - The report says plainly which checks apply to the chain scanned.
   - Bitcoin v1 scans a single address the user pastes. Full-wallet scanning (xpub) comes later, since an xpub exposes every address and that's a privacy ask.
4. **Canary mode:** user adds a wallet (ideally funded with a small test amount first) and links Telegram. Any movement or permission change → instant Telegram alert.
5. **Red flag → rescue checklist:** stop funding, buy a new device direct from the manufacturer, fresh seed, move funds yourself, report the seller.
6. A shareable report page (people screenshot and post it).

## Non-goals (v1)
- No "connect wallet", no signing, no moving funds, no custody. Read-only, public data only.
- No one-tap rescue (later, after a real audit).
- No Arabic or other languages (add if overseas traffic shows up).
- No payments yet: canary alerts are free during beta; the paid tier comes after there are real users.

## Anti-goals (would be a failure even if it works)
- **A false "you're safe."** The app never says "safe"; it says "no red flags found" plus what it *can't* check (the device hardware itself).
- **Ever asking for a seed phrase or private key.** Fake companion apps that ask for seeds are part of these scams, so the site says loudly that it never will.
- Looking like a scam itself: no hype, no token, no "connect to scan."

## Constraints
- Michael is new to coding and mostly on his phone; Claude writes the code, and Michael's steps come as tap-able links + short steps.
- Runs on his existing Vercel account + Helius RPC/webhooks; stay within free/low tiers.
- Solana data via Helius (reads + webhooks). Bitcoin data needs a separate free source, since Helius is Solana-only (e.g. a public Bitcoin block-explorer API), and Bitcoin alerts may need polling instead of webhooks.

## Approaches considered
1. **Own website + Telegram alerts (chosen).** A standalone site on Vercel, Helius for reads and webhooks, a Telegram bot for canary alerts. Most work, but it builds its own trust and brand, gives a shareable report page, and Telegram reaches the UAE, India and SE Asia.
2. **Telegram bot only.** Fastest, but it looks less legit for a security product, has no page to review or share, and is harder to charge for.
3. **Feature inside Sell?** Reuses code and users, but mixes security into a trading app, and Sell? is mid-hackathon.

## Left to the builder
- Which Bitcoin data API to use and how often to poll for Bitcoin canary alerts (within Vercel plan limits).
- Framework (Next.js on Vercel, to match his other apps), the small database for watched wallets + Telegram chat IDs, and the exact Helius endpoints and webhook setup.
- The grading thresholds per check, plus the wording of the report and rescue checklist (reviewed by the auditor friend before launch).
- Name and domain (Michael decides; the site can live on a free vercel.app URL until then).

## v2 idea: Check Before You Sign (after v1 has users)
Keep it simple:
- Paste a transaction (or forward it to the Telegram bot) **before** you sign it.
- You get one line in plain English ("This gives control of your USDC to 7xKq…") and one grade: 🟢 / 🟡 / 🔴.
- Red flags reuse the scanner's checks: handing over control, time-bomb nonce setups, EIP-7702 takeovers, unlimited approvals.
- Still never touches keys, never signs anything.
