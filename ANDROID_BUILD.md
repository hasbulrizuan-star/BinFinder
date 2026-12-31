# Building BinFinder for Android on GitHub

This repository includes a ready-to-run GitHub Actions workflow that packages BinFinder into a fully offline Android `.apk` using Capacitor — no Android Studio required on your computer.

## Included Files

- `capacitor.config.json` — Android app identity (`com.binfinder.app`, display name `BinFinder`, offline `dist/` bundle)
- `scripts/prepare-android-project.mjs` — Applies Deep Slate (`#0F172A`) theme colors, `adjustResize` keyboard behavior, legacy storage permission (`API <= 32`), and BinFinder launcher icons
- `.github/workflows/android-apk.yml` — Builds a downloadable APK automatically on push to `main`/`master` or manually from the Actions tab

## Quick Start (Downloadable Debug APK)

1. Push this repository to GitHub.
2. Open your repository on GitHub and click the **Actions** tab.
3. Wait for **Build Android APK** to finish (or click **Run workflow** → choose `debug` → **Run workflow**).
4. Scroll to **Artifacts** on the completed run and download **`BinFinder-debug-apk`**.
5. Unzip the downloaded file on your Android phone and tap `app-debug.apk` to install (allow **Install unknown apps** for your browser/Files app if prompted).

## Optional: Signed Release APK

To build a release APK via **Actions → Build Android APK → Run workflow → `release`**, add these four secrets under **Settings → Secrets and variables → Actions**:

| Secret Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64 string of your `.jks` keystore (`base64 -w 0 my-release-key.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | Password for the keystore file |
| `ANDROID_KEY_ALIAS` | Alias name inside the keystore |
| `ANDROID_KEY_PASSWORD` | Password for that key alias |

To generate a new keystore locally with Java's `keytool`:

```bash
keytool -genkey -v -keystore binfinder-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias binfinder
```

## Local Android Web Build Check

To verify the relative-path web bundle used by Capacitor locally:

```bash
npm run build:android
```
