// Notes for designs 8–26. Our own words and diagrams; links checked 2026-12-19.
// Numbers marked "example" are interview assumptions, not real company figures.
const MORE = {
  8: {
    concept: `<p>A <b>message queue</b> sits between the service that has work and the workers that do it. The producer drops a message and moves on; workers take messages when they're ready.</p>
<ul><li>A worker <b>acks</b> a message when it's done. No ack in time → the queue gives it to another worker.</li>
<li>That means delivery is <b>at least once</b>: a message can arrive twice.</li>
<li>Messages that keep failing go to a <b>dead-letter queue</b> for a human to look at.</li></ul>
<p class="analogy">The order rail in a restaurant kitchen. Waiters clip orders on; cooks take them at their own pace. A rush doesn't crash the kitchen; the rail just gets longer.</p>`,
    requirements: {
      functional: ["Other services trigger notifications (order shipped, OTP, likes)", "Push, SMS and email channels", "Respect user preferences and quiet hours", "Scheduled and bulk campaigns"],
      nonfunctional: ["Reliable: important messages (OTPs) must arrive", "Fast for urgent ones (example: OTP in under 5 s)", "Handles bursts (example: 1M marketing messages in a minute)", "Never spam a user"],
    },
    api: `POST /notifications
  { "user_id": 42, "type": "order_shipped", "channel": "push",
    "data": {...}, "priority": "high",
    "idempotency_key": "order-981-shipped" }   → 202 Accepted`,
    data: `preferences(user_id, channel, opted_in, quiet_hours)
templates(type, channel, body)
notifications(id, user_id, idempotency_key UNIQUE, status, sent_at)`,
    diagram: `flowchart TD
  S[Other services] --> API[Notification API]
  API -->|prefs + template| P[(Prefs DB)]
  API --> HQ[[High-priority queue]]
  API --> LQ[[Bulk queue]]
  HQ --> W[Channel workers]
  LQ --> W
  W --> PR[Push / SMS / Email providers]
  W -->|status| N[(Notifications DB)]
  W -.keeps failing.-> DLQ[[Dead-letter queue]]`,
    deepdives: [
      ["Why separate queues?", "A 1M-message marketing blast must never delay an OTP. Separate <b>priority queues</b> (or separate worker pools) keep urgent messages fast."],
      ["Retries", "Providers fail. Retry with <b>exponential backoff + jitter</b>, cap the attempts, then send to the dead-letter queue. Have a second provider ready for failover."],
      ["Don't annoy people", "Rate-limit per user (example: max 3 marketing pushes a day), honour quiet hours, and group many similar events into one ('5 people liked your photo')."],
    ],
    answer: `<p>Queues deliver <b>at least once</b>, so duplicates will happen. A worker can send the push, then crash before it acks. Make it <b>effectively once</b>:</p>
<ol><li>Every notification carries an <b>idempotency key</b> (example: event ID + user + type).</li>
<li>Before sending, the worker <b>claims</b> the key: a unique insert in the database, or <code>SET key NX EX</code> in Redis. If the claim fails, it was already sent, so skip it.</li>
<li>Use the provider's <b>collapse key</b> (FCM <code>collapse_key</code>, APNs <code>apns-collapse-id</code>) so a duplicate replaces the first one on the phone instead of showing twice.</li></ol>
<p>Say the trade-off: a rare duplicate is better than a lost OTP.</p>`,
    mistakes: ["Sending inside the request (the caller waits on an SMS provider)", "One queue for OTPs and marketing", "No dedupe, so retries send doubles"],
    reading: [
      ["Design a notification system (Hello Interview)", HI + "problem-breakdowns/notification-system"],
      ["Timeouts, retries and backoff with jitter (AWS Builders' Library)", "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"],
      ["Making retries safe with idempotent APIs (AWS)", "https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/"],
    ],
  },
  9: {
    concept: `<p>An <b>event stream</b> (Kafka is the famous one) is an append-only log. Producers add events to the end; each consumer reads at its own position (<b>offset</b>) and can re-read old events.</p>
<ul><li>A topic is split into <b>partitions</b>; events with the same key always go to the same partition, in order.</li>
<li>A <b>consumer group</b> shares the partitions between its workers.</li>
<li>Unlike a queue, reading doesn't delete: events stay for the retention period, so you can <b>replay</b>.</li></ul>
<p class="analogy">A numbered diary that never gets torn out. Anyone can read it from any page, at their own speed.</p>`,
    requirements: {
      functional: ["Record every ad click and send the user on to the advertiser", "Advertisers see clicks per ad per minute, hour or day"],
      nonfunctional: ["High write rate (example: 10K clicks a second at peak)", "Dashboard queries under 1 s", "No lost clicks", "Accurate enough to bill money"],
    },
    api: `GET /click?ad=123&imp=8f2c…      → 302 to the advertiser's page
GET /ads/123/clicks?from=…&to=…&step=1m   → [{ "t": "…", "clicks": 412 }, …]`,
    data: `Kafka topic "clicks"  key = ad_id   { ad_id, impression_id, user, ts }
Raw archive (blob storage): every click, kept for audits
OLAP table: (ad_id, minute) → clicks     (fast range queries)`,
    diagram: `flowchart TD
  U[User clicks ad] --> C[Click service]
  C -->|302 redirect| ADV[Advertiser site]
  C --> K[[Kafka: clicks]]
  K --> F[Stream processor: counts per ad per minute]
  F --> O[(OLAP store)]
  K --> RAW[(Raw archive)]
  RAW --> B[Daily batch recount]
  B --> O
  Q[Advertiser dashboard] --> O`,
    deepdives: [
      ["Partitioning", "Key by <code>ad_id</code> so one ad's counts live in one place. A viral ad becomes a hot partition: add a small random suffix to its key and sum the pieces later."],
      ["Late events", "Phones send clicks late. Use event time, not arrival time, and a <b>watermark</b> (\"wait up to 2 minutes for stragglers\") before closing a window."],
      ["Fast and right", "The stream gives fresh numbers in seconds; the batch recount over the raw archive gives the final numbers for billing."],
    ],
    answer: `<p>Exact counts need three things:</p>
<ol><li><b>Count each click once</b>: every ad link carries a unique, signed impression ID, so double clicks and retries are dropped.</li>
<li><b>Exactly-once processing</b>: the stream processor's checkpoints plus Kafka transactions mean a crash replays events without counting them twice. Writes are upserts keyed by (ad_id, minute), so a replay overwrites instead of adding.</li>
<li><b>Reconcile</b>: a daily batch job recounts from the immutable raw archive. Billing uses those reconciled numbers; the live dashboard can be a little off.</li></ol>`,
    mistakes: ["Incrementing a database counter on every click", "No unique click ID, so retries double-count", "Billing straight from the real-time numbers"],
    reading: [
      ["Design an ad click aggregator (Hello Interview)", HI + "problem-breakdowns/ad-click-aggregator"],
      ["Exactly-once semantics in Kafka (Confluent)", "https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/"],
      ["Apache Kafka documentation", "https://kafka.apache.org/documentation/"],
    ],
  },
  10: {
    concept: `<p>An operation is <b>idempotent</b> if doing it twice has the same effect as doing it once. "Set balance to 100" is idempotent; "add 100" is not.</p>
<p>Networks fail in a nasty way: a <b>timeout tells you nothing</b>. The request may have failed, or succeeded with the reply lost. So clients <b>retry</b>, and servers must make retries safe.</p>
<p>Retry with <b>exponential backoff + jitter</b> (wait 1 s, 2 s, 4 s… plus a random bit) so retries don't all hit at once.</p>
<p class="analogy">A lift button. Pressing it five times still calls the lift once.</p>`,
    requirements: {
      functional: ["Charge a customer for an order", "Refunds", "Payment status for the shop and the customer"],
      nonfunctional: ["Never charge twice; never lose a payment record", "Strong consistency for money", "Full audit trail", "Never store raw card numbers (the payment provider tokenises them)"],
    },
    api: `POST /payments
  Idempotency-Key: 7b1e…   (made by the client, once per checkout)
  { "order_id": "981", "amount": 4999, "currency": "INR", "source": "tok_…" }
  → 201 { "payment_id": "pay_1", "status": "pending" }
GET /payments/pay_1`,
    data: `payments(id, idempotency_key UNIQUE, order_id, amount, currency,
         status: created → pending → succeeded | failed, psp_ref)
ledger_entries(id, payment_id, account, debit, credit)   append-only, double-entry`,
    diagram: `flowchart TD
  C[Checkout] -->|Idempotency-Key| P[Payment service]
  P -->|1. claim key, save 'created'| DB[(Payments DB)]
  P -->|2. charge, same key| PSP[Payment provider]
  PSP -.webhook: succeeded.-> P
  P -->|3. update status + ledger| DB
  R[Reconciliation job] --> PSP
  R --> DB`,
    deepdives: [
      ["A state machine", "Each payment moves created → pending → succeeded/failed, and only forwards. Every change is a conditional update (<code>WHERE status = 'pending'</code>), so two workers can't both finish it."],
      ["Double-entry ledger", "Every money movement writes two entries that sum to zero (customer −₹49.99, merchant +₹49.99). The ledger is append-only, so mistakes are fixed with new entries, never edits."],
      ["Webhooks + reconciliation", "The provider tells you the final result by webhook. Webhooks can be lost, so a job also compares your records with the provider's reports every day."],
    ],
    answer: `<p><b>Never just charge again.</b> A timeout means "unknown", not "failed".</p>
<ol><li>The client <b>retries with the same Idempotency-Key</b>.</li>
<li>The server looks up the key: already done → return the saved result; still in progress → "processing, check back"; new → do it.</li>
<li>Pass the key to the <b>payment provider</b> too (Stripe, for example, accepts an Idempotency-Key), so it also refuses to charge twice.</li>
<li>If it's still unclear, <b>ask the provider</b> for the payment's status by your reference, or wait for the webhook. Reconciliation catches anything left over.</li></ol>`,
    mistakes: ["Retrying a charge with a new key", "Updating balances in place instead of a ledger", "Trusting only webhooks, with no reconciliation"],
    reading: [
      ["Designing robust and predictable APIs with idempotency (Stripe)", "https://stripe.com/blog/idempotency"],
      ["Idempotent requests (Stripe API docs)", "https://docs.stripe.com/api/idempotent_requests"],
      ["Design a payment system (Hello Interview)", HI + "problem-breakdowns/payment-system"],
    ],
  },
  11: {
    concept: `<p>HTTP is ask-and-answer: the server can't speak first. A <b>WebSocket</b> keeps one connection open so both sides can send at any time, which is ideal for chat.</p>
<p><b>Presence</b> ("online", "last seen") comes from <b>heartbeats</b>: the app pings every few seconds; no ping for a while → offline.</p>
<p class="analogy">Letters vs a phone call. With letters you wait for a reply to each one; on a call either person can talk whenever they like.</p>`,
    requirements: {
      functional: ["1:1 and group chats", "Sent / delivered / read ticks", "Online status and last seen", "Messages reach people who were offline"],
      nonfunctional: ["Low latency (example: under 500 ms)", "Messages are never lost", "In order within a chat", "Millions of open connections"],
    },
    api: `WebSocket events
  → send     { chat_id, client_msg_id, text }
  ← ack      { client_msg_id, msg_id }          (one tick)
  ← message  { chat_id, msg_id, from, text }
  → delivered / read  { msg_id }                 (two ticks / blue)
REST: GET /chats/{id}/messages?before=msg_id     (history)`,
    data: `messages(chat_id, msg_id (time-ordered), sender, body)  partitioned by chat_id
inbox(user_id, msg_id)         undelivered messages per user
connections: user_id → gateway server   (Redis, short TTL, refreshed by heartbeat)`,
    diagram: `flowchart TD
  A[Phone A] <--> G1[Chat gateway 1]
  G1 --> CS[Chat service]
  CS --> M[(Message store)]
  CS --> R[(Connection registry)]
  CS --> G2[Chat gateway 2]
  G2 <--> B[Phone B]
  CS -.B offline.-> PN[Push notification]`,
    deepdives: [
      ["Routing between servers", "A and B are connected to different gateways. The registry says where B lives; the chat service forwards the message there (directly, or over pub/sub)."],
      ["Order", "Give each message a per-chat sequence or time-ordered ID. The client sorts by it and asks for any gap."],
      ["Groups", "Fan out to each member's inbox. For very large groups, store the message once and let members pull it."],
    ],
    answer: `<p><b>Store first, then deliver.</b></p>
<ol><li>The message is saved durably and added to B's <b>inbox</b> of undelivered messages. Then A gets one tick.</li>
<li>The registry shows B isn't connected, so send a <b>push notification</b> ("New message").</li>
<li>When B comes back online, the app says "give me everything after my last message ID" and syncs from the inbox.</li>
<li>B acks each message → A sees two ticks → it's removed from the inbox.</li></ol>
<p>Undelivered messages are kept for a limited time (example: 30 days).</p>`,
    mistakes: ["Polling the server every second", "Delivering before saving (a crash loses the message)", "No plan for messages to offline users"],
    reading: [
      ["Design WhatsApp (Hello Interview)", HI + "problem-breakdowns/whatsapp"],
      ["The WebSocket API (MDN)", "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API"],
      ["The WebSocket protocol, RFC 6455", "https://www.rfc-editor.org/rfc/rfc6455"],
    ],
  },
  12: {
    concept: `<p><b>Pub/sub</b>: publishers send a message to a <b>topic</b>, and <b>every</b> subscriber of that topic gets a copy. In a queue, by contrast, each message goes to just one worker.</p>
<p><b>Fan-out</b> is how many copies one message turns into.</p>
<p class="analogy">A radio station broadcasts once and every radio tuned in hears it. A queue is the bank token counter: each token is served by one clerk.</p>`,
    requirements: {
      functional: ["Post a comment on a live video", "Everyone watching sees new comments live", "Late joiners see recent comments"],
      nonfunctional: ["Near real time (example: under 2 s)", "Huge audiences on one video", "Dropping a few comments under heavy load is OK"],
    },
    api: `POST /videos/{id}/comments          { "text": "🔥" }
GET  /videos/{id}/comments/stream   (Server-Sent Events: new comments pushed)
GET  /videos/{id}/comments?before=…  (history on join)`,
    data: `comments(video_id, comment_id (time-ordered), user_id, text)  partitioned by video_id
Realtime registry: video_id → which realtime servers hold its viewers`,
    diagram: `flowchart TD
  V1[Viewer posts] --> API[Comment API]
  API --> DB[(Comments DB)]
  API --> PS[[Pub/sub: topic per video]]
  PS --> RT1[Realtime server 1]
  PS --> RT2[Realtime server 2]
  RT1 --> W1[Viewers 1…10K]
  RT2 --> W2[Viewers 10K…20K]`,
    deepdives: [
      ["SSE or WebSocket?", "Comments are mostly server → viewer. <b>Server-Sent Events</b> is plain HTTP, simple and good enough; posting goes through a normal POST."],
      ["Put a video's viewers together", "Route viewers of the same video to the same few realtime servers (hash by video ID), so each comment goes to few servers."],
      ["Batching", "Send new comments in small batches (example: every 200 ms) instead of one push per comment."],
    ],
    answer: `<p>Fan out in <b>two levels</b>, not one message per viewer through the bus:</p>
<ol><li>The comment is published <b>once</b> to the video's topic.</li>
<li>Pub/sub delivers it only to the realtime servers that hold that video's viewers (example: 1M viewers over 100 servers = 10K each).</li>
<li>Each server pushes it to its own connections, batched every few hundred milliseconds.</li>
<li>When comments arrive faster than anyone can read, <b>sample</b>: show a subset (top or friends' comments). Nobody reads 5,000 comments a second.</li></ol>`,
    mistakes: ["Each viewer polling the database", "One pub/sub message per viewer", "Trying to show every comment at peak"],
    reading: [
      ["Design Facebook Live Comments (Hello Interview)", HI + "problem-breakdowns/fb-live-comments"],
      ["Server-Sent Events (MDN)", "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events"],
      ["Redis pub/sub (Redis docs)", "https://redis.io/docs/latest/develop/interact/pubsub/"],
    ],
  },
  13: {
    concept: `<p>Two ways to build a feed:</p>
<ul><li><b>Fan-out on write (push)</b>: when someone posts, copy the post ID into every follower's feed list. Reads are instant; writes are expensive.</li>
<li><b>Fan-out on read (pull)</b>: at read time, fetch recent posts from everyone you follow and merge them. Writes are cheap; reads are slow.</li></ul>
<p class="analogy">A newspaper delivered to every door (push) vs everyone walking to the newsstand (pull).</p>`,
    requirements: {
      functional: ["Create posts", "Follow people", "See a feed of posts from people you follow, newest first, with paging"],
      nonfunctional: ["Feed loads fast (example: under 500 ms)", "Far more reads than writes", "A post may show up a few seconds late (eventual consistency is fine)"],
    },
    api: `POST /posts                { "text": "…" }
POST /follows              { "followee_id": 7 }
GET  /feed?cursor=…        → { posts: [...], next_cursor }`,
    data: `posts(post_id, author_id, created_at, body)
follows(follower_id, followee_id)  indexed both ways
feed cache per user: list of post IDs, newest first, capped (example: 500)`,
    diagram: `flowchart TD
  A[Author] --> PS[Post service]
  PS --> P[(Posts DB)]
  PS --> Q[[Fan-out queue]]
  Q --> FW[Fan-out workers]
  FW -->|who follows?| F[(Follows DB)]
  FW --> FC[(Feed cache per user)]
  R[Reader] --> FS[Feed service]
  FS --> FC
  FS -->|hydrate posts| P`,
    deepdives: [
      ["Paging", "Use a <b>cursor</b> (the last post ID seen), not page numbers: new posts arriving don't shift or repeat items."],
      ["Hydration", "The feed cache stores only IDs. The feed service fetches the post bodies (and authors) from a posts cache in one batch."],
      ["Ranking", "If the feed is ranked, not just by time: take a few hundred candidates, score them with a model, then return the top."],
    ],
    answer: `<p>Pushing one post into 50M feed lists is too slow and wasteful. Use a <b>hybrid</b>:</p>
<ol><li>Normal accounts: <b>fan-out on write</b>, as above.</li>
<li>Accounts above a follower threshold (example: 100K): <b>don't fan out</b>. Their posts are pulled at read time.</li>
<li>When you open your feed: your precomputed list + recent posts from the few celebrities you follow, merged by time.</li>
<li>Bonus: skip fan-out to inactive users, and build their feed when they next log in.</li></ol>`,
    mistakes: ["Pure push (the celebrity problem)", "Pure pull (slow reads for everyone)", "Page numbers instead of cursors"],
    reading: [
      ["Design Facebook's news feed (Hello Interview)", HI + "problem-breakdowns/fb-news-feed"],
      ["System Design Primer (GitHub)", "https://github.com/donnemartin/system-design-primer"],
    ],
  },
  14: {
    concept: `<p>An <b>inverted index</b> maps each word to the list of posts that contain it (a <b>posting list</b>). To search "pizza delhi", take the two lists and intersect them.</p>
<p>Before indexing, text is <b>tokenised</b> (split into words), lower-cased and often <b>stemmed</b> ("running" → "run"). Results are ranked by relevance, recency or likes.</p>
<p class="analogy">The index at the back of a cookbook: "paneer → pages 12, 48, 103". You never read the whole book to find paneer.</p>`,
    requirements: {
      functional: ["Search posts by keywords", "Sort by newest or by most liked"],
      nonfunctional: ["Fast (example: under 500 ms)", "New posts searchable quickly", "Huge number of posts", "Many more searches than new posts"],
    },
    api: `GET /search?q=pizza+delhi&sort=recent&cursor=…
  → { results: [post_id, …], next_cursor }`,
    data: `Inverted index (sharded): word → [post_id, …] sorted by time
Like counts: kept apart, updated in batches
Post bodies: from the posts store/cache (hydration)`,
    diagram: `flowchart TD
  PS[Post service] --> K[[Post events stream]]
  K --> IX[Indexer]
  IX --> S1[(Index shard 1)]
  IX --> S2[(Index shard 2)]
  U[Search query] --> SS[Search service]
  SS -->|scatter| S1
  SS -->|scatter| S2
  SS -->|gather top results| U`,
    deepdives: [
      ["How to shard", "Shard <b>by post</b>: each shard indexes all words for its own posts. A query goes to every shard (scatter), and you merge the top results (gather). It's simple and balanced."],
      ["Likes change all the time", "Don't re-index a post on every like. Update like counts in batches, or keep them in a separate fast store used for sorting."],
      ["Popular queries", "Cache results for hot queries for a few seconds."],
    ],
    answer: `<p>To make new posts searchable in about a second:</p>
<ol><li>Index from a <b>stream</b> of post events, not a nightly batch.</li>
<li>New posts go into a small in-memory <b>recent segment</b> that's searchable almost immediately. Elasticsearch, for example, refreshes every 1 s by default.</li>
<li>Each query searches the recent segment plus the big older segments, and merges the results.</li>
<li>Trade-off: refreshing more often = fresher results but more indexing work.</li></ol>`,
    mistakes: ["Running SQL LIKE '%word%' over all posts", "Re-indexing a post on every like", "Forgetting how new posts get in"],
    reading: [
      ["Design Facebook post search (Hello Interview)", HI + "problem-breakdowns/fb-post-search"],
      ["Near real-time search (Elasticsearch docs)", "https://www.elastic.co/guide/en/elasticsearch/reference/current/near-real-time.html"],
    ],
  },
  15: {
    concept: `<p>A <b>trie</b> is a tree of characters: each path from the root spells a prefix. Every word that starts with "pyt" lives under the p → y → t node.</p>
<p>The trick for speed: store the <b>top-K completions at every node</b>, worked out in advance. Answering a prefix becomes "walk a few letters, read a list".</p>
<p class="analogy">Your phone's contacts list narrowing down as you type each letter of a name.</p>`,
    requirements: {
      functional: ["Suggest the top 5–10 completions for what's typed", "Ranked by popularity"],
      nonfunctional: ["Very fast, since it runs on every keystroke", "Very high request rate", "Suggestions can be a few hours stale"],
    },
    api: `GET /suggest?q=pyth&limit=10
  → ["python", "python tutorial", "pythagoras theorem", …]`,
    data: `Trie nodes: char → children, plus a precomputed top-10 list
Built offline from search logs: (query, count) over the last N days
Shipped to servers as a snapshot`,
    diagram: `flowchart TD
  L[(Search logs)] --> AG[Batch: count queries]
  AG --> TB[Trie builder: top-K per node]
  TB --> SN[(Trie snapshot)]
  SN --> SV[Suggest servers, trie in memory]
  U[Typing user] --> CDN[CDN / edge cache]
  CDN --> SV`,
    deepdives: [
      ["Build offline", "Don't update the trie on every search. Count queries in batches (example: every hour), rebuild, and swap the new snapshot in."],
      ["Too big for one machine?", "Shard by first letters (a–f, g–m…), balanced by traffic, not by the alphabet."],
      ["Safety and personal touch", "Filter offensive suggestions at build time, and blend in the user's own recent searches on the client."],
    ],
    answer: `<ol><li>The whole trie sits <b>in memory</b>, with precomputed top-K lists, so a lookup costs only the length of the prefix.</li>
<li>Short prefixes are few and extremely hot, so <b>cache</b> them at the CDN and in the browser.</li>
<li>Serve from a region near the user.</li>
<li>On the client: wait a moment between keystrokes and <b>cancel stale requests</b>, so the network isn't flooded.</li>
<li>No database writes on the request path: updates happen offline.</li></ol>`,
    mistakes: ["Querying the database with LIKE 'prefix%' per keystroke", "Updating counts live on every search", "No caching of short prefixes"],
    reading: [
      ["Trie (Wikipedia)", "https://en.wikipedia.org/wiki/Trie"],
      ["System Design Primer (GitHub)", "https://github.com/donnemartin/system-design-primer"],
    ],
  },
  16: {
    concept: `<p>Drivers' apps send their location every few seconds (example: every 4 s). To find nearby drivers fast, put locations in a <b>geospatial index</b>: the map is cut into cells (geohash, quadtree or H3 hexagons), so "near me" means "my cell and the ones around it".</p>
<p><b>Matching</b>: pick the best driver, offer the ride, wait for accept or timeout, then try the next one.</p>
<p class="analogy">An old taxi dispatcher with a wall map of where every cab is, calling the closest one on the radio.</p>`,
    requirements: {
      functional: ["Rider sees a fare estimate", "Rider requests a ride and is matched to a nearby driver", "Driver accepts or declines", "Both track the trip"],
      nonfunctional: ["Match fast (example: under 1 minute)", "A driver gets only one ride at a time (strong consistency)", "Very high rate of location updates"],
    },
    api: `POST  /fares          { pickup, dropoff }  → { fare_id, price, eta }
POST  /rides          { fare_id }           → { ride_id, status: "matching" }
POST  /drivers/location   { lat, lng }      (every few seconds)
PATCH /rides/{id}     { "action": "accept" | "decline" }`,
    data: `Driver locations: geo index in memory (Redis GEO), each entry expires if not refreshed
rides(ride_id, rider_id, driver_id, status, pickup, dropoff, fare)
Driver lock: driver_id → ride_id with a short TTL`,
    diagram: `flowchart TD
  D[Driver app] -->|location| LS[Location service]
  LS --> GEO[(Geo index)]
  R[Rider app] --> RS[Ride service]
  RS --> DB[(Rides DB)]
  RS --> MS[Matching service]
  MS -->|nearby drivers| GEO
  MS -->|offer| N[Push to driver]
  N --> D`,
    deepdives: [
      ["Location writes", "Millions of drivers × an update every few seconds is a lot of writes, and you only need the latest one. Keep it in memory with a TTL, not in the main database."],
      ["Offering", "Offer one driver at a time with a timeout (example: 10 s), or a few in a row. Never broadcast one ride to everyone."],
      ["Which geo index?", "Geohash is easy (string prefixes). A quadtree adapts to busy areas. H3 hexagons have equal-distance neighbours. Any is fine if you explain it."],
    ],
    answer: `<p>The driver must be <b>locked</b> while they're being offered a ride:</p>
<ol><li>Before offering, the matcher takes a short lock: <code>SET lock:driver:7 ride_42 NX EX 10</code>. If another ride already holds it, skip this driver.</li>
<li>On accept, do a <b>conditional update</b> in the database: assign the driver only if the ride is still waiting and the driver is free. Only one can win.</li>
<li>The other rider's matcher just moves to the next driver.</li>
<li>No answer → the lock expires and the driver is free again.</li></ol>`,
    mistakes: ["Storing every location update in the main database", "Offering one ride to many drivers at once", "No lock, so a driver gets double-booked"],
    reading: [
      ["Design Uber (Hello Interview)", HI + "problem-breakdowns/uber"],
      ["H3 hexagonal index (h3geo.org)", "https://h3geo.org/"],
      ["Geospatial indexes (Redis docs)", "https://redis.io/docs/latest/develop/data-types/geospatial/"],
    ],
  },
  17: {
    concept: `<p>A video is never streamed as one big file. After upload it's <b>transcoded</b> into several qualities (example: 240p up to 1080p) and cut into short <b>segments</b> (a few seconds each). A small <b>manifest</b> file lists them.</p>
<p>The player downloads segments one after another over HTTP (HLS or DASH), from a <b>CDN</b> near the viewer.</p>
<p class="analogy">A book printed in large and small print, handed over chapter by chapter, so you can switch print size at any chapter.</p>`,
    requirements: {
      functional: ["Upload a video", "Watch videos"],
      nonfunctional: ["Playback starts fast and doesn't stall", "Huge number of viewers", "Large uploads can resume", "Highly available"],
    },
    api: `POST /videos   { title, size }  → { video_id, upload_urls[] }   (multipart, straight to blob storage)
GET  /videos/{id}                → { title, status, manifest_url }`,
    data: `videos(id, owner_id, title, status: uploading/processing/ready, manifest_url)
Blob storage: original file + segments for each quality + manifests (.m3u8)`,
    diagram: `flowchart TD
  CR[Creator] --> UP[Upload service]
  UP -->|pre-signed URLs| S[(Blob storage: original)]
  S --> TQ[[Transcode queue]]
  TQ --> TW[Transcoding workers, in parallel]
  TW --> SEG[(Blob storage: segments + manifests)]
  SEG --> CDN[CDN]
  CDN --> P[Viewer's player]
  UP --> M[(Video metadata DB)]`,
    deepdives: [
      ["Transcoding fast", "Split the original into chunks and transcode them <b>in parallel</b> on many workers, then mark the video ready. Treat it as a small pipeline (a DAG) of steps."],
      ["CDN and the long tail", "Popular videos live in CDN caches near viewers; rarely watched ones are fetched from the origin on demand."],
      ["Uploads", "Same as Dropbox: chunked, resumable, straight to blob storage."],
    ],
    answer: `<p><b>Adaptive bitrate streaming</b>:</p>
<ol><li>The manifest lists the same video at several qualities.</li>
<li>The player measures download speed and how much video is buffered, and picks the quality for <b>each next segment</b>.</li>
<li>When the network slows down, it drops to a lower quality instead of stalling, then climbs back up.</li>
<li>Start on a low quality so playback begins fast. Short segments let it switch quickly.</li></ol>`,
    mistakes: ["Streaming one big MP4 file", "Transcoding the whole video on one machine", "Serving every view from the origin"],
    reading: [
      ["Design YouTube (Hello Interview)", HI + "problem-breakdowns/youtube"],
      ["HTTP Live Streaming, RFC 8216", "https://datatracker.ietf.org/doc/html/rfc8216"],
      ["HTTP Live Streaming (Apple Developer)", "https://developer.apple.com/streaming/"],
    ],
  },
  18: {
    concept: `<p><b>Contention</b> is many people trying to change the same row at the same moment. Ways to stay correct:</p>
<ul><li><b>Pessimistic lock</b>: lock the row while you change it (<code>SELECT … FOR UPDATE</code>).</li>
<li><b>Optimistic</b>: update only if nobody changed it since you read it (<code>WHERE version = 7</code>); otherwise retry.</li>
<li><b>Hold with a timer</b>: reserve the item for a few minutes; if it isn't paid for, it's released automatically.</li></ul>
<p class="analogy">Putting your jacket on a cinema seat to hold it, but only for 10 minutes.</p>`,
    requirements: {
      functional: ["See an event and its seat map", "Hold seats while paying", "Pay and get the ticket"],
      nonfunctional: ["Never sell one seat twice (strong consistency)", "Survive huge spikes when sales open", "Fair to fans", "Browsing stays up"],
    },
    api: `GET  /events/{id}/seats           → seat map with status
POST /reservations  { seat_ids }  → { reservation_id, expires_in: 600 }
POST /bookings      { reservation_id, payment }  → ticket`,
    data: `seats(event_id, seat_id, status: available | held | booked, held_by, hold_until, version)
Seat holds can also live in Redis with a TTL
bookings(id, user_id, event_id, seat_ids, payment_id)`,
    diagram: `flowchart TD
  F[Fans] --> CDN[CDN: event page]
  F --> WR[Virtual waiting room]
  WR -->|admit in batches| BS[Booking service]
  BS -->|hold with TTL| H[(Seat holds)]
  BS --> DB[(Seats + bookings DB)]
  BS --> PAY[Payment]`,
    deepdives: [
      ["Holding a seat", "An atomic hold: <code>UPDATE seats SET status='held', hold_until=now()+10min WHERE seat_id=? AND status='available'</code>. One row updated = you got it; zero = someone else did."],
      ["Releasing holds", "When the hold expires, the seat is free again. Check <code>hold_until</code> on read, and clean up in the background."],
      ["The seat map", "Cache it; push live changes to open pages (SSE), so people stop clicking seats that are gone."],
    ],
    answer: `<ol><li>A <b>virtual waiting room</b>: let fans in to the booking page in batches, only as fast as the system can handle, ordered by arrival (or a lottery). Everyone else sees their place in the queue.</li>
<li>Serve the event page itself from the <b>CDN</b>.</li>
<li>Seat holds are <b>atomic</b> (a conditional update, or <code>SET NX EX</code>), so a million clicks on one seat produce exactly one holder.</li>
<li>Show sold-out sections live, and use rate limits + bot checks.</li></ol>`,
    mistakes: ["Read 'available' then write 'booked' without atomicity", "Holds that never expire", "Letting the whole crowd hit the booking service at once"],
    reading: [
      ["Design Ticketmaster (Hello Interview)", HI + "problem-breakdowns/ticketmaster"],
      ["Explicit locking (PostgreSQL docs)", "https://www.postgresql.org/docs/current/explicit-locking.html"],
    ],
  },
  19: {
    concept: `<p>"Places within 2 km" is slow with two plain indexes on latitude and longitude. A <b>geospatial index</b> cuts the map into cells:</p>
<ul><li><b>Geohash</b>: each cell is a short string; nearby places share a prefix.</li>
<li><b>Quadtree</b>: split a square into 4 until each piece holds at most K places.</li>
<li>Or a database's built-in geo index (e.g. PostGIS), or H3 hexagons.</li></ul>
<p class="analogy">Finding a café by checking your street and the streets around it, not the whole city.</p>`,
    requirements: {
      functional: ["Search businesses near a location, with category and filters", "View a business", "Write a review; see the average rating"],
      nonfunctional: ["Search under 500 ms (example)", "Many more reads than writes", "One review per user per business"],
    },
    api: `GET  /businesses?lat=…&lng=…&radius=2km&category=cafe
GET  /businesses/{id}
POST /businesses/{id}/reviews   { rating: 4, text: "…" }`,
    data: `businesses(id, name, lat, lng, geohash, category, rating_sum, rating_count)
reviews(business_id, user_id, rating, text)   UNIQUE(business_id, user_id)`,
    diagram: `flowchart TD
  U[User] --> API[API]
  API --> SS[Search service]
  SS --> GI[(Geo index)]
  API --> RV[Review service]
  RV --> DB[(Businesses + reviews DB)]
  RV -->|update sum + count| DB`,
    deepdives: [
      ["Average rating", "Store <code>rating_sum</code> and <code>rating_count</code>, and update both in the same transaction as the new review. The average is sum ÷ count; no recomputing over all reviews."],
      ["One review each", "A unique constraint on (business, user) does it, with no application logic needed."],
      ["Text + location", "For \"pizza near me\", a search engine with geo support (e.g. Elasticsearch) handles both at once."],
    ],
    answer: `<p>Fixed-size cells are uneven: one city cell holds thousands of places, a desert cell holds none.</p>
<ol><li><b>Quadtree</b>: split busy areas into smaller cells, and keep empty areas as one big cell, so every cell holds a similar number.</li>
<li>Or <b>expand the search</b>: start with a small radius and widen until there are enough results.</li>
<li>With geohash: choose the precision by density, and always query the cell plus its 8 neighbours (a place just across the border is still near).</li></ol>`,
    mistakes: ["Scanning every business and computing distances", "Forgetting the neighbouring cells", "Recomputing averages over all reviews"],
    reading: [
      ["Design Yelp (Hello Interview)", HI + "problem-breakdowns/yelp"],
      ["Geospatial indexes (Redis docs)", "https://redis.io/docs/latest/develop/data-types/geospatial/"],
    ],
  },
  20: {
    concept: `<p>A crawler is a giant <b>breadth-first search</b> over the web: take a URL from the <b>frontier</b> (the to-do list) → fetch the page → save it → pull out its links → drop ones you've seen → add the rest to the frontier.</p>
<p>At scale the hard parts are politeness, duplicates and traps, not the loop itself.</p>
<p class="analogy">A librarian collecting every book by following the references at the back of each book.</p>`,
    requirements: {
      functional: ["Start from seed URLs", "Fetch pages, extract text and links, store them"],
      nonfunctional: ["Scale (example: billions of pages in days)", "Polite to websites", "Robust to slow or broken pages and traps", "Don't fetch the same page twice"],
    },
    api: `Internal system: input = seed URLs, output = pages in blob storage
+ metadata: url, fetched_at, content_hash, status`,
    data: `Frontier: one queue per domain
Seen URLs: hash set or Bloom filter
Pages: raw HTML in blob storage
Metadata: (url, last_fetched, content_hash)`,
    diagram: `flowchart TD
  SD[Seed URLs] --> FR[[Frontier: queue per domain]]
  FR --> FE[Fetchers + DNS cache + robots.txt]
  FE --> RAW[(Blob storage: raw pages)]
  RAW --> PA[Parser workers]
  PA --> LX[Link extractor]
  LX --> DD{Seen before?}
  DD -->|new| FR`,
    deepdives: [
      ["Separate the stages", "Fetching (network-bound) and parsing (CPU-bound) are different workers joined by queues, each with retries and a dead-letter queue."],
      ["Duplicates", "Normalise URLs before the seen check, and hash page content to spot the same page under different URLs."],
      ["Traps", "Endless calendars and generated links: cap the depth and URL length, and the pages per site."],
    ],
    answer: `<p><b>Politeness</b>:</p>
<ol><li>Read and obey each site's <b>robots.txt</b> (the Robots Exclusion Protocol, RFC 9309).</li>
<li><b>One queue per domain</b>, with only one (or a few) fetches at a time per domain and a minimum delay between requests (example: 1 s).</li>
<li>Back off when the site answers 429 or 503.</li>
<li>Hash domains to workers, so one worker owns a domain's pace.</li></ol>`,
    mistakes: ["A single global queue (hammers one site)", "Ignoring robots.txt", "No dedupe or depth limits"],
    reading: [
      ["Design a web crawler (Hello Interview)", HI + "problem-breakdowns/web-crawler"],
      ["Robots Exclusion Protocol, RFC 9309", "https://www.rfc-editor.org/rfc/rfc9309.html"],
    ],
  },
  21: {
    concept: `<p><b>Top-K</b>: out of millions of items, keep the K most popular. On one machine, count each item and keep a <b>min-heap of size K</b>: a new item enters only if it beats the smallest of the K.</p>
<p>At huge scale, counts can be <b>approximate</b>: a <b>count-min sketch</b> uses a small fixed amount of memory and may over-count slightly, never under-count.</p>
<p class="analogy">A music chart. You don't rank every song ever, just keep the top 10 updated as plays come in.</p>`,
    requirements: {
      functional: ["Top K most-viewed videos for the last hour, day and all time"],
      nonfunctional: ["Fresh (example: within a minute)", "Very high view rate", "Fast reads of the top list"],
    },
    api: `GET /top?window=1h&k=10   → [{ video_id, views }, …]`,
    data: `View events stream, keyed by video_id
Counts per video per minute (for sliding windows)
Cached result for each window`,
    diagram: `flowchart TD
  V[View events] --> K[[Stream, partitioned by video_id]]
  K --> C1[Counter 1: local top-K]
  K --> C2[Counter 2: local top-K]
  C1 --> MG[Merger: global top-K]
  C2 --> MG
  MG --> CA[(Top-K cache)]
  API[Top API] --> CA`,
    deepdives: [
      ["Partition, then merge", "Partition by video ID so each video is counted in exactly one place. Each counter keeps its local top-K; the merger combines them. That's exact, because no video is split."],
      ["Exact or approximate?", "If memory is tight, use a count-min sketch to count and a heap for the top. Say which you'd pick and why."],
      ["Hot videos", "A viral video can overload one partition. Pre-aggregate per server for a few seconds before sending."],
    ],
    answer: `<p>"The last hour" is a <b>sliding window</b>:</p>
<ol><li>Keep counts in <b>1-minute buckets</b> per video.</li>
<li>The hour total = the sum of the last 60 buckets. Every minute, add the newest bucket and <b>subtract the one that just fell out</b>.</li>
<li>Recompute each partition's top-K every minute, merge, and cache the result. Reads just hit the cache.</li></ol>`,
    mistakes: ["Sorting all videos for each request", "Splitting a video's counts across partitions, then merging top-Ks (wrong answers)", "Forgetting to subtract expired counts"],
    reading: [
      ["Design YouTube Top K (Hello Interview)", HI + "problem-breakdowns/top-k"],
      ["Count-min sketch (Redis docs)", "https://redis.io/docs/latest/develop/data-types/probabilistic/count-min-sketch/"],
    ],
  },
  22: {
    concept: `<p>Every keystroke is an <b>operation</b> ("insert 'a' at position 5"). When two people edit at once, positions clash. Two families of fixes:</p>
<ul><li><b>OT (operational transformation)</b>: a central server orders the ops and <b>transforms</b> later ones against earlier ones.</li>
<li><b>CRDTs</b>: every character gets a unique ID, so any order of merging gives the same result, even offline.</li></ul>
<p class="analogy">Two people editing the same printed page with pencils. Someone has to decide whose change shifts whose.</p>`,
    requirements: {
      functional: ["Several people edit one document at the same time", "See others' cursors", "Version history"],
      nonfunctional: ["See others' edits fast (example: under 100 ms)", "No keystroke is ever lost", "Everyone ends up with the same text"],
    },
    api: `WebSocket
  → op  { doc_id, base_version: 41, op: insert(5, "a") }
  ← op  { version: 42, op: … }          (ordered, from the server)
  ← cursor { user, position }
REST: GET /docs/{id}   (latest snapshot + version)`,
    data: `ops(doc_id, version, user_id, op)   append-only, ordered
snapshots(doc_id, version, content)  made periodically, so loading is fast`,
    diagram: `flowchart TD
  E1[Editor A] <--> CS[Collaboration server for this doc]
  E2[Editor B] <--> CS
  CS --> OL[(Op log)]
  SW[Snapshot worker] --> OL
  SW --> SNAP[(Snapshots)]`,
    deepdives: [
      ["One server per document", "Route all editors of a document to the same collaboration server (hash by doc ID). One place orders the ops, which keeps it simple."],
      ["Loading fast", "Load the latest snapshot, then replay only the ops after it."],
      ["Presence", "Cursors are short-lived. Keep them in memory on the collaboration server, never in the database."],
    ],
    answer: `<ol><li>Each client sends its op with the <b>version it last saw</b>.</li>
<li>The server puts ops in one order. With OT, it <b>transforms</b> an op against those that came first: "insert at 5" becomes "insert at 6" if someone else inserted a character before position 5.</li>
<li>Everyone applies the same ordered ops, so <b>everyone gets the same text</b>, and nobody's keystroke is lost.</li>
<li>Same exact spot? A fixed tie-break (e.g. by user ID) decides whose letter comes first, the same way everywhere.</li></ol>
<p>A CRDT gives the same guarantee without a central order, which is good for offline editing.</p>`,
    mistakes: ["Last-write-wins on the whole document", "Locking the document while one person types", "No snapshots (replaying a million ops to open a doc)"],
    reading: [
      ["Design Google Docs (Hello Interview)", HI + "problem-breakdowns/google-docs"],
      ["CRDT resources (crdt.tech)", "https://crdt.tech/"],
      ["How Figma's multiplayer technology works (Figma blog)", "https://www.figma.com/blog/how-figmas-multiplayer-technology-works/"],
    ],
  },
  23: {
    concept: `<p>A scheduler stores jobs with a <b>next run time</b> and hands due jobs to workers.</p>
<p>Only one scheduler should hand out jobs at a time, or jobs run twice. <b>Leader election</b> picks one: the scheduler instances compete for a lease in a consensus service (ZooKeeper, etcd; under the hood, algorithms like Raft). If the leader dies, its lease expires and another takes over.</p>
<p class="analogy">One student holds the class register. If they're absent, the teacher hands it to the next one.</p>`,
    requirements: {
      functional: ["Create one-off and recurring (cron) jobs", "Run them at the right time", "Retry failures", "See status and history"],
      nonfunctional: ["On time (example: within 2 s)", "Many jobs", "No job is ever lost", "Survives machine failures"],
    },
    api: `POST /jobs   { "schedule": "0 9 * * *" | "run_at": "…", "task": "send_report", "payload": {…} }
GET  /jobs/{id}/runs   → [{ run_time, status, attempts }]`,
    data: `jobs(id, schedule, task, payload)
executions(job_id, run_time, status, attempt, worker_id, lease_until)
  INDEX on (status, run_time)`,
    diagram: `flowchart TD
  API[Jobs API] --> DB[(Jobs + executions DB)]
  L[Leader scheduler] -->|due in next few min| DB
  L --> Q[[Ready queue]]
  Q --> W[Workers]
  W -->|claim, heartbeat, status| DB
  SB[Standby scheduler] -.waits for lease.-> LE[(Lease in etcd / ZooKeeper)]
  L --> LE`,
    deepdives: [
      ["Two layers", "The database holds everything. Every minute, the leader moves executions due soon into a fast timed queue (a Redis sorted set by time, or a delay queue), so workers aren't scanning the database."],
      ["Worker dies mid-job", "Workers heartbeat and hold a <b>lease</b>. If the lease runs out, the execution goes back to the queue for another worker."],
      ["Retries", "Exponential backoff, a maximum number of attempts, then a dead-letter queue and an alert."],
    ],
    answer: `<p>Say it honestly: <b>exactly-once execution isn't guaranteed</b> in a distributed system. A worker can finish the work and crash before saying so. Get <b>effectively once</b>:</p>
<ol><li><b>Claim atomically</b>: <code>UPDATE executions SET status='running', worker=?, lease_until=now()+30s WHERE id=? AND status='queued'</code>. Only one worker wins.</li>
<li>If the worker dies, the lease expires and someone retries. So the task must be <b>idempotent</b> (key = job ID + run time), and a rerun does no double damage.</li>
<li>Use a <b>fencing token</b> from the leader's lease, so an old leader that wakes up can't hand out jobs.</li></ol>`,
    mistakes: ["Several schedulers with no leader", "Polling the whole jobs table every second", "Claiming 'exactly once' without idempotent tasks"],
    reading: [
      ["Design a distributed job scheduler (Hello Interview)", HI + "problem-breakdowns/job-scheduler"],
      ["The Raft consensus algorithm", "https://raft.github.io/"],
      ["The Chubby lock service (Google Research)", "https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/"],
    ],
  },
  24: {
    concept: `<p><b>Time-series data</b> is (metric name, tags, timestamp, value), e.g. <code>cpu{host=web-3} 10:00:05 71%</code>. It's almost all writes, appended in time order.</p>
<ul><li>Compress hard: timestamps and values change little, so store differences (the Gorilla paper's trick).</li>
<li><b>Downsample</b> old data: keep 10-second points for days, 5-minute averages for a year.</li>
<li>Watch <b>cardinality</b>: a tag like user_id creates millions of series and sinks the system.</li></ul>
<p class="analogy">A hospital heart monitor: one number per moment, drawn as a line, and an alarm if it crosses a limit.</p>`,
    requirements: {
      functional: ["Collect metrics from many servers", "Dashboards over time ranges", "Alert rules on thresholds"],
      nonfunctional: ["Very high write rate (example: 10M points a second)", "Recent data is fast to query", "Alerts are timely", "Retention (example: raw 15 days, rollups 1 year)"],
    },
    api: `POST /ingest   [ { metric, tags, ts, value }, … ]   (batched by agents)
GET  /query?metric=cpu&tags=host:web-3&from=…&to=…&step=1m
POST /alerts   { expr: "avg(cpu) > 90", for: "30s", notify: "oncall" }`,
    data: `Series ID = hash(metric + tags) → shard
Recent hours: in memory, compressed
Older: compressed blocks in blob storage, plus rollups`,
    diagram: `flowchart TD
  AG[Agents on servers] --> IG[Ingest gateway]
  IG --> K[[Stream]]
  K --> TW[TSDB writers]
  TW --> TS[(Time-series storage)]
  DS[Dashboards] --> QS[Query service]
  QS --> TS
  K --> AE[Alert evaluator]
  AE --> NT[Notifications]`,
    deepdives: [
      ["Push or pull?", "Agents can push batches, or the system can pull (Prometheus scrapes each target). Pull spots dead targets easily; push works through firewalls and for short jobs."],
      ["Cardinality", "Limit tag values per metric and reject unbounded tags (user IDs, request IDs). This is the most common real-world failure."],
      ["Downsampling", "Background jobs roll raw points into 1-minute and 1-hour summaries (min, max, avg, count), and old raw data is deleted."],
    ],
    answer: `<ol><li>Evaluate alerts <b>on the stream</b>, not by querying the database on a timer.</li>
<li>The alert evaluator reads the ingest stream (partitioned by series), keeps a short rolling window in memory, and checks each rule as points arrive.</li>
<li>Agents flush often (example: every 5 s), so data is never more than a few seconds old.</li>
<li>Alerts go out through a queue to the notification system.</li>
<li>Trade-off: a longer "for: 30s" means fewer false alarms but slower alerts. And alert on <b>no data</b> too: a dead server sends nothing.</li></ol>`,
    mistakes: ["Storing each point as a row in a normal SQL table", "Unbounded tags (user_id)", "Alerts that poll the database every minute"],
    reading: [
      ["Design metrics monitoring (Hello Interview)", HI + "problem-breakdowns/metrics-monitoring"],
      ["Gorilla: Facebook's in-memory time-series database (VLDB paper)", "https://www.vldb.org/pvldb/vol8/p1816-teller.pdf"],
      ["Prometheus overview", "https://prometheus.io/docs/introduction/overview/"],
    ],
  },
  25: {
    concept: `<p>A language model runs on GPUs and writes its answer <b>one token at a time</b> (a token is roughly a word piece).</p>
<ul><li><b>Prefill</b>: the model reads the whole prompt at once. <b>Decode</b>: it generates tokens one by one.</li>
<li>The <b>KV cache</b> keeps the model's working memory of the conversation in GPU memory, so it doesn't re-read everything for each new token.</li>
<li><b>Batching</b> runs many users' requests on one GPU together; that's what makes it affordable.</li>
<li>Tokens are <b>streamed</b> to the user as they're made (Server-Sent Events).</li></ul>
<p class="analogy">A chef cooking many orders on one big stove, and sending each dish out bite by bite as it's ready.</p>`,
    requirements: {
      functional: ["Send a message and get a streamed reply", "Keep conversation history", "Choose between models"],
      nonfunctional: ["Fast first token (example: under 1 s)", "Fair when busy", "GPUs are expensive, so keep them busy", "Highly available"],
    },
    api: `POST /conversations/{id}/messages   { "text": "…", "model": "…" }
  → text/event-stream:  data: {"token":"Hel"} … data: [DONE]
GET  /conversations/{id}           → history`,
    data: `conversations(id, user_id, title, created_at)
messages(conversation_id, seq, role, text)
usage(user_id, window, tokens_used)          for token-based limits
KV cache: in GPU memory, only while a request is being generated`,
    diagram: `flowchart TD
  C[Client] --> GW[API gateway: auth + token limits]
  GW --> CH[Chat service]
  CH --> DB[(Conversations DB)]
  CH --> RQ[[Request queue per model + priority]]
  RQ --> SC[Scheduler]
  SC --> G1[GPU server: batch of requests]
  SC --> G2[GPU server]
  G1 -.tokens stream.-> CH
  CH -.SSE.-> C`,
    deepdives: [
      ["Continuous batching", "Don't wait for a whole batch to finish: as one request ends, slot a new one in at the next step. Systems like vLLM do this, and manage the KV cache in pages to fit more users per GPU."],
      ["Limit by tokens, not requests", "One request can be 10 tokens or 100K. Rate-limit and bill by tokens."],
      ["Long chats", "Re-use the cached prefix of a conversation (prompt/prefix caching) and trim or summarise very old turns to stay within the context limit."],
    ],
    answer: `<p>GPUs are the bottleneck and can't be added in seconds. So <b>shape the demand</b>:</p>
<ol><li><b>Admission control</b>: queue requests by priority and plan. When the queue is too long, say "busy, try again", or offer a smaller, faster model, instead of falling over.</li>
<li><b>Per-user token limits</b>, so a few heavy users can't starve everyone.</li>
<li><b>Continuous batching</b> to pack many users onto each GPU.</li>
<li>Route to regions or pools with spare capacity; autoscale, knowing new GPUs take minutes.</li>
<li><b>Stream</b> tokens, so even a slow answer shows progress at once.</li></ol>`,
    mistakes: ["Rate-limiting by requests instead of tokens", "Waiting for the full answer before sending anything", "No plan for when GPUs are full"],
    reading: [
      ["Design ChatGPT (Hello Interview)", HI + "problem-breakdowns/chatgpt"],
      ["PagedAttention / vLLM paper (arXiv)", "https://arxiv.org/abs/2309.06180"],
      ["Server-Sent Events (MDN)", "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events"],
    ],
  },
  26: {
    concept: `<p>Users submit <b>untrusted code</b>, so you run it in a <b>sandbox</b>: an isolated box with strict limits.</p>
<ul><li>A container with no network, a read-only file system, and caps on CPU, memory, processes and time.</li>
<li>For stronger isolation: a user-space kernel (gVisor) or a tiny VM per run (e.g. Firecracker).</li></ul>
<p class="analogy">Letting a stranger cook in a fireproof test kitchen, with a timer that cuts the gas.</p>`,
    requirements: {
      functional: ["View problems", "Submit code in several languages", "See pass/fail per test and the runtime", "Contests with a leaderboard"],
      nonfunctional: ["Secure: user code can't touch anything else", "Results in a few seconds", "Handle contest spikes"],
    },
    api: `POST /problems/{id}/submissions   { "lang": "python", "code": "…" }  → { submission_id }
GET  /submissions/{id}             → { status: "queued" | "running" | "accepted" | "wrong_answer" | "tle", … }`,
    data: `problems(id, title, statement, limits)
test_cases: input/output files in blob storage
submissions(id, user_id, problem_id, lang, status, runtime_ms, memory_kb)`,
    diagram: `flowchart TD
  U[User] --> API[Submission API]
  API --> Q[[Submission queue]]
  Q --> JW[Judge workers]
  JW --> SB[Sandbox per run]
  SB -->|results| JW
  JW --> DB[(Submissions DB)]
  U -.poll / push.-> API`,
    deepdives: [
      ["Contest spikes", "The queue absorbs the burst; workers autoscale. Keep warm sandboxes ready for each language so start-up isn't the slow part."],
      ["Leaderboard", "A Redis sorted set by score and time (see Game leaderboard)."],
      ["Fair timing", "Run on dedicated CPU cores and compare against reference solutions, so noisy neighbours don't decide a TLE."],
    ],
    answer: `<ol><li>A <b>wall-clock timeout</b> per test case (example: 2 s) and a <b>CPU time</b> limit. When exceeded, kill the sandbox and report "Time Limit Exceeded".</li>
<li>Also cap <b>memory</b> (out-of-memory kill), the <b>number of processes</b> (stops fork bombs) and output size, and block the network.</li>
<li>Use a <b>fresh, clean sandbox</b> for every run, so nothing leaks between users.</li>
<li>The worker survives; only the sandbox dies. The queue moves on.</li></ol>`,
    mistakes: ["Running code directly on the worker machine", "Only a time limit (no memory or process caps)", "Reusing a dirty sandbox between users"],
    reading: [
      ["Design LeetCode (Hello Interview)", HI + "problem-breakdowns/leetcode"],
      ["gVisor documentation", "https://gvisor.dev/docs/"],
      ["Docker security (Docker docs)", "https://docs.docker.com/engine/security/"],
    ],
  },
};

for (const d of DESIGNS) if (!d.notes && MORE[d.id]) d.notes = MORE[d.id];
