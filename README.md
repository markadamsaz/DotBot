# ZipCode

Build things with free AI, and learn to code while you do it. Pick a folder, say what you want in plain English and review every file edit. Dot, the little blue character who lives in the app, shows you around the first time you open it. Tap him anytime to ask a question.

Free models are the default. If you want a stronger one, use your own OpenRouter, DeepSeek, OpenAI or Claude key. **Paid models are not free**: the provider charges your account for what you use, and ZipCode always says so before you switch.

When a request could go a few ways, ZipCode asks with a quick multiple-choice card. It can also save **skills**, notes it follows in every new chat. You approve each one, and can edit or delete them in Settings.

## Download

**Mac with Apple silicon (M1 or newer):** [download ZipCode](https://github.com/markadamsaz/ZipCode/releases/latest/download/ZipCode-mac.dmg), open it and drag ZipCode into Applications. The app isn't notarized by Apple yet, so the first time you open it macOS says it can't verify it. Click Done, go to System Settings, Privacy & Security, scroll down and click **Open Anyway**.

**Everything else:** run it from source with [Node.js 24](https://nodejs.org/). Download the source ZIP, extract it, open a terminal in the folder containing `package.json`, and run:

```
npm install
npm start
```

See [the five-minute guide](SETUP.md) and [demo instructions](DEMO.md). Use Ctrl K for commands. You can open **Find free** before connecting any model.

Local models run on your computer. Online providers receive the prompts and file contents you share with them. Check the privacy and limit details before connecting. Trials and credits may expire.

## Licence

ZipCode is licensed under [Apache-2.0](LICENSE). Built on the open-source Codex CLI by OpenAI (Apache-2.0). See the [upstream licence](third_party/codex/LICENSE), [upstream notice](third_party/codex/NOTICE) and [project notice](NOTICE).

Not affiliated with OpenAI.

Signing in with your ChatGPT plan is handled by Codex itself and is subject to OpenAI's terms.
