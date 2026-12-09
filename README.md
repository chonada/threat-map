# [Threat Map](https://chonada.github.io/threat-map/)
A self-updating world map of IP addresses that currently appear on public blacklists. It runs entirely for free on GitHub:

- **GitHub Actions** fetches the feeds about every 30 minutes, geolocates the IPs and writes `threat.json`.
- **GitHub Pages** serves the map page, which reloads the data every 5 minutes.

No server and no database are needed. Running costs are zero for a public repository.

## Data sources

| Source | What it is | Updates |
|---|---|---|
| [IPsum](https://github.com/stamparm/ipsum) | IPs merged from 30+ public blacklists | Daily |
| [SANS ISC DShield](https://isc.sans.edu/) | Volunteer firewall logs: top attacking IPs and probed ports | About hourly |
| [MaxMind GeoLite2](https://dev.maxmind.com/geoip/geolite2-free-geolocation-data) (via `geoip-lite`) | IP-to-location database | Weekly, if you add a key |

A location is where an IP is *hosted*, not where the attacker is. The feeds don't say who was targeted, so the map doesn't draw target arcs.

## Setup (about 5 minutes)

1. **Create a public repository** on GitHub, for example `threat-map`, and push these files to its `main` branch:
   ```bash
   git init && git add . && git commit -m "Threat map"
   git branch -M main
   git remote add origin https://github.com/<you>/threat-map.git
   git push -u origin main
   ```
2. **Turn on Pages:** go to the repo's **Settings → Pages**, and under **Build and deployment → Source** choose **GitHub Actions**.
3. **Run it once:** go to **Actions → Update threat map → Run workflow**. After a minute or two your map is live at `https://<you>.github.io/threat-map/`.

After that it updates itself on a schedule. Scheduled runs on GitHub can start a few minutes late, which is normal.

## Optional extras

**Fresher geolocation (recommended).** `geoip-lite` ships with a database that gets older with each release. To refresh it every week:
1. Create a free account at [maxmind.com](https://www.maxmind.com/en/geolite2/signup) and generate a license key.
2. In the repo, go to **Settings → Secrets and variables → Actions → New repository secret**. Name it `MAXMIND_LICENSE_KEY` and paste the key.

**Copy to your AWS site.** To also serve the map from your own S3 bucket at `/threat-map/`:
1. Create an IAM user whose only permission is to write to that bucket. Example policy:
   ```json
   {"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:PutObject","s3:ListBucket","s3:DeleteObject"],
     "Resource":["arn:aws:s3:::YOUR-BUCKET","arn:aws:s3:::YOUR-BUCKET/threat-map/*"]}]}
   ```
2. Add the repository **secrets** `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
3. Add the repository **variables** `S3_BUCKET` (the bucket name) and, if you're not in Sydney, `AWS_REGION` (the default is `ap-southeast-2`).

If you use CloudFront in front of the bucket, `threat.json` is uploaded with a 60-second cache so updates show up quickly.

## Run locally

```bash
npm install
npm run build     # fetches feeds, writes site/threat.json
npm run serve     # opens http://localhost:8080
```

## Files

```
.github/workflows/update.yml   schedule, build, deploy to Pages (and optionally S3)
scripts/build.js               fetch + geolocate + write site/threat.json
site/index.html                the map page (no build step, no dependencies)
site/land-dots.json            precomputed dot-matrix world map
```

## Good to know

- **The schedule stays on by itself.** GitHub turns off scheduled workflows in a repo with no commits for 60 days. To prevent that, the workflow commits a one-line `.github/heartbeat.txt` once a month.
- **Be polite to the feeds.** DShield asks API users to identify themselves. Add a repository variable `FEED_USER_AGENT`, for example `threat-map (you@example.com)`; the workflow sends it with every request.
- **Bad data is never published.** If fewer than 1,000 IPs can be located, the build fails and the last good map stays live.
