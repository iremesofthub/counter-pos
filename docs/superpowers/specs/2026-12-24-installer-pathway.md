# Pathway to the Windows Installer

This guide walks you through every step from your current state to downloading or building the Counter Cashier Windows installer (`.exe`).

---

## Overview

| Item | Detail |
|------|--------|
| Installer format | Windows NSIS `.exe` |
| Installer name | `CounterCashier-Setup-<version>.exe` |
| App name | Counter Cashier |
| Version source | Git tags (SemVer) |
| Publish locations | GitHub Releases + Vercel Blob |
| Local build output | `web/release-counter-cashier-v3/` |

---

## Step 0: What Already Exists

These files are already in place on `main`:

| File | Purpose |
|------|---------|
| `web/electron-builder.json` | Installer configuration (NSIS, product name, icon, output dir) |
| `web/scripts/purge_supabase.sql` | One-time Supabase data purge SQL |
| `web/scripts/purge_supabase.sh` | Shell wrapper to run the purge via Supabase REST API |
| `web/.github/workflows/release.yml` | GitHub Actions workflow that builds + publishes on every push to `main` |
| `web/package.json` | Version field (currently `0.1.3`), auto-bumped by the workflow |

---

## Step 1: Make the GitHub Repository Public

The workflow publishes to GitHub Releases, which requires a public repo (or a token with release write access).

1. Go to: **https://github.com/iremesofthub/counter-pos**
2. Click **Settings** → **General** → **Danger Zone** → **Change repository visibility**
3. Select **Public** and confirm.

---

## Step 2: Add Required GitHub Secrets

The workflow needs three secrets. Add them in **Settings → Secrets and variables → Actions**:

| Secret | Value | Notes |
|--------|-------|-------|
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase service role key | Used for the one-time data purge. Found in Supabase Dashboard → Project Settings → API → `service_role` key. |
| `VERCEL_BLOB_TOKEN` | Your Vercel token | Used to upload the installer to Vercel Blob. Generate at vercel.com → Account → Tokens. |
| `DATA_PURGED` | `false` | Guard flag. Set to `true` after the first successful purge to prevent repeat purges. |

---

## Step 3: Push to Trigger the Build

The workflow runs automatically on every push to `main`.

```bash
git add .
git commit -m "chore: prepare for installer release"
git push origin main
```

### What Happens Next

1. **Version job** — Reads the latest git tag (e.g., `v0.1.3`). If no tag exists, defaults to `v0.1.3`. Bumps `package.json` version and commits it back.
2. **Purge job** — Runs once (guarded by `DATA_PURGED`). Deletes all rows from all Supabase tables and `auth.users`.
3. **Build job** — Runs on Windows:
   - Installs Node.js 22 and NSIS
   - Runs `npm ci` and `npm run build` (Next.js production build)
   - Runs `electron-builder --win nsis --config electron-builder.json`
   - Renames output to `CounterCashier-Setup-<version>.exe`
4. **Publish jobs** — Uploads the `.exe` to:
   - GitHub Releases (tagged with the version)
   - Vercel Blob (public URL)

---

## Step 4: Download from GitHub Releases

1. Go to: **https://github.com/iremesofthub/counter-pos/releases**
2. Find the release matching the version you want (e.g., `v0.1.3`)
3. Click **Assets** → `CounterCashier-Setup-0.1.3.exe`
4. Save the file and run it to install Counter Cashier.

### Direct Download Pattern

```
https://github.com/iremesofthub/counter-pos/releases/download/v<version>/CounterCashier-Setup-<version>.exe
```

Example:
```
https://github.com/iremesofthub/counter-pos/releases/download/v0.1.3/CounterCashier-Setup-0.1.3.exe
```

---

## Step 5: Download from Vercel Blob

The workflow also uploads to Vercel Blob. The public URL will be printed in the GitHub Actions run output under the **"Upload to Vercel Blob"** step.

Typical pattern:
```
https://<vercel-blob-domain>/CounterCashier-Setup-<version>.exe
```

Check the latest workflow run at:
**https://github.com/iremesofthub/counter-pos/actions**

Click the most recent run → look for the **Upload to Vercel Blob** step output for the direct URL.

---

## Step 6: Build Locally (Optional)

If you want to build the installer yourself without waiting for GitHub Actions:

```bash
cd web
npm install
npm run build
npx electron-builder --win nsis --config electron-builder.json
```

The installer appears at:
```
web/release-counter-cashier-v3/Counter Cashier Setup 0.1.3.exe
```

Rename it (optional) to match the published naming convention:
```
CounterCashier-Setup-0.1.3.exe
```

---

## Step 7: Versioning & Future Releases

| Action | Result |
|--------|--------|
| Push to `main` with no tags | Version `0.1.3`, installer `CounterCashier-Setup-0.1.3.exe` |
| Create tag `v1.0.0` and push | Version `1.0.0`, installer `CounterCashier-Setup-1.0.0.exe` |
| Create tag `v1.2.3` and push | Version `1.2.3`, installer `CounterCashier-Setup-1.2.3.exe` |

To release a new version:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow detects the tag, builds the installer with that version, and publishes it automatically.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Workflow fails at "Purge Supabase data" | Ensure `SUPABASE_SERVICE_ROLE_KEY` secret is set correctly in GitHub. |
| Workflow fails at "Upload to Vercel Blob" | Ensure `VERCEL_BLOB_TOKEN` secret is set. GitHub Release still succeeds. |
| Installer not found in release assets | Check the workflow run logs — the build step may have failed. |
| Purge runs more than once | Set `DATA_PURGED=true` in GitHub Secrets after the first successful purge. |
| No tag exists | Workflow defaults to `v0.1.3`. Create a tag to override. |

---

## Quick Reference

| Destination | URL Pattern |
|-------------|-------------|
| GitHub Releases page | `https://github.com/iremesofthub/counter-pos/releases` |
| Direct download | `https://github.com/iremesofthub/counter-pos/releases/download/v<VER>/CounterCashier-Setup-<VER>.exe` |
| Workflow status | `https://github.com/iremesofthub/counter-pos/actions` |
| Local output | `web/release-counter-cashier-v3/Counter Cashier Setup <VER>.exe` |
