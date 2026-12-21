# Releasing the Mac app

`npm run dist` builds `dist/Gift-Code-<version>-arm64.dmg`: a window with the Gift Code app and an
Applications shortcut, so people drag the app across to install it.

## Signing and notarizing (needed for the normal "downloaded from the Internet" prompt)

Without this, macOS blocks the downloaded app with "Apple could not verify…", and people have to
allow it in System Settings → Privacy & Security → Open Anyway. With it, they see the usual
"Gift Code is an app downloaded from the Internet. Are you sure you want to open it?" and click Open.

One-time setup:

1. Join the Apple Developer Program (developer.apple.com/programs, paid yearly).
2. In Xcode → Settings → Accounts, add your Apple ID, then Manage Certificates → + →
   **Developer ID Application**. The certificate lands in your login keychain.
3. At appleid.apple.com, create an app-specific password.
4. Find your Team ID at developer.apple.com/account (Membership details).

Each release, in a terminal:

```bash
export APPLE_ID="your Apple ID email"
export APPLE_APP_SPECIFIC_PASSWORD="the app-specific password"
export APPLE_TEAM_ID="your Team ID"
npm run dist
```

electron-builder finds the Developer ID certificate, signs everything with the hardened runtime
(`build/entitlements.mac.plist`), sends the app to Apple to notarize and staples the ticket.
Check the result with:

```bash
spctl -a -vv "dist/mac-arm64/Gift Code.app"
```

It should say `accepted` and `source=Notarized Developer ID`.

## Intel Macs

The build is Apple Silicon only, because only the arm64 Codex engine is installed. For Intel, add
`x64` to `mac.target[0].arch` in package.json and install `@openai/codex-darwin-x64` first.
