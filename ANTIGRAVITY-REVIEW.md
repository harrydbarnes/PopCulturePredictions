# PopCulture 2027 | Independent pre-launch review

Please review harrydbarnes/PopCulturePredictions on codex/2027-launch-readiness against e1de7367a65aec05bb2cdfc81f17409e37dd833e. Record the exact head you inspect and check whether main has moved. Review only. Do not edit, merge, deploy, send invites or touch production data. Use local emulators and disposable test accounts.

Give Harry an independent launch verdict, then write a self-contained prompt for Codex to address the remaining findings. Check the code and reproduce issues independently. Treat this handover as a set of claims to verify.

## Decisions to preserve

- Offer the same picks by default on joining or creating another league, with a fresh start available. Copies are independent. Continuous synchronisation is deferred.
- Lock at midnight UTC on 1 January 2027. Late entrants can add picks with the league penalty applied once. Existing players need a host unlock or live refunded credits. Keep vetoes open on scored picks through 5 January UTC. A final majority is permanent.
- Use Receipt as the tab label. Preserve the branding, four short intro slides, animated vote, ink stamp and anonymous account recovery. Lone Wolf is +1 for a completely unique hit.

## Inspect each change from a player's perspective

1. In App.jsx and leagueStore.js, start anonymously, stage locally, reload, create a league, share as host, then open an invite as another player. Refresh before joining, restore an account, change code, dismiss, try an invalid code and return as an existing member. Watch for a Welcome flash or stale data on a slow league switch. Check last league, active replacement and post-lock routing. Verify copy defaults, opt-out, the 12-credit cap and clean metadata. Force the copy write to fail after membership succeeds. Can the player retry without losing or duplicating picks?
2. In PredictionBuilder.jsx, verify draft and edit retention across tabs, reloads, rejected writes and league changes. Try every tier, a full slip and Print my receipt. Check that unused credits are never presented as a veto refund. Compare My Picks and League Feed filters, scoring and honour prompts in Outcomes.jsx and LeagueBoard.jsx. Check awards including ties, zero scores and no results.
3. Compare scoring.js, leagueStore.js and firestore.rules. Test 1, 2, 3, 4, 5 and 10 players, concurrent final votes, withdrawal before majority, early scoring, membership changes, legacy votes without timestamps and finality after replacement. Check exact UTC boundaries on 1 and 6 January, 1 December and 1 January 2028. Test one refunded credit plus four unused, multiple staggered vetoes, pre-lock spending, a three-credit replacement, replacement of a replacement and expiry with the screen open. Reconcile the client calculation against immutable refundUses writes. Check rule access limits and replay protection.
4. The general 12-credit limit is still calculated by the client. Test two simultaneous ordinary submissions from separate devices. Assess whether a server-side budget ledger is needed before launch. Verify enforceability of joinedAt, lockedInEarly and the penalty, including leave/rejoin, host unlock, recovery and partial writes. Test host and member recovery with a pre-existing target profile, interrupted migration, unchanged join date, no stale membership, no unrelated UID changes and no duplicate votes or reactions. Historical voter and reaction IDs are not migrated by this patch.
5. In ReceiptShareCard.jsx and Printer.jsx check long receipts, themes, avatar changes, private codes off by default, explicit opt-in and cached file invalidation across leagues. Exercise cancellation, loss of user activation, retry, failed rendering, file sharing unavailable, text copy, PNG, print and replay. Check the 1200×630 social preview in index.html. Inspect 320, 360, 390, 412, 430 and desktop widths with long names, keyboard, larger text and reduced motion.

## Evidence and outstanding checks

Run npm ci, npm run build, npm run lint and npm test. With Firebase CLI and Java installed, run `firebase emulators:exec --only firestore --project demo-pc "npm run test:rules"` on local port 8117. Review tests/rules.mjs for simulated date substitutions. Add proposed cases for anything uncovered in your response.

Codex observed a successful build with a chunk size warning, clean lint, seven passing Node tests and both open and locked emulator suites passing. A separate local Chromium walkthrough used simulated identities and Firestore Emulator for staging six Bold picks, host creation, copying, PNG download, scoring, refreshing an invite, joining and vetoing a scored pick. Width checks used local demo data. The browser walkthrough is not a committed regression suite. Do not infer real Safari, Android or WhatsApp results from Chromium.

Production rules have not been published. Require an authenticated operator to verify the Firebase target and publish only firestore:rules before the frontend goes live. Check compatibility with the previous client. After deployment Harry still needs real iPhone Safari and Android Chrome checks from a WhatsApp invite through join, scoring and sharing a legible private PNG, plus the live WhatsApp link preview. Separate these from local results.

## Response requested

Return ship, ship with conditions or hold. Lead with blockers. For each issue give priority, file and line, reproduction, expected and observed behaviour, player impact, smallest safe fix and regression test. Distinguish verified defects from hypotheses, untested cases and optional polish. Identify any omissions from Batches 1 to 3. Keep linked leagues and optional catch-up links, ranking changes and recap enhancements separate from launch fixes. Finish with one copyable Codex prompt in dependency order, including approved decisions, exact paths, tests, acceptance criteria and release gates. Do not assume permission to publish.
