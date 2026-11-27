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

- **Its own app:** a calm chat built for Leviticus Labs (source in the main repo's `builds/leviticus-app`, built into `ui/`). A slim rail of projects and chats (Ctrl+B), three pills (agent, mode, model), typing dots while it works, then the reply writes itself out, with which model answered and what it cost underneath. Ctrl+N new chat, Ctrl+K search chats, Esc stops. The engine's built-in view (plugins, automation) is in Settings and the tray.
- **Two spaces, one app:** **Chat** (the everyday assistant) and **Code** (the coding agent beside your project: file tree, an editor with Ctrl+S, and a live preview of the apps it runs on ports 5100-5119). Switch at the top; each space keeps its own chats.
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
| `ui/` | The app itself (built; source in `builds/leviticus-app`) |
| `app/preload.js` | Gives the app its project files and running ports (desktop only, workspace folder only) |
| `modes.yml` | The three permission modes |
| `auto-router.mjs` | Gives OpenRouter's Auto the model ladder and cost balance |
| `open-in-chrome`, `keep-running`, `github`, `link-skills.js` | Helper commands inside the container |
| `make-shortcut.ps1`, `Aumid.cs`, `app.ico`, `mark.png`, `icon-*.png` | Shortcuts and icons |

## License

MIT
