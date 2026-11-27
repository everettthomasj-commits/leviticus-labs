# Leviticus Labs

A Claude Code-style AI coding workspace for Windows, built on [DeepSeek Harness](https://github.com/deepseek-ai) (MIT). Its own desktop window, a black Morning Report look, and **Chinese models first**: chats run on Kimi K3.1 Pro, and the agent only climbs to Opus, GPT or Fable when a task really needs it.

## Install (Windows)

Open **PowerShell** and run:

```powershell
irm https://raw.githubusercontent.com/everettthomasj-commits/leviticus-labs/main/setup.ps1 | iex
```

It installs whatever is missing (Git, Node.js, GitHub CLI, Docker Desktop), builds everything and adds **Leviticus Labs** to the Start menu and Desktop. If it installs Docker Desktop, restart, open Docker once, and run the same command again.

Then, in the app: **project name (top) → Settings → Models** and paste an **OpenRouter** key (with a few dollars of credit) and/or a **DeepSeek** key.

## What you get

- **While it works:** calm dots with one live line underneath ("Running · tests · 12s") in both apps.
- **Chat basics:** copy a reply, edit & resend a message (continues in a branch, the original stays), paste or drop images.
- **Two apps in one window:** **Chat**, a calm chatbot of our own (source in the main repo's `builds/leviticus-app`, built into `ui/`): a rail of chats (Ctrl+B), model picker, typing dots then the reply writes itself out with which model answered and what it cost. **Code**, the full coding interface (Harness's own, with the Leviticus look). Both stay loaded; the Chat / Code switch in each top bar (or Ctrl+1 / Ctrl+2) flips between them instantly, each keeping its place.
- **Every model, curated on top:** the picker pins Auto, DeepSeek Flash, Kimi, Qwen, GLM, then Opus/GPT/Fable, and searches all of OpenRouter's models with a price per message; picking one adds it.
- **Spend you can see:** today's spend against your daily cap in the rail and under the message box (the relay records each request's real cost and model).

- **Chat-style loading:** a typing indicator while it works; the reply appears whole when done (steps stay folded under "Completed in …").
- **Instant window:** stays loaded in the background; X hides it, the tray icon has Quit.
- **Auto model (default):** for each message OpenRouter picks the cheapest model on the ladder that can handle it (DeepSeek Flash for most work, Kimi when Flash struggles; never Opus/GPT/Fable on its own, and every request goes to the cheapest host). Change the balance in `auto-router.mjs` (`COST_TIER`).
- **Models:** one best model per lab (Kimi, DeepSeek, Qwen, GLM, Opus, GPT, Fable, Gemini, Grok, Mistral, Muse, OpenRouter Auto), cheapest-first.
- **Two agents, like Claude and Claude Code:** pick **General** (everyday assistant: research, writing, planning) or **Standard** (coding) from the mode button under the chat box.
- **Modes like Claude Code:** Plan mode (reads and plans, never asks), Auto (default; the only mode that asks before going outside the workspace), Bypass permissions. `/plan`, `/compact`, `/clear`.
- **Your Claude Code skills,** if you have any: a few common ones in the `/` menu, the rest load only when a task needs one (`skill-library`), so they add almost nothing to each message.
- **What it builds opens in your browser**, and servers it starts keep running across restarts.
- **GitHub:** every project gets its own private repo and is pushed after each change. Your GitHub key never enters the AI's container; to keep repos away from it, list words in `%LOCALAPPDATA%\LeviticusLabs\blocked-repos.txt` (one per line).

Prompts go to the model providers you choose (DeepSeek, Moonshot/Kimi and others via OpenRouter); only work with code you're fine sending them.

## Files

| File | What it does |
|---|---|
| `setup.ps1` | The installer |
| `app/main.js` | The desktop window (Electron): frameless, Windows' buttons over the top bar, Starting screen, single instance, stays loaded |
| `launch.ps1` | Housekeeping the app runs hidden: start Harness if it's down, the watcher, updates |
| `watch.ps1` | Opens the agent's links in your browser; does its GitHub requests with your login |
| `container.sh`, `Dockerfile` | The Docker container and its tools image |
| `install.sh` | Puts the look, settings, instructions and helper commands into the container |
| `skin.css`, `page.js`, `sw.js` | The look; top bar and project menu, `/clear`, model names; the Starting screen |
| `AGENTS.md` | Standing instructions for the agent (models ladder, GitHub, servers) |
| `ui/` | The Chat app (built; source in `builds/leviticus-app`) |
| `app/preload.js` | The Chat / Code switch in both apps |
| `modes.yml` | The three permission modes |
| `auto-router.mjs` | Gives OpenRouter's Auto the model ladder and cost balance |
| `open-in-chrome`, `keep-running`, `github`, `link-skills.js` | Helper commands inside the container |
| `make-shortcut.ps1`, `Aumid.cs`, `app.ico`, `mark.png`, `icon-*.png` | Shortcuts and icons |

## License

MIT
