# Deploying the Starkwell demo

One container, one small droplet, one public link. FastAPI serves both the
API and the built frontend on a single port — see `Dockerfile` and the
`RewritePrefix`/SPA-fallback additions in `api/serving_api.py`.

## 1. Create the droplet

- [DigitalOcean → Create → Droplet](https://cloud.digitalocean.com/droplets/new)
- Image: **Marketplace → Docker** (Docker pre-installed on Ubuntu — skip a
  manual install step)
- Plan: Basic, **Regular SSD, $6/mo (nominally 1 GB RAM / 1 vCPU / 25 GB
  disk)** — plenty for a 244 MB dataset and a single demo container. The
  droplet actually running today reports **~1.9 GB RAM and 48 GB disk** via
  `free -h`/`df -h` — either DigitalOcean has quietly upgraded this tier's
  specs since this was written, or the original numbers here were just off.
  Either way: the memory limits in step 3 are tuned to that *observed*
  1.9 GB, not the nominal 1 GB. If this droplet is ever recreated from
  scratch, re-check `free -h` before assuming those numbers still fit — a
  genuinely 1 GB machine would need them roughly halved.
- Region: closest to who you're sending the link to (SFO3 is closest to Utah)
- Authentication: **SSH key** → paste the public key below (a fresh keypair
  was generated for this specifically, not reused from anywhere else)

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHN/zWGaQTMmjmQakF1iHzORm8/Bg/C2lbyK47gokgD/ starkwell-deploy
```

Create it, then send me the droplet's IP address and I'll handle the rest
over SSH from here (private key is already at `~/.ssh/starkwell_deploy`).

## 2. One-time: the AI search API key

The AI-assisted search fallback (`POST /api/services/ai-search`, see
`api/serving_api.py`) needs an Anthropic API key at runtime. This is a
secret, not a config path like every other `STARKWELL_*` value, so it does
**not** go in the Dockerfile's `ENV` block (that would bake it into the
image's layer history) — it lives in a file only on the droplet, injected at
`docker run` time.

1. Get a key from the [Anthropic Console](https://console.anthropic.com/)
   (requires signing up and adding billing — a human step, not something to
   script).
2. Once, over SSH on the droplet:
   ```bash
   echo "STARKWELL_ANTHROPIC_API_KEY=sk-ant-..." > /root/starkwell.env
   chmod 600 /root/starkwell.env
   ```
3. That's it — every `docker run` below reads it via `--env-file`. Without
   this file, the feature just stays off (`enabled: false` in the API
   response) rather than failing; nothing else about the site needs it.

## 2b. One-time: persistent data directory

Everything inside the container is wiped on every `docker rm` (every
redeploy, every rollback) — until 2026-09-17, that included absolutely
everything the app ever wrote, because nothing was ever mounted from the
host. The first thing that actually needed to survive a redeploy was
zero-result search logging (see `api/serving_api.py`'s `_log_search_miss`),
so this now exists and every `docker run` below mounts it in:
```bash
mkdir -p /root/starkwell-data
```
`-v /root/starkwell-data:/app/data-writable` maps that host directory into
the container at `/app/data-writable`. Anything the app needs to persist
long-term (this search-miss log now, a future reviews table, etc.) goes
there, never in the container's own writable layer or in `/tmp` (which is
still fine for the ephemeral DuckDB query cache — that's *supposed* to reset
on every restart, see `db()`).

## 3. What happens next (for reference — I'll run these)

```bash
# From the repo root, package the project (data is already staged locally by
# deploy/package_data.ps1) and copy it to the droplet — no rsync on this
# machine, so a tarball over scp instead
tar --exclude node_modules --exclude dist --exclude .git --exclude utah_pricing \
    --exclude '*.make' --exclude '*.zip' -czf /tmp/starkwell.tar.gz .
scp -i ~/.ssh/starkwell_deploy /tmp/starkwell.tar.gz root@<DROPLET_IP>:/root/

# On the droplet: unpack and build
ssh -i ~/.ssh/starkwell_deploy root@<DROPLET_IP> \
  "mkdir -p /root/starkwell && tar -xzf /root/starkwell.tar.gz -C /root/starkwell && \
   cd /root/starkwell && docker build -t starkwell:new ."
```

Then run `deploy/swap.sh` (below) over SSH to actually put the new image live.

**Shortcut for code-only changes:** `bash deploy/deploy.sh` from the repo root does
all of the above (package the code, copy, build, swap) and probes the live site once a
second while it switches. It prints `SWAP EXIT CODE: 0` on success. It does not resend
the data files.

**Why a separate swap step, not just `docker rm -f` then `docker run`**: that
straight-line sequence has a real failure mode — found the hard way on
2026-09-16, when a redeploy's `docker run` failed (`--env-file` pointed at a
`/root/starkwell.env` that didn't exist on this droplet) *after* the old
container had already been removed, leaving the site down with nothing
running until someone noticed and started a container by hand. The image
itself was fine; the failure was purely in the handoff between old and new.
`swap.sh` starts the new image as a throwaway container on a side port
first, waits for it to actually answer `/api/health`, and only *then* touches
the live container — so a bad image, a missing env file, or any
other startup failure aborts with the old container still running,
untouched, instead of taking the site down.

The script itself lives at `deploy/swap.sh` (copy it to the droplet once,
alongside the repo, at `/root/starkwell/deploy/swap.sh`) rather than being
duplicated here — a copy inline in this doc would inevitably drift out of
sync with the real file. Run it as `bash deploy/swap.sh` from `/root/starkwell`
after `docker build`.

**2026-09-16 addendum, after a second incident the same night**: the first
version of `swap.sh` ran the canary at the *same* `--memory=1400m` cap
alongside the still-running production container — on this droplet's ~1.9GB
of RAM, two containers each capable of using up to 1.4GB is more than the
box has, and it briefly froze the whole machine (SSH included) exactly like
the 2026-09-14 OOM incident below, before `--restart unless-stopped`
recovered the production container on its own once the overload passed. The
fix wasn't rewriting the swap logic — running two copies briefly during a
deploy is inherently going to spike memory on a box this size no matter how
it's sequenced — it was giving the droplet **2GB of swap** (there was
none configured before):
```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab   # persists across reboots
```
This is standard practice for small-memory cloud instances specifically for
this scenario: a transient memory spike now pages to disk (slower, but
survivable) instead of triggering the kernel OOM killer and freezing the
box. If this droplet is ever recreated from scratch, redo this step before
running `swap.sh` for the first time.

That's it — `https://starkwellhealth.com` is then the working public link (see "HTTPS" below; the bare IP now just redirects there). Two things
worth knowing about what `swap.sh` is protecting against, both added
2026-09-14 (the memory cap) and still true after the 2026-09-16 rewrite above:

- **`--memory=1400m` is a hard safety cap**, not a tuning knob to raise
  casually. `api/serving_api.py`'s `prices` table is built once at process
  startup into a file-backed, disk-spilling DuckDB database (see the long
  comment in `db()`) rather than held fully in memory — an earlier version
  materialized it fully in-memory with no realistic cap, used over 1 GB RSS,
  and OOM-killed the droplet in a crash loop that took the whole box
  (including SSH) briefly unresponsive. `--memory=1400m` means a regression
  here gets this ONE container killed and auto-restarted by
  `--restart unless-stopped`, not the whole droplet. Verified peak usage is
  ~650-700 MB; 1400m leaves real headroom without being so loose it stops
  protecting anything.
- **Every container takes ~2-3 minutes to start answering requests** (a
  fresh deploy, or an automatic restart after a crash) — before it starts
  listening at all, `serving_api.py` builds that same materialized table,
  which takes that long on this droplet's single weak vCPU (~30 seconds on a
  normal dev machine). A request during that window gets connection-refused
  immediately rather than hanging, which is deliberate — see the comment
  above `if __name__ == "__main__":` in `serving_api.py`. This is exactly
  why `swap.sh` polls the *canary's* health endpoint before touching
  production instead of assuming `docker run` returning means the app is
  up — the process was previously **do not consider a deploy finished at
  the moment `docker run` returns, poll `/api/health` yourself**; `swap.sh`
  now does that polling as part of the swap itself, on both the canary and
  the final production container.

**Quick backend-only redeploy**: for a change to `api/serving_api.py` alone
(no new data, no frontend change), skip the full tar/scp — `/root/starkwell`
already holds the last full upload, so just push the one file and rebuild.
Docker's layer cache makes this rebuild take well under a minute instead of
several:
```bash
scp -i ~/.ssh/starkwell_deploy api/serving_api.py root@<DROPLET_IP>:/root/starkwell/api/serving_api.py
ssh -i ~/.ssh/starkwell_deploy root@<DROPLET_IP> "cd /root/starkwell && docker build -t starkwell:new ."
# then run deploy/swap.sh on the droplet, same as a full deploy
```

## 4. Rolling back

Every deploy tags the image it's replacing as `starkwell:rollback-<timestamp>`
before swapping (see step 3), so recovering from a bad deploy is just running
an older tag instead of `starkwell:latest`:
```bash
docker images | grep starkwell   # find the rollback tag to use
IMAGE=starkwell:rollback-<timestamp> bash /root/starkwell/deploy/swap.sh
```
That is the same zero-downtime swap, onto the older image.
This is also the fix for the 2026-09-14 outage described above: the bad
image was never re-tagged as `:latest`, so `starkwell:latest` still pointed
at the last known-good build and rolling back was exactly this.

Rollback tags are ~1.5 GB each, and left alone they filled this droplet's
disk (26 of them, 91% full, on 2026-10-03). `swap.sh` therefore now removes
all but the newest 4 after every successful swap, so **you can roll back
about four deploys, not further**; the cleanup runs last and can't fail a
deploy. Worth checking in on occasionally anyway:
```bash
df -h /                                  # keep an eye on free space
docker system df                         # build cache in particular can
                                          # grow to several GB doing nothing
docker builder prune -af                 # always safe — cached layers only
```

## 5. Refreshing the data later

After a monthly rebuild, re-run `deploy/package_data.ps1` locally, then
re-sync and re-build on the droplet (same commands as step 3 — `docker build`
picks up the new files). `/root/starkwell.env` from step 2 already lives on
the droplet and doesn't need to be redone — it survives every future
rebuild.

**Rebuild the facility summary first.** The facility profile page reads
`facility_service_summary.parquet`, a table derived from the serving slice
(`python build_facility_services.py` in `D:\Starkwell`, ~10s). It is not
recomputed on the droplet, so after any rebuild of `service_provider_prices.parquet`
run that script *before* `package_data.ps1`, or the page keeps showing last
month's per-location prices while every other page shows the new ones.

**Same for the price-search summaries.** The price-search page (search, browse
tiles, category list) reads `service_summary.parquet` and
`category_summary.parquet`, built by `python build_service_summary.py` in
`D:\Starkwell` (~1 min). Run it right after `build_facility_services.py`, before
`package_data.ps1`. Without those two files the search endpoints answer 503
rather than falling back to a slow scan of the full table.

**Appointment requests are switched off.** The server refuses them (503) and
the site shows "not live yet" until `STARKWELL_APPOINTMENT_REQUESTS=1` is added
to `/root/starkwell.env`. Don't turn it on until provider claims are verified
and the site is on https (requests carry a patient's name and phone number).

## Reviewing practice claims

Anyone can sign up and claim any location, so a claim is **private until you approve it**
(only approved claims appear on a facility page, and only approved claims can receive
appointment requests). You review them at **https://starkwellhealth.com/admin/claims**:

- Sign in with the admin code. It is `STARKWELL_ADMIN_TOKEN` in `/root/starkwell.env` on the
  droplet; a copy is in `D:\Starkwell\private\admin_code.txt` on your PC (that folder is
  git-ignored and is not part of the OneDrive backup). If the variable is not set, the review
  endpoints answer 404 as if they did not exist. The page keeps the code in the browser tab
  only, so closing the tab signs you out.
- Each claim shows who claimed it, the phone numbers on file for that address (call one and
  confirm), and what the NPI they typed belongs to in the federal registry data (and whether it
  is at the same street address). Approve, "Don't approve" (with an optional note the practice
  can see), or move it back to waiting.
- The same screen has a **Patient reviews** tab. Reviews are anonymous and unverified, so nothing
  is removed automatically: a practice can *Report* a review (with a reason) from its dashboard
  and it shows up under "Reported" for you; "Newest" lets you spot spam without a report. *Hide
  from the site* takes a review off the public page and out of the counts but keeps it, so it can
  be restored; "Dismiss the report" clears the report and keeps the review.
- What a practice can edit once its location is approved (phone, website, hours, insurance note,
  description) goes public immediately, with no second review. The claim card shows what will be
  published and, once approved, when it was last edited, so you can spot-check.
- There is no email alert yet when a claim arrives, so check the page now and then; the count
  on the "Waiting for review" tab is the number to watch.
- To change the admin code: edit `STARKWELL_ADMIN_TOKEN` in `/root/starkwell.env`, then run a
  deploy (the containers read the env file when they start).

## Practice accounts: forgotten passwords

Practices log in at `/provider-login` (passwords are stored only as salted
hashes). There is no automatic reset email yet, so when a practice writes in,
reset it by hand on the droplet:

```bash
python3 /root/starkwell/api/reset_provider_password.py their-email@practice.com
```

It asks for a new password twice, stores a fresh hash, and signs that account
out everywhere. Send the practice the new password through a channel you trust
and ask them to change it.

## Backups of the data that exists nowhere else

Provider accounts, claimed listings, reviews and the activity logs live only in
`/root/starkwell-data` on the droplet; everything else can be rebuilt. A daily
cron job (03:30 UTC) copies them to `/root/starkwell-backups/<date>/` using
SQLite's own backup call, integrity-checks every copy, and keeps 14 days.
Set up once with `bash deploy/install_backup.sh` (already done on 2026-10-05;
safe to re-run). Check `/root/starkwell-backups/backup.log`: each night should
add one "backup ok" line, and a failed integrity check logs "BACKUP FAILED".

Restore: stop the container, copy the dated `*.db` files back into
`/root/starkwell-data/`, start it again.

**Limit:** the backups sit on the same disk as the data, so they protect against
corruption, a bad deploy or an accidental delete, but not against losing the
droplet. For that, turn on DigitalOcean droplet backups (about 20% of the
droplet price) or copy `/root/starkwell-backups` off the server.

## HTTPS (domain `starkwellhealth.com`, set up 2026-10-07)

Registered at Cloudflare Registrar (owner: Starkwell K.K.; account owned by
the company, not an individual). DNS is at Cloudflare: an `A` record for `@`
pointing at the droplet and a `CNAME` for `www`, both **DNS only** (grey
cloud), not proxied.

**Caddy** runs on the droplet (`systemctl status caddy`, config in
`/etc/caddy/Caddyfile`) and owns ports 80 and 443. It gets and renews its
Let's Encrypt certificate by itself (first one expires 2027-01-05 and renews
well before that; nothing to do). It forwards to the app on `127.0.0.1:8080`,
sends `www` and plain `http://` (including the bare IP) to
`https://starkwellhealth.com`.

- **The containers only publish to `127.0.0.1`.** `deploy/swap.sh` uses
  `-p 127.0.0.1:8080:8080` (canary `8081`). Never publish them on a public
  port: that would collide with Caddy and bypass HTTPS.
- **`/root/starkwell.env` has `STARKWELL_TRUSTED_PROXIES=172.17.0.1`.** Requests
  reach the container from Docker's bridge address (`172.17.0.1`), not from
  `127.0.0.1`, so that is the proxy address the app has to trust. Caddy adds the
  visitor's address in `X-Forwarded-For` and ignores a forged one from the
  visitor. Checked live: after 8 bad logins from one visitor the 9th gets 429,
  a forged header doesn't help, and a different visitor is unaffected.
- **Changing the Caddy config:** edit `/etc/caddy/Caddyfile`, run
  `caddy validate --config /etc/caddy/Caddyfile`, then `systemctl reload caddy`.
- **If HTTPS ever breaks and the site must come back fast:** put a one-line
  plain-HTTP config in place so visitors get the site while you investigate:
  `printf ':80 {\n\treverse_proxy 127.0.0.1:8080\n}\n' > /etc/caddy/Caddyfile.fallback && caddy reload --config /etc/caddy/Caddyfile.fallback --adapter caddyfile`
- **Deploys have no downtime** (since 2026-10-07). `swap.sh` starts the new
  image on the spare port (8080 or 8081, whichever is not live), waits for it
  to answer `/api/health` (about 4 minutes), points Caddy at it with a graceful
  reload, checks the site through Caddy over HTTPS, then retires the old
  container. Anything that fails before the switch leaves the live site
  untouched; a failed check after it puts Caddy back on the old container.
  Verified with a probe (one request per second through three swaps): 520 of 521
  succeeded; the one failure was a connection that arrived in the moment Caddy
  reloaded (about a second), so "near-zero" downtime, not literally zero. To see
  which port is live: `grep reverse_proxy /etc/caddy/Caddyfile`. Container
  names are `starkwell-8080` / `starkwell-8081` (the one named plain
  `starkwell` was the pre-swap original).
- **Not yet done:** an HSTS header (tells browsers to always use HTTPS). Add it
  once HTTPS has run cleanly for a while.

## 6. Optional, later, still cheap

- **Domain + HTTPS**: done 2026-10-07, see the "HTTPS" section above.
- Everything above stays at **$6/month total** with no domain.

## Shipping new price data (with the data gate)

Use `bash deploy/ship_data.sh` from the repo root in Git Bash. It does, in order: run the data gate,
package the data, back up the live data file on the server, upload with a checksum, build and swap
the container (`deploy.sh`), check the live row count against the gated data, and save a new baseline.
`--dry-run` stops after the gate and packaging; `--focus key1,key2` prints a detail card for new or
changed services (who counts as matching, evidence mix, price range).

The gate is `D:\Starkwell\data_gate.py`. **A FAIL blocks the upload.** FAILs are known kinds of wrong
number or broken link (dummy rates such as $99,999.98, trainees matched by inference, duplicate or
missing headline rows, stale summaries, old city spellings, a stale places table). WARNs do not block
but are listed: mental-health clinicians counted as matching, odd price spreads, big changes against the
data that is live now, mental-health-heavy places the label table misses. A reviewed warning or failure can be waived
with a reason in `D:\Starkwell\gate_exceptions.json`; waived items still appear in the report.
Reports are kept in `D:\Starkwell\gate_reports\`. Every check exists because that kind of problem
reached the live site once; when you find a new kind, add a check.

Adding or changing a service: edit `shoppable_services.py`, rebuild (build_shoppable, build_serving
--services, build_service_summary, build_facility_services, build_cash_layer, build_behavioral_places),
then `bash deploy/ship_data.sh --dry-run --focus <the new keys>` and read the cards before shipping.
