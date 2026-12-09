# ONE WORLD — Live Economy, Creator Economy & Rewards Roadmap

**Target:** January 2027 public playable launch, followed by safe weekly expansion.  
**Principle:** Build a world people want to return to. Do not promise financial returns or real-money withdrawals.

## Product direction

ONE WORLD is a realistic Nigerian open-world life simulation. Its economy should make ordinary play meaningful: work, serve customers, operate small businesses, travel, shop, build reputation, and create community events.

The design is inspired by public conversations about virtual-world economies, but must remain original to ONE WORLD. Do not copy another product's protected assets, code, branding, or exact mechanics.

## Phase 1 — January playable economy (offline-first)

Ship only after it is stable and integrated with the existing save/gameplay systems.

- **Player wallet:** show an in-game balance and a clear transaction history.
- **Earn:** pay in-game currency for completed, validated jobs and missions (for example delivery, driving, shop shifts, and service tasks).
- **Spend:** food, transport fares, basic clothing, repairs, and selected shop goods.
- **Progression:** reputation and unlocks come from play, not purchasing power.
- **Save integrity:** persist wallet and transaction records with the existing player save; add migration tests and recovery handling.
- **Economy controls:** keep rewards and prices in data/configuration, with sensible caps and cooldowns.
- **No cash-out in launch:** no deposits, withdrawals, peer-to-peer cash transfers, crypto, tradable cash-equivalent tokens, or claims that in-game currency has real-world value.

### Launch acceptance checks

- A player can earn, spend, leave, reload, and see the correct balance.
- Repeated requests, reloads, and interrupted saves cannot duplicate rewards or purchases.
- Invalid, negative, NaN, or out-of-range amounts are rejected.
- Mission/job rewards are granted server-side only if a trusted backend is introduced; until then, clearly label the wallet as local/offline game currency and do not imply it is secure or redeemable.
- Existing movement, physics, character control, missions, and save data continue to work.
- Automated tests cover wallet math, transaction idempotency, save migration, and failure recovery.

## Phase 2 — Creator and community economy

Build after the public playable loop is stable.

- Player-created events: meetups, driving challenges, football/street competitions, fashion showcases, and market days.
- Creator profiles and shareable event cards with clear attribution and moderation.
- Community challenges with cosmetic/reputation rewards that do not create pay-to-win advantages.
- A simple creator submission and review workflow before user-generated content becomes public.
- Report, block, moderation, and age-appropriate safety controls.

## Phase 3 — Sponsored real-world rewards (pilot only)

This is a separate, opt-in programme and requires real partners.

- Start with sponsor-funded vouchers or discounts from verified merchants; do not convert ordinary game currency into cash.
- Clearly disclose sponsor, eligibility, limits, expiry, geographic restrictions, and redemption terms.
- Verify claims and prevent duplicate redemption, botting, collusion, account resale, and chargeback abuse.
- Keep sponsor reward inventory and budget ring-fenced; never promise rewards that are not funded.
- Get Nigerian legal, tax, consumer-protection, privacy, and payment-provider review before launch.
- Do not launch cash withdrawals or stored-value functionality until qualified counsel and a licensed provider confirm the required structure and approvals.

## Viral growth loop

1. A player experiences a memorable Lagos moment.
2. The player records or shares a short clip/event card.
3. Friends join a time-limited community challenge.
4. Players earn non-cash in-game recognition and cosmetic rewards.
5. The best community moments become featured events, with creator consent and moderation.

Do not use spam invitations, misleading earnings claims, fake scarcity, or manipulative reward mechanics.

## Technical implementation rules

- Inspect and extend existing wallet, save, mission, and UI systems; do not create a parallel player state.
- Keep economy logic isolated behind a small service/API and configuration.
- Use integer minor units for currency arithmetic; never floating-point money.
- Every transaction needs a unique ID, reason, timestamp, and direction.
- Make reward and purchase operations idempotent.
- Add feature flags so unfinished systems can remain disabled without affecting the game.
- No blockchain, payment integration, paid cloud service, subscription, or new recurring cost for the January MVP.
- Preserve existing art direction: realistic African characters and environments; no cartoon/anime downgrade.
- Optimize for the project's current low-end desktop target and test actual frame time.

## Priority order

1. Preserve the current game and finish the character / playable Lagos loop.
2. Validate save persistence and core stability.
3. Add the small offline in-game wallet and one complete earn/spend loop.
4. Add shareable community challenges and creator attribution.
5. Explore sponsor-funded rewards only after partner and compliance review.

## Release gate

A feature is not launch-ready merely because it renders. It must pass build, relevant automated tests, manual gameplay validation, save/reload checks, and a regression check of existing controls and gameplay. If it fails, keep the feature disabled and ship the stable game instead.
