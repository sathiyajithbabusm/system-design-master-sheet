// January System Design Sprint 2027 · content
// Written by Tech Pillls. Own words and diagrams. External links were opened and checked on 2026-12-19.
// Numbers marked "example" are interview assumptions, not real company figures.

const SPRINT = {
  start: "2027-01-04",
  xp: { E: 10, M: 20, H: 40, revision: 30, mock: 50 },
  weeks: [
    { n: 1, title: "Building blocks", dates: "Jan 4 – 10", unlock: "2027-01-03" },
    { n: 2, title: "Async & real-time", dates: "Jan 11 – 17", unlock: "2027-01-10" },
    { n: 3, title: "Famous products", dates: "Jan 18 – 24", unlock: "2027-01-17" },
    { n: 4, title: "Hard rounds + mock day", dates: "Jan 25 – 31", unlock: "2027-01-24" },
  ],
};

const HI = "https://www.hellointerview.com/learn/system-design/";

const DAYS = [
  // ───────────────────────────── WEEK 1 ─────────────────────────────
  {
    id: 1, week: 1, date: "Jan 4", concept: "APIs & HTTP", design: "URL shortener", level: "E",
    followup: "One link goes viral. Now what?",
    notes: {
      concept: `<p>Every web request is a short letter. The client writes a <b>method</b> (GET, POST, PUT, DELETE), a <b>path</b> (<code>/urls/abc</code>), some <b>headers</b> and maybe a <b>body</b>. The server writes back a <b>status code</b> and a body.</p>
<p class="analogy">Think of a restaurant order slip. The waiter (HTTP) always carries the same kind of slip. The kitchen answers "here it is" (200), "we don't have that" (404), or "that dish moved to table 5" (301/302).</p>
<p><b>REST</b> just means: name things as nouns (<code>/urls</code>), and let the method say the verb.</p>`,
      requirements: {
        functional: ["Create a short link from a long URL", "Visiting the short link redirects to the long URL", "Optional: custom alias, expiry date"],
        nonfunctional: ["Redirects are fast (example target: under 100 ms)", "Highly available: a dead link breaks someone's page", "Read-heavy (example: 100 redirects per 1 create)", "Every short code is unique"],
      },
      api: `POST /urls        { "long_url": "...", "alias"?: "...", "expires_at"?: "..." }
                  → 201 { "short_url": "https://sho.rt/aZ3kP9q" }
GET  /{code}      → 302  Location: <long_url>`,
      data: `urls
  code        PK   "aZ3kP9q"
  long_url         "https://..."
  owner_id
  created_at
  expires_at       (nullable)`,
      diagram: `flowchart TD
  U[Browser] --> LB[Load balancer]
  LB --> A[App servers]
  A -->|1. look up code| C[(Cache)]
  A -->|2. on miss| D[(Database)]
  A -->|create: next ID| G[ID generator]
  A -.click event.-> Q[[Queue]] -.-> AN[Analytics]`,
      deepdives: [
        ["How do we make the short code?", "Take a global counter and write it in <b>base62</b> (a–z, A–Z, 0–9). 7 characters give 62⁷ ≈ 3.5 trillion codes. Each app server grabs a <b>batch</b> of IDs (say 1,000 at a time) so the counter is not a hot spot. Hashing the long URL also works, but then you must handle collisions."],
        ["301 or 302?", "<b>301</b> (permanent) lets browsers cache the redirect, so you get less traffic but lose click counts. <b>302</b> (temporary) sends every click through you, so analytics stay correct. Say which one you pick and why."],
        ["Where does the speed come from?", "Redirects are reads of a tiny row that never changes. Put <code>code → long_url</code> in a cache. Most requests never touch the database."],
      ],
      answer: `<p>A viral link is a <b>hot key</b>: millions of reads for one row.</p>
<ol><li>It's already in the cache, so the database is safe.</li>
<li>Add a tiny <b>in-memory cache on each app server</b> for the hottest codes, so even the cache cluster isn't hammered by one key.</li>
<li>Let a <b>CDN / edge</b> serve the redirect with a short <code>Cache-Control</code> time, so most clicks never reach you at all.</li>
<li>Never count clicks with a database write per click. Send click events to a <b>queue</b> and count them in batches.</li></ol>`,
      mistakes: ["Truncating an MD5 hash with no collision check", "Writing analytics to the database on every click", "Forgetting expiry and clean-up"],
      reading: [
        ["Design a URL shortener (Hello Interview)", HI + "problem-breakdowns/bitly"],
        ["An overview of HTTP (MDN)", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview"],
        ["System Design Primer (GitHub)", "https://github.com/donnemartin/system-design-primer"],
      ],
    },
  },
  {
    id: 2, week: 1, date: "Jan 5", concept: "SQL vs NoSQL · indexes", design: "Pastebin", level: "E",
    followup: "Pastes must expire. How?",
    notes: {
      concept: `<p><b>SQL</b> databases store rows in tables with a fixed schema. They give you joins and transactions. <b>NoSQL</b> stores (key-value, document, wide-column) give up some of that to spread data over many machines easily.</p>
<p>Pick by <b>how you read the data</b>, not by fashion. "Get one thing by its ID" works well anywhere.</p>
<p class="analogy">An <b>index</b> is the index at the back of a book. You find "caching, page 212" without reading every page. The price: every new page also means updating the index.</p>`,
      requirements: {
        functional: ["Create a paste (text) and get a link", "Read a paste by its ID", "Pastes can expire; optional unlisted/private"],
        nonfunctional: ["Many more reads than writes", "Durable: a saved paste must not vanish", "Large pastes allowed (example: up to 10 MB)"],
      },
      api: `POST /pastes      { "content": "...", "expires_in": "1d" }  → 201 { "id": "k3Pq9" }
GET  /pastes/{id}  → 200 content   |  404 if missing or expired`,
      data: `pastes (metadata, in the database)
  id          PK
  object_key       → where the text lives in blob storage
  size_bytes
  created_at
  expires_at       INDEXED (for clean-up)`,
      diagram: `flowchart TD
  U[Client] --> A[App servers]
  A -->|metadata| D[(Database)]
  A -->|text| S[(Blob storage)]
  S --> CDN[CDN for popular pastes]
  J[Clean-up job] -->|expires_at index| D
  J --> S`,
      deepdives: [
        ["Why not put the text in the database?", "Big blobs make rows heavy, backups slow and caches useless. Keep <b>metadata in the database</b> and the <b>text in blob storage</b>. The row just points to it."],
        ["SQL or NoSQL here?", "Access is \"get by ID\", so both work. A key-value store scales out simply. SQL is fine at moderate scale and gives you easy queries for admin tools. Saying this trade-off out loud is the point."],
        ["Which indexes?", "The primary key on <code>id</code> for reads. An index on <code>expires_at</code> so the clean-up job finds old pastes without scanning the whole table."],
      ],
      answer: `<p>Use two layers, because clean-up is never instant:</p>
<ol><li><b>Check on read</b>: if <code>expires_at</code> is in the past, return 404, even if the row still exists.</li>
<li><b>Delete in the background</b>: a job uses the <code>expires_at</code> index to delete old rows in small batches. Or use the database's built-in TTL feature if it has one.</li>
<li>Let a <b>lifecycle rule</b> in blob storage delete the old text files.</li></ol>
<p>Built-in TTL deletes can lag behind the expiry time, which is why the read check matters.</p>`,
      mistakes: ["Storing 10 MB blobs inside database rows", "A clean-up job that scans the whole table", "Relying only on TTL and serving expired pastes"],
      reading: [
        ["Use The Index, Luke (free book on indexes)", "https://use-the-index-luke.com/"],
        ["S3 lifecycle rules (AWS docs)", "https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html"],
        ["System Design in a Hurry (Hello Interview)", HI + "in-a-hurry/introduction"],
      ],
    },
  },
  {
    id: 3, week: 1, date: "Jan 6", concept: "Caching", design: "Game leaderboard", level: "M",
    followup: "10M players. Live rank?",
    notes: {
      concept: `<p>A <b>cache</b> keeps hot answers in fast memory so you don't recompute or re-read them.</p>
<ul><li><b>Cache-aside</b>: the app checks the cache, and on a miss reads the database and fills the cache. This is the most common pattern.</li>
<li><b>Write-through</b>: write to the cache and the database together.</li>
<li><b>Write-back</b>: write to the cache now and the database later. Fast, but you can lose data.</li></ul>
<p>Every cache needs a <b>TTL</b> and an <b>eviction</b> rule (often LRU, "least recently used").</p>
<p class="analogy">Your most-used spices sit on the counter. The rest stay in the store room.</p>`,
      requirements: {
        functional: ["Update a player's score after each game", "Show the top 10", "Show my rank and the players around me"],
        nonfunctional: ["Ranks update within seconds", "Reads are very fast", "Example scale: 10M players"],
      },
      api: `POST /scores            { "player_id": 42, "delta": 15 }
GET  /leaderboard/top?n=10
GET  /leaderboard/rank/42  → { "rank": 18233, "score": 9120, "around": [...] }`,
      data: `Database (source of truth):  scores(player_id PK, score, updated_at)
Redis sorted set "lb:global":  member = player_id, score = score`,
      diagram: `flowchart TD
  G[Game servers] -->|new score| A[Score service]
  A -->|save| D[(Database)]
  A -->|ZINCRBY| R[(Redis sorted set)]
  U[Players] --> Q[Leaderboard API]
  Q -->|ZREVRANGE / ZREVRANK| R`,
      deepdives: [
        ["Why a sorted set?", "A Redis sorted set keeps members ordered by score. Adding a score and asking for a rank both take <b>O(log N)</b>. <code>ZREVRANGE 0 9</code> gives the top 10. <code>ZREVRANK</code> gives my rank."],
        ["What if Redis restarts?", "Redis here is a fast <b>index</b>, not the source of truth. Rebuild it from the database. Turn on persistence and replicas so that rarely happens."],
        ["Ties and daily boards", "Break ties with time (earlier wins) by packing it into the score. For daily or weekly boards, use one key per period (<code>lb:2027-01-06</code>) with a TTL."],
      ],
      answer: `<p>10M members fit in one sorted set (example: about 100 bytes each ≈ 1 GB of memory), and each update or rank lookup is O(log N). So:</p>
<ol><li>Keep <b>one sorted set</b> per leaderboard on a strong node, and serve reads from <b>replicas</b>.</li>
<li>Don't shard by player: that breaks global rank, because each shard only knows its own players.</li>
<li>If it outgrows one node: give the <b>exact top-N</b> from the sorted set, and for everyone else an <b>approximate rank</b> from score buckets ("top 4%"). Players far down the list rarely need an exact number.</li></ol>`,
      mistakes: ["Running ORDER BY score on the database for every request", "Treating the cache as the only copy of the scores", "Sharding the sorted set by player and losing global rank"],
      reading: [
        ["Sorted sets (Redis docs)", "https://redis.io/docs/latest/develop/data-types/sorted-sets/"],
        ["Caching (Hello Interview)", HI + "core-concepts/caching"],
        ["Key eviction (Redis docs)", "https://redis.io/docs/latest/develop/reference/eviction/"],
      ],
    },
  },
  {
    id: 4, week: 1, date: "Jan 7", concept: "Load balancing", design: "Rate limiter", level: "M",
    followup: "Across 50 servers?",
    notes: {
      concept: `<p>A <b>load balancer</b> spreads requests over many servers and stops sending to the ones that fail their <b>health checks</b>.</p>
<ul><li><b>L4</b> balancers route by IP and port. <b>L7</b> balancers can route by URL, header or cookie.</li>
<li>Common rules: round robin, least connections, or hash by user (the same user always lands on the same server).</li></ul>
<p class="analogy">A supermarket helper who sends you to the shortest checkout, and closes the lane whose till is broken.</p>`,
      requirements: {
        functional: ["Limit requests per user / API key / IP (example: 100 per minute)", "Over the limit → 429 Too Many Requests, with Retry-After"],
        nonfunctional: ["Adds only a few milliseconds", "Correct across many servers", "Keeps working if a part fails"],
      },
      api: `Runs as middleware in the API gateway, before your service.
Response headers:  X-RateLimit-Remaining: 12
Over the limit:    429  Retry-After: 30`,
      data: `Redis, one key per user and window:
  rl:{user_id}            → tokens left + last refill time  (token bucket)
  rl:{user_id}:{minute}   → counter with TTL                (fixed window)`,
      diagram: `flowchart TD
  U[Clients] --> LB[Load balancer]
  LB --> G1[Gateway 1]
  LB --> G2[Gateway 2]
  LB --> G3[Gateway …50]
  G1 & G2 & G3 -->|atomic check| R[(Shared Redis)]
  G1 & G2 & G3 --> S[Your service]`,
      deepdives: [
        ["Which algorithm?", "A <b>fixed window</b> counter is simple, but lets a burst through at the window edge. A <b>sliding window</b> is fairer. A <b>token bucket</b> allows short bursts but caps the average rate, and is the most common answer. Know at least two."],
        ["Where does it run?", "In the API gateway or middleware, so every service is protected the same way, and bad traffic is dropped before it costs anything."],
        ["Fail open or fail closed?", "If the limiter's store is down, do you let traffic through (fail open) or block it (fail closed)? For most APIs, fail open with a local backup limit. For login or payment endpoints, fail closed."],
      ],
      answer: `<p>If each of the 50 servers counts on its own, a user spread across them gets up to <b>50× the limit</b>. Options:</p>
<ol><li><b>Shared counter</b>: every server checks one Redis using an atomic operation (<code>INCR</code> + <code>EXPIRE</code>, or a Lua script for a token bucket). It's correct, but costs one network hop.</li>
<li><b>Shard Redis by user key</b>, so no single Redis node is the bottleneck.</li>
<li><b>Sticky routing</b>: the load balancer hashes the user to the same server, so local counters work. But counts reset when servers are added or removed.</li>
<li>To save latency: keep a <b>local count and sync with Redis</b> every few hundred milliseconds. You trade a little accuracy for speed.</li></ol>`,
      mistakes: ["Counting in each server's memory with no shared state", "Read-then-write without atomicity (race conditions)", "No plan for when Redis is down"],
      reading: [
        ["Scaling your API with rate limiters (Stripe)", "https://stripe.com/blog/rate-limiters"],
        ["Load balancing, interactive (samwho)", "https://samwho.dev/load-balancing/"],
        ["Design a distributed rate limiter (Hello Interview)", HI + "problem-breakdowns/distributed-rate-limiter"],
      ],
    },
  },
  {
    id: 5, week: 1, date: "Jan 8", concept: "Replication · consistency", design: "Distributed cache", level: "M",
    followup: "A node dies. Lost data?",
    notes: {
      concept: `<p><b>Replication</b> keeps copies of data on several machines.</p>
<ul><li><b>Leader–follower</b>: writes go to the leader and are copied to followers. The most common setup.</li>
<li><b>Synchronous</b> copying is safe but slow. <b>Asynchronous</b> is fast but can lose the last few writes.</li>
<li><b>Strong consistency</b>: every read sees the latest write. <b>Eventual</b>: reads catch up a moment later.</li></ul>
<p><b>CAP</b>, simply: when the network between machines breaks, you must choose between answering (Availability) and being correct (Consistency).</p>
<p class="analogy">A shop's price list copied to every branch. If the phone line to one branch breaks, that branch either stops selling (consistent) or keeps selling at maybe-old prices (available).</p>`,
      requirements: {
        functional: ["get / set / delete a key, with a TTL", "Evict old keys when memory is full"],
        nonfunctional: ["Very low latency (example: under 1 ms inside the data centre)", "Scales by adding nodes", "Survives a node failure"],
      },
      api: `GET    /cache/{key}
PUT    /cache/{key}   { "value": "...", "ttl": 300 }
DELETE /cache/{key}
(In practice a client library talks to the nodes directly.)`,
      data: `Each node: hash map + LRU list in memory
Client:    hash(key) → which node (consistent hashing, tomorrow's topic)
Each shard: 1 primary + 1-2 replicas`,
      diagram: `flowchart TD
  A[App + cache client] -->|hash key| P1[(Shard 1 primary)]
  A --> P2[(Shard 2 primary)]
  P1 -.async copy.-> R1[(Shard 1 replica)]
  P2 -.async copy.-> R2[(Shard 2 replica)]
  A -->|on miss| DB[(Database)]`,
      deepdives: [
        ["Cache stampede", "A hot key expires and 10,000 requests hit the database at once. Fixes: let <b>one request rebuild</b> the value while the others wait (request coalescing), and add random <b>jitter</b> to TTLs so keys don't expire together."],
        ["Keeping the cache fresh", "On write: update the database, then <b>delete</b> the cache key (don't update it, which avoids races), and keep TTLs as a safety net."],
        ["Hot keys", "One key far busier than the rest. Copy it to several nodes or keep it in each app server's local memory for a few seconds."],
      ],
      answer: `<p>First, say the key point out loud: <b>a cache is allowed to lose data</b>. The database is the source of truth.</p>
<ol><li>With replicas: <b>promote a replica</b> to primary. Async copying may lose the last few writes, which is fine for a cache.</li>
<li>Without replicas: that node's keys become <b>misses</b> and are re-read from the database.</li>
<li>Protect the database from the sudden wave of misses: consistent hashing moves only that node's ~1/N of keys, request coalescing stops duplicate reloads, and you can warm a new node before it takes traffic.</li></ol>`,
      mistakes: ["Treating the cache as durable storage", "Updating the cache on write instead of deleting the key", "Every key with the same TTL (they all expire together)"],
      reading: [
        ["Scaling Memcache at Facebook (paper, USENIX)", "https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf"],
        ["Consistency models (Jepsen)", "https://jepsen.io/consistency"],
        ["Design a distributed cache (Hello Interview)", HI + "problem-breakdowns/distributed-cache"],
      ],
    },
  },
  {
    id: 6, week: 1, date: "Jan 9", concept: "Sharding · consistent hashing", design: "Key-value store", level: "H",
    followup: "Add a node, no downtime?",
    notes: {
      concept: `<p><b>Sharding</b> splits data across machines by key. The naive way, <code>hash(key) % N</code>, breaks when N changes: almost every key moves.</p>
<p><b>Consistent hashing</b> puts servers and keys on a ring. A key belongs to the next server clockwise. Adding a server moves only about <b>1/N</b> of the keys. <b>Virtual nodes</b> (many points per server) spread the load evenly.</p>
<p class="analogy">Seats around a round table: when a new guest sits down, only the neighbour next to them has to share their plate.</p>`,
      requirements: {
        functional: ["put(key, value), get(key)", "Values up to a size limit (example: 1 MB)"],
        nonfunctional: ["Huge scale: add machines to grow", "Always writable (high availability)", "Tunable consistency", "No single point of failure"],
      },
      api: `PUT /kv/{key}   body: value      → 200
GET /kv/{key}                    → 200 value | 404
Optional:  ?consistency=quorum|one`,
      data: `Ring: each physical node owns many virtual-node ranges
Each key is stored on N = 3 nodes (the next 3 clockwise)
On disk: write-ahead log → memtable → SSTables (an LSM tree)`,
      diagram: `flowchart TD
  C[Client] --> CO[Coordinator node]
  CO -->|write| N1[(Node A)]
  CO -->|write| N2[(Node B)]
  CO -->|write| N3[(Node C)]
  N1 <-.gossip.-> N2
  N2 <-.gossip.-> N3`,
      deepdives: [
        ["Quorums", "With N copies, wait for W acks on write and R answers on read. If <b>R + W > N</b> (e.g. 2 + 2 > 3), every read overlaps the latest write. Lower R or W for speed."],
        ["When copies disagree", "Use <b>last-write-wins</b> by timestamp (simple, can drop writes) or <b>version vectors</b> (keep both versions and merge). Fix drift in the background with <b>Merkle trees</b> (anti-entropy)."],
        ["A node is briefly down", "<b>Hinted handoff</b>: a neighbour keeps the write with a note, and passes it on when the node returns."],
      ],
      answer: `<ol><li>The new node joins the ring and takes over some <b>virtual-node ranges</b>. Only about 1/N of the data moves.</li>
<li>For each range, it <b>streams the data</b> from the current owners while they keep serving reads and writes.</li>
<li>During the move, writes for that range go to <b>both</b> old and new owners, so nothing is missed.</li>
<li>When it has caught up, <b>ownership flips</b> (shared through gossip / the membership service). The old copy is deleted later.</li>
<li><b>Throttle</b> the streaming so the live traffic doesn't slow down.</li></ol>`,
      mistakes: ["Using hash % N", "Not saying what happens when copies disagree", "Forgetting the disk layout (WAL, memtable, SSTables)"],
      reading: [
        ["Amazon's Dynamo paper (2007)", "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf"],
        ["Consistent hashing (Hello Interview)", HI + "core-concepts/consistent-hashing"],
        ["System Design Primer (GitHub)", "https://github.com/donnemartin/system-design-primer"],
      ],
    },
  },
  {
    id: 7, week: 1, date: "Jan 10", concept: "Blob storage · CDN", design: "Dropbox", level: "M",
    followup: "Upload fails at 90%?",
    notes: {
      concept: `<p><b>Blob (object) storage</b> stores files as objects: a key plus bytes. It's cheap and very durable, but not a file system you edit in place.</p>
<p>A <b>CDN</b> keeps copies of popular files in servers close to users, so downloads come from nearby, not from your origin.</p>
<p class="analogy">Blob storage is the big warehouse outside the city. The CDN is the corner shop on your street that keeps what people buy most.</p>`,
      requirements: {
        functional: ["Upload and download files", "Sync changes across a user's devices", "Share a file or folder"],
        nonfunctional: ["Large files (example: up to 50 GB)", "Durable: never lose a file", "Uploads can resume", "Downloads are fast everywhere"],
      },
      api: `POST /files/init       { name, size, chunk_hashes[] } → { file_id, upload_urls[] }
PUT  <pre-signed URL>  chunk bytes (straight to blob storage)
POST /files/{id}/done  → commits the file
GET  /changes?cursor=…  → what changed since my last sync`,
      data: `files(file_id PK, owner_id, name, size, version, status)
chunks(file_id, index, hash, object_key)
blob storage: one object per chunk (same hash → stored once)`,
      diagram: `flowchart TD
  D[Desktop app] -->|1. init| M[Metadata service]
  M --> DB[(Metadata DB)]
  D -->|2. chunks via pre-signed URLs| S[(Blob storage)]
  S --> CDN[CDN]
  CDN -->|download| P[Phone]
  M -->|3. notify change| N[Sync service] --> P`,
      deepdives: [
        ["Why chunks?", "Split files into pieces (example: 4–8 MB) with a hash each. You can retry one piece, upload in parallel, and when you edit a big file only the changed chunks are re-sent."],
        ["Why pre-signed URLs?", "The client uploads bytes <b>straight to blob storage</b>. Your servers only handle small metadata calls, not gigabytes of traffic."],
        ["How do other devices find out?", "The metadata service records each new version. Devices listen (long-poll or WebSocket) and then pull only the changed chunks."],
      ],
      answer: `<p>With chunked (multipart) upload, 90% done means 90% <b>saved</b>.</p>
<ol><li>Every chunk is uploaded and acknowledged on its own, under an <b>upload session ID</b>.</li>
<li>On retry, the client asks "which chunks do you already have?" and sends <b>only the missing ones</b>.</li>
<li>Each chunk's <b>hash</b> proves it arrived intact.</li>
<li>The file appears to users only after the final <b>commit</b> step, so nobody sees half a file.</li></ol>
<p>Real-world versions: S3 multipart upload and the open tus resumable-upload protocol.</p>`,
      mistakes: ["Sending a 50 GB file in one request", "Routing file bytes through your API servers", "Showing a file before all chunks are committed"],
      reading: [
        ["Design Dropbox (Hello Interview)", HI + "problem-breakdowns/dropbox"],
        ["Multipart upload (AWS S3 docs)", "https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html"],
        ["Resumable upload protocol (tus.io)", "https://tus.io/protocols/resumable-upload"],
      ],
    },
  },
  // ───────────────────────────── WEEK 2 ─────────────────────────────
  { id: 8, week: 2, date: "Jan 11", concept: "Message queues", design: "Notification system", level: "M", followup: "Never send it twice?" },
  { id: 9, week: 2, date: "Jan 12", concept: "Event streams · Kafka", design: "Ad-click counter", level: "H", followup: "Exact counts for billing?" },
  { id: 10, week: 2, date: "Jan 13", concept: "Idempotency · retries", design: "Payment system", level: "H", followup: "Request timed out. Charge again?" },
  { id: 11, week: 2, date: "Jan 14", concept: "WebSockets · presence", design: "WhatsApp", level: "M", followup: "The user is offline?" },
  { id: 12, week: 2, date: "Jan 15", concept: "Pub/sub fan-out", design: "Live comments", level: "M", followup: "1M viewers on one stream?" },
  { id: 13, week: 2, date: "Jan 16", concept: "Fan-out on write vs read", design: "News feed", level: "M", followup: "A celebrity with 50M followers?" },
  { id: 14, week: 2, date: "Jan 17", concept: "Inverted index", design: "Post search", level: "M", followup: "Find a post from 1 s ago?" },
  // ───────────────────────────── WEEK 3 ─────────────────────────────
  { id: 15, week: 3, date: "Jan 18", concept: "Tries · prefix search", design: "Search typeahead", level: "M", followup: "Under 100 ms per keystroke?" },
  { id: 16, week: 3, date: "Jan 19", concept: "Real-time matching", design: "Uber", level: "H", followup: "Two riders, one driver?" },
  { id: 17, week: 3, date: "Jan 20", concept: "Video upload & streaming", design: "YouTube", level: "H", followup: "Slow phone network?" },
  { id: 18, week: 3, date: "Jan 21", concept: "Contention · locking", design: "Ticketmaster", level: "H", followup: "1M fans, 50K seats, 1 second?" },
  { id: 19, week: 3, date: "Jan 22", concept: "Geospatial index", design: "Yelp (nearby)", level: "M", followup: "Dense city vs empty desert?" },
  { id: 20, week: 3, date: "Jan 23", concept: "Crawling at scale", design: "Web crawler", level: "M", followup: "Don't crawl a site to death?" },
  { id: 21, week: 3, date: "Jan 24", concept: "Top-K counting", design: "Trending videos", level: "H", followup: "Top 10 for the last hour?" },
  // ───────────────────────────── WEEK 4 ─────────────────────────────
  { id: 22, week: 4, date: "Jan 25", concept: "Collaborative editing", design: "Google Docs", level: "H", followup: "Two people type the same word?" },
  { id: 23, week: 4, date: "Jan 26", concept: "Scheduling · leader election", design: "Job scheduler", level: "H", followup: "Run each job exactly once?" },
  { id: 24, week: 4, date: "Jan 27", concept: "Time-series data", design: "Metrics monitoring", level: "H", followup: "Alert within 10 s?" },
  { id: 25, week: 4, date: "Jan 28", concept: "LLM serving · streaming", design: "ChatGPT", level: "H", followup: "1M users ask at once?" },
  { id: 26, week: 4, date: "Jan 29", concept: "Sandboxing", design: "LeetCode judge", level: "M", followup: "Someone submits an infinite loop?" },
  {
    id: 27, week: 4, date: "Jan 30", concept: "Revision", design: "Redo your 3 weakest designs", level: "revision",
    special: `<p>Pick the 3 days you ticked last, or felt worst about. For each one, set a 35-minute timer and redo it <b>from a blank page</b>: no peeking at the notes.</p>
<p>Then score yourself 0–2 on each line:</p>
<ul><li>I asked about requirements and scale before drawing anything</li>
<li>My API and data model match the requirements</li>
<li>My diagram has a clear read path and write path</li>
<li>I named at least 2 trade-offs, and what I chose</li>
<li>I answered the follow-up without freezing</li></ul>
<p><b>8+ / 10</b>: ready. <b>Under 6</b>: redo that one again on Jan 31 before the mocks.</p>`,
  },
  {
    id: 28, week: 4, date: "Jan 31", concept: "Mock day", design: "2 mocks × 45 min", level: "mock",
    special: `<p>Two full mocks today. Use a friend, a study group or an online mock partner. One plays the interviewer and reads the script below.</p>
<h4>Interviewer script (45 min)</h4>
<ol><li><b>0–5 min</b>: "Design &lt;pick any sprint question you didn't redo yesterday&gt;." Answer only what they ask.</li>
<li><b>5–10</b>: they should list requirements and do rough numbers. If not, ask "How many users?"</li>
<li><b>10–25</b>: API, data, diagram. Ask "Walk me through one request end to end."</li>
<li><b>25–40</b>: push on one weak spot. Use that day's follow-up question, then "What breaks at 10×?"</li>
<li><b>40–45</b>: "What would you do with one more week?"</li></ol>
<h4>Scorecard (interviewer fills it in)</h4>
<ul><li>Drove the conversation (didn't wait to be led)</li><li>Clear requirements and scale</li><li>Sound high-level design</li><li>Depth on at least one component</li><li>Talked about trade-offs, not only "the answer"</li><li>Calm under the follow-up</li></ul>
<p>Swap roles for mock #2. Then write down your <b>top 3 fixes</b> for February.</p>`,
  },
];
