# Session 02: small follow-ups

- **Dates:** 3 Dec 2026, 7:57 pm, to 11 Dec 2026, 12:36 pm (US Central). Same chat as session 01, continued after a break.
- **People:** Matt (owner) and Claude (Opus 5.5).
- **Result:** a clear "no audio" state for birds with no recordings (Puerto Rican Amazon); no more auto-skip loop when xeno-canto blocks a network.

> Same format as session 01: Matt's prompts are word for word, and Claude's replies are in full as sent in the chat. Secrets are redacted, and raw tool output is left out.

## Timeline

### 1. Deck link (Dec 3, 7:57 pm)
> Can url set deck to PR?

**Claude:**

Yes. Adding `?deck=puerto-rico` to the end of the link opens the Puerto Rico deck: https://rockfish4130.github.io/liz-chirp/?deck=puerto-rico

I opened that exact link on the live site earlier today and it loaded the Puerto Rico deck. Nothing about deck links has changed since.

- **Bookmarking:** the deck sticks. After you open that link once, the plain link opens Puerto Rico again on that device until you switch decks in Settings.
- **Sharing:** anyone you send the link to lands straight in Puerto Rico, with its own defaults (Both sound types, Any time, Puerto Rico recordings).
- **Admin page:** the same works there, at https://rockfish4130.github.io/liz-chirp/admin.html?deck=puerto-rico

### 2. Puerto Rican Amazon is silent (Dec 4, 11:18 am)
> Does Puerto Rican Amazon species, does it have audio associated with it? When it shows up as an alternate possible answer on the quiz, and I click on it, no audio loads, but no error message is thrown.

**Claude (before starting):**

Short answer: no, Puerto Rican Amazon has no audio. xeno-canto withholds recordings of this endangered species, so the download got none. The app should tell you that instead of going silent. I'll check what happens on a tap and fix it.

**Claude:**

Right: Puerto Rican Amazon has no recordings at all. The download found zero, because xeno-canto keeps recordings of endangered species hidden to protect them. So it can only appear as a wrong answer, never as the mystery bird.

The app wasn't making that clear. Tapping it only added a small grey line under the details, and whatever clip was already playing kept going, so it looked like audio that never loaded. That's fixed:

- **Before you tap:** its tile says "no audio" in the corner instead of "▶ listen."
- **When you tap it:** any clip that's playing stops, the time readout says "No recording available for Puerto Rican Amazon," and a notice explains why there's no audio.
- **Its description still shows,** so you can read what its call sounds like ("a loud, harsh wee-uh," from eBird).

I tested it by finding a flashcard that included the Amazon, tapping another bird and then the Amazon. Playback stopped and the message appeared, and tapping back to the other bird played its clip normally. The same handling applies to any bird that ends up with no recordings.

While doing this I also found and fixed a bug in the automatic download. When one push contained several commits, it only checked the last one for bird-list changes, so an edit could slip by without a fresh download. It now checks the whole push. Neither deck's recordings changed today.

Commit: [`1ac6b74`](https://github.com/rockfish4130/liz-chirp/commit/1ac6b74)
Commit: [`4ef741c`](https://github.com/rockfish4130/liz-chirp/commit/4ef741c)

### 3. "Could not load this clip. Skipping…" loop (Dec 11, 12:36 pm)
> "Could not load this clip. Skipping…"
>
>
> I wonder if Zeno Canto is rate limiting or doing something, because occasionally I'll start the app and I just get into a loop of could not load this clip, skipping. And then, of course, it auto skips. And then the next one can't load and it just loops continuously. So I wonder if we should not skip automatically. Secondly, is anything known about Zeno Canto rate limiting or something else?

**Claude:**

Your hunch is right: xeno-canto is blocking your network. I checked from your computer's browser just now. Not only do the clips fail, but every xeno-canto page, including the home page, returns "Access Denied" with an error code. So it isn't a problem with particular recordings or with the app; xeno-canto is refusing everything from your connection for now.

**What's known about their limits:** not much is published. Their old API docs mention a limit of one request per second. When I read the current API page on Dec 2, it said they had dropped the strict rate limit, and that since November 2026 requests without a browser-style identification get blocked by their bot protection. Nothing explains a site-wide block like this one or how long it lasts, so I can't say for sure what triggered it.

**The auto-skip made it worse.** Each failed clip moved to the next bird after 1.5 seconds and immediately requested another clip. Against a block, that becomes a steady stream of requests that looks like a bot and may keep the block going. That's fixed and live:

- **No more auto-skip.** A failed clip shows a notice with **Try again** and **Skip to another bird**, and nothing else happens until you choose.
- **After two failures in a row,** the notice says xeno-canto may be down or blocking your network, suggests waiting a few minutes, and links to xeno-canto so you can check.
- **Fewer requests overall:** clips now download only when they're played, not as soon as a card appears.

**What to do now:**
- **Wait it out.** Open xeno-canto.org in your browser; while it shows "Access Denied," the block is still on.
- **Try another network** if you want to use the app meanwhile. A phone on cellular data (Wi-Fi off) will usually work, since it has a different address.
- **If it lasts more than a day,** use the contact link on xeno-canto's site with the error code from the Access Denied page, and explain it's a small personal flashcard app that plays their recordings with credit.

If this keeps happening, the lasting fix would be to host copies of the clips ourselves, so playback doesn't depend on xeno-canto at all. Most recordings are licensed for non-commercial reuse with credit, so that's allowed, but it means storing a few hundred megabytes somewhere other than the repo. I'd only do it if the blocks recur.

Commit: [`54004f2`](https://github.com/rockfish4130/liz-chirp/commit/54004f2)

### 4. The VPN (Dec 11, 12:39–12:40 pm)
> maybe just because of VPN?

**Claude:**

A VPN would explain it well. VPN addresses are shared by many users, and bot-protection systems often block them outright or after the shared traffic trips a limit. That matches what I saw: xeno-canto refused every page from your connection, not just the clips. To check, turn the VPN off (or switch to a different VPN server) and reload xeno-canto.org. If the "Access Denied" page goes away, that's the cause. Most VPN apps can also leave certain sites or apps outside the VPN, so xeno-canto could bypass it.

The no-auto-skip fix finished pushing and its deploy ran. A failed clip now shows **Try again** and **Skip to another bird** instead of looping.

I've stopped there, as you asked. The build log entry for this exchange doesn't mention the VPN yet, so it still blames your network in general. Want me to add the VPN explanation to that entry and to the troubleshooting doc?

> yes, works fine off of VPN.

**Claude:**

Good, that settles it: the VPN was the cause. xeno-canto blocks that VPN's addresses, and nothing is wrong with the app or your normal connection.

I've added it in three places:
- **In the app:** after two failed clips in a row, the notice now says that if you're on a VPN, turn it off or switch servers, because xeno-canto often blocks VPN addresses.
- **Troubleshooting doc:** a VPN is listed as the most common cause of "Access Denied," with the fixes: turn it off, switch servers, or leave xeno-canto outside the VPN.
- **Build log:** this exchange, so the record ends with the real cause.

If you want to keep the VPN on while using the app, most VPN apps have a setting (often called split tunneling, or excluded sites/apps) that lets xeno-canto.org go around the VPN.

Commit: [`329c2a2`](https://github.com/rockfish4130/liz-chirp/commit/329c2a2)
