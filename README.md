# Nova Factory Desktop

A desktop app for reviewing and reworking [Nova Factory](https://app.novafactory.cloud) pull requests locally. Pick a pull request, and the app checks out its branch in your local repository and starts an AI coding agent in an embedded terminal to review it.

![Nova Factory Desktop: pull requests in the sidebar, a Claude Code review session on the right](docs/screenshot.png)

## Install (macOS, Apple Silicon)

1. Download `NovaFactory_<version>_aarch64.dmg` from the [latest release](https://github.com/startwind/dark-factory-client/releases/latest).
2. Open the DMG and drag **Nova Factory** into **Applications**.
3. The app is not signed yet, so macOS blocks the first start. In **Applications**, right-click **Nova Factory**, choose **Open**, and confirm.
   If macOS still refuses, run `xattr -dr com.apple.quarantine "/Applications/Nova Factory.app"` once.
4. Start the app and open the settings (gear icon, bottom left):
   - **Server:** `app.novafactory.cloud`, or your own Nova Factory server (URL and port).
   - **User token:** paste your Nova Factory user token.
5. Install at least one agent CLI the app can start (see below).

Launching the app once also registers the `novafactory://` link used by the web app.

### Supported agents

The app finds these CLIs on your `PATH` at start: `claude` (Claude Code), `codex`, `gemini`, `opencode`, `aider`, `amp` and `cursor-agent`.

## Usage

- The sidebar lists your workspaces and projects with their pull requests in review (unassigned ones and the ones assigned to you). Click a project to see its tickets.
- Click a ticket to read it. **Take over** to start a review:
  1. The first time per project, choose the folder of your local checkout.
  2. If the folder has uncommitted changes that block the checkout, you can stash them or clean up first.
  3. The run is assigned to you, the pull request's branch is checked out and pulled, and the agent starts with a prompt that checks the branch against the ticket's acceptance criteria.
- Reported issues on a pull request can be fixed locally with an agent.
- **Revert** undoes local changes. **Completed** tells the agent to commit, push and send the rework information to the Nova Factory server, then closes the session.

### Open a review from the web app

In the web app's **In Review** tab, **Open in app** next to a pull request opens it here: the app selects the project and run, checks out the branch and starts the review. It uses the link

```
novafactory://review?project=<projectId>&run=<runId>
```

The link only works with the installed app (not with `pnpm tauri:dev`).

## Build from source

Requirements: Node 22+, [pnpm](https://pnpm.io), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm tauri:dev      # development
pnpm tauri:build    # app + DMG in src-tauri/target/release/bundle/
```

Copy the built app to `/Applications` and start it once so macOS registers the `novafactory://` scheme. Eject any mounted Nova Factory DMG first, otherwise macOS may start the old copy from it.

Stack: Tauri 2 (Rust: PTY sessions, agent detection, git helpers), React, TypeScript, Tailwind, xterm.js.
