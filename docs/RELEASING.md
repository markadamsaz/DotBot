# Releasing the Mac app

`npm run dist` builds `dist/ZipCode-<version>-arm64.dmg`: a window with the ZipCode app and an
Applications shortcut, so people drag the app across to install it. No Apple Developer account is
needed: the app gets a free local (ad-hoc) signature. Never ship it with no signature at all, or
macOS can call the download "damaged" and offer no way to open it.

## Publishing

markadamsaz.com/zipcode downloads `releases/latest/download/ZipCode-mac.dmg`, so every GitHub release
needs the installer attached under exactly that name:

```bash
cp dist/ZipCode-<version>-arm64.dmg dist/ZipCode-mac.dmg
gh release create v<version> dist/ZipCode-mac.dmg --title "ZipCode <version>" --generate-notes
```

## Optional: signing and notarizing (needed for the normal "downloaded from the Internet" prompt)

Without this, macOS blocks the downloaded app with "Apple could not verify…", and people have to
allow it in System Settings → Privacy & Security → Open Anyway. With it, they see the usual
"ZipCode is an app downloaded from the Internet. Are you sure you want to open it?" and click Open.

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
npm run dist:signed
```

electron-builder finds the Developer ID certificate, signs everything with the hardened runtime
(`build/entitlements.mac.plist`), sends the app to Apple to notarize and staples the ticket.
Check the result with:

```bash
spctl -a -vv "dist/mac-arm64/ZipCode.app"
```

It should say `accepted` and `source=Notarized Developer ID`.

## Intel Macs

The build is Apple Silicon only, because only the arm64 Codex engine is installed. For Intel, add
`x64` to `mac.target[0].arch` in package.json and install `@openai/codex-darwin-x64` first.
