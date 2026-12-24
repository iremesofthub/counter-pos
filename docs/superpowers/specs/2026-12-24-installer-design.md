# Installer & Version Sync Design

**Intent & Why**
- Provide a Windows installer that always reflects the latest version of the app.
- Ensure the version number is derived automatically from the source repository.
- When the repo is made public, purge all existing user data in Supabase (one‑time purge).
- Publish the installer on both GitHub Releases and Vercel (via Vercel Blob).

**Goals**
- Zero‑manual version bumping.
- Fully automated build on every push to `main` (or the default branch).
- One‑time data purge before the first public release.
- Installer must be signed (optional) and support silent install.

**Non‑Goals**
- No backup of existing Supabase data (explicitly omitted).
- No CI/CD platform beyond a simple GitHub Actions workflow (we’ll create one).

**Constraints**
- Repo is public on GitHub (`https://github.com/intoregaby/...`).
- Supabase project is already configured; we have service‑role key in repository secrets.
- Windows target only (EXE built with NSIS).
- No existing CI/CD; we will add a GitHub Actions workflow.

## Approaches Considered
1. **Electron‑builder + NSIS**
   - Bundles the app (if it’s an Electron app) and creates a signed installer.
   - Pros: Handles auto‑update, easy version sync via `package.json`.
   - Cons: Adds heavy dependencies if the app isn’t Electron.
2. **Inno Setup**
   - Simple script‑based installer, lightweight.
   - Pros: Fast, low overhead.
   - Cons: Requires manual version injection; less native auto‑update.
3. **NSIS with GitHub Actions** *(recommended)*
   - Use `npm version` to bump version based on Git tag, then run NSIS script.
   - Pros: Fully scriptable, works for any Node/TS/JS app, easy to publish to GitHub Releases and Vercel Blob.
   - Cons: Slightly more setup than Inno, but still lightweight.

**Chosen Approach:** Approach 3 – NSIS + GitHub Actions.

## How It Gets Built
1. **Version Derivation**
   - On each push, GitHub Action checks out the repo, runs `git describe --tags --abbrev=0` to get the latest tag.
   - If no tag exists, creates an initial tag `v0.1.0`.
   - Writes the version into `package.json` (or a `VERSION` file) and into the NSIS script via environment variable.
2. **Data Purge (One‑Time)**
   - A separate job runs only on the first push after the repo becomes public.
   - Uses Supabase CLI (`supabase db reset --project-ref <ref>`) or runs a SQL `DELETE FROM public.*;` via the REST admin API.
   - Guarded by a secret flag `DATA_PURGED` to ensure it runs once.
3. **Build Installer**
   - Install NSIS (`makensis`).
   - Run `makensis installer.nsi` which reads the version env var and packages the compiled app files.
4. **Publish Artifacts**
   - Upload the `.exe` as a GitHub Release asset (auto‑create a release with the same version tag).
   - Also upload to Vercel Blob via `vercel blob push <file>` (requires Vercel token stored in secrets).
5. **Trigger on Push**
   - The workflow runs on every push to `main` (or any branch you choose) to keep the installer up‑to‑date.

## Supabase Data Purge Script (One‑Time)
```bash
#!/usr/bin/env bash
# Called from GitHub Action
curl -X POST "https://<project>.supabase.co/rest/v1/rpc/truncate_all" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'
```
(Replace with actual RPC or direct SQL as needed.)

## GitHub Actions Workflow (simplified)
```yaml
name: Build Windows Installer
on:
  push:
    branches: [main]

jobs:
  version:
    runs-on: ubuntu-latest
    outputs:
      version: ${{ steps.get_version.outputs.version }}
    steps:
      - uses: actions/checkout@v4
      - id: get_version
        run: |
          TAG=$(git describe --tags --abbrev=0 || echo "v0.1.0")
          echo "::set-output name=version::$TAG"

  purge-data:
    needs: version
    if: ${{ env.DATA_PURGED != 'true' }}
    runs-on: ubuntu-latest
    steps:
      - name: Purge Supabase data
        run: ./scripts/purge_supabase.sh
      - name: Set flag
        run: echo "DATA_PURGED=true" >> $GITHUB_ENV

  build-installer:
    needs: [version, purge-data]
    runs-on: windows-latest
    env:
      VERSION: ${{ needs.version.outputs.version }}
    steps:
      - uses: actions/checkout@v4
      - name: Install NSIS
        run: choco install nsis -y
      - name: Build Installer
        run: makensis /DVERSION=%VERSION% installer.nsi
      - name: Upload to GitHub Releases
        uses: softprops/action-gh-release@v2
        with:
          tag_name: ${{ env.VERSION }}
          files: dist/YourAppSetup.exe
      - name: Upload to Vercel Blob
        run: |
          npm i -g vercel
          vercel blob push dist/YourAppSetup.exe --token ${{ secrets.VERCEL_TOKEN }}
```

## Publishing Locations
- **GitHub Releases:** Users can download the `.exe` directly.
- **Vercel Blob:** Serve via a short URL (`https://<project>.vercel.app/installer.exe`).

## Open Items (awaiting your confirmation)
1. Confirm the exact repository URL (owner/repo) to clone.
2. Provide the Supabase project reference and service‑role key (as secret).
3. Provide Vercel token for Blob upload (as secret).
4. Approve the chosen installer approach (NSIS).
5. Confirm the installer name and any custom UI text.

---
*Please review this design and let me know if anything should be changed or approved so we can move to the planning stage.*