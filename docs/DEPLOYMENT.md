# Deployment

The site is a fully static export (`out/`). No server, database or secrets are needed.

## GitHub Pages (default)

`.github/workflows/deploy-pages.yml` builds with `NEXT_PUBLIC_BASE_PATH=/<repo-name>` on every push to `main` and publishes `out/` to the `gh-pages` branch.
Pages setting: **Settings → Pages → Source: Deploy from a branch → `gh-pages` / `(root)`**.

## Any static host (Netlify, Cloudflare Pages, Vercel static, S3+CloudFront, nginx)

```bash
npm ci
npm run build                  # → out/ (also hashes inline scripts for CSP)
# optional sub-path:  NEXT_PUBLIC_BASE_PATH=/poketrade npm run build
```

Serve `out/` with HTTPS. Both `npm run build` and `npm run build:site` replace the meta CSP's permissive `script-src 'unsafe-inline'` with exact SHA-256 hashes of each generated page's hydration scripts. Do not publish a raw `next build` output without running `node scripts/harden-export-csp.mjs out` afterward. A hosted copy of `out/` can use a response header CSP, but the header must match each page's generated meta CSP (including its script hashes). GitHub Pages cannot set custom response headers or enforce `frame-ancestors`; for anti-framing, use a host that can set CSP headers.

Recommended response headers (copy the page-specific CSP from its meta tag when configuring the header):

```
Content-Security-Policy: [page-specific meta CSP, plus frame-ancestors 'none']
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), geolocation=(), microphone=(self)
X-Frame-Options: DENY
```

Cache: `/_next/static/*` immutable for 1 year; `/data/*.json` short (e.g. 10 min) so catalog updates propagate.

## Updating data in production

Merge the automated "Catalog update" PR (or run `npm run data:update` locally, review `public/data/report.json`, commit). Rollback: `npm run data:rollback -- <version>`, commit, push.
