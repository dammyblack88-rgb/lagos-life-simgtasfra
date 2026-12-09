# ONE WORLD — Phone-to-Computer Continuation

This guide keeps development recoverable when the main development computer is unavailable.

## 1. Open the project on a phone

- Sign in to GitHub with the account that owns `dammyblack88-rgb/lagos-life-simgtasfra`.
- Open the [ONE WORLD repository](https://github.com/dammyblack88-rgb/lagos-life-simgtasfra).
- Use the GitHub mobile app or your browser to read files, review commits, follow issues, add comments, and share screenshots.
- Keep the existing ChatGPT conversation for planning and handoffs. If starting a new chat, say: "Continue ONE WORLD from dammyblack88-rgb/lagos-life-simgtasfra; preserve the existing Three.js game and do not rebuild it."

## 2. What is practical on a phone

Good phone tasks:
- Review the roadmap and ranked tasks.
- Report bugs with screenshots, device details, and steps to reproduce.
- Comment on GitHub issues and approve priorities.
- Review small text changes in GitHub's browser editor at [github.dev](https://github.dev/dammyblack88-rgb/lagos-life-simgtasfra).

The browser editor is for editing and committing source files; it does not run the game's Node/webpack build, Blender, or full 3D play-tests. Make changes on a separate branch and open a pull request. Avoid editing the same files on phone and computer at the same time.

Termux is optional on Android, not required for the normal phone workflow. Do not clone the full repository to a phone just to read it; the character-source archive is large and consumes data/storage.

## 3. Resume on the main computer

In the existing project folder, first check for local changes. If the working tree is clean:

```powershell
git pull --ff-only origin main
```

Then run the relevant checks before continuing:

```powershell
npm run test:character-animations
npx tsc --noEmit -p tsconfig.json
```

Only run `npm ci` when dependencies need to be installed or `package-lock.json` changed. Start the existing game with `npm run dev` when a browser play-test is needed.

## 4. Save work safely

- Commit and push small, coherent checkpoints to the existing `main` branch after tests pass, or use a short-lived feature branch and pull request for larger changes.
- Never force-push, reset remote history, or overwrite unrelated changes.
- A GitHub push saves committed work only. Uncommitted files on a computer do not automatically appear on the phone.
- Avoid committing generated build folders, dependency folders, temporary exports, or large source archives in routine updates. Use the repository's existing Git LFS rules for large model assets.
- Verify the remote commit after every important push.

## 5. Cloud development and costs

The repository has a two-core Codespaces dev-container configuration, but creating or running a Codespace can consume account allowances and may incur charges if paid overages are enabled. Do not start Codespaces, cloud GPU notebooks, paid runners, or paid services without the owner's explicit approval and a billing check first.

## Current checkpoint

- Repository: `dammyblack88-rgb/lagos-life-simgtasfra`
- Branch: `main`
- Last confirmed local-and-remote commit at this handoff: `b84845f` — `Assets: preserve CC0 MakeHuman character source`
- Character animation alias test and TypeScript check passed before that push.
- The 90.75 MB CC0 source archive was accepted by GitHub, with a warning that it exceeds the recommended 50 MB file size. Avoid repeating large archive uploads.
- Existing game and assets must be preserved. New character packs must be verified in Blender and in the current Three.js loader before replacing any live character.
