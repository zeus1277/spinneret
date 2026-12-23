# Version control (GitHub) in Spinneret — design

## Intent
Zeus works on his Windows PC and his Mac. He wants to sign in to GitHub inside Spinneret, open a game straight from GitHub (his Voxel Valley is in zeus1277/voxel-world), save changes back, and get the latest on the other computer, with a history.

## Approved shape
- **Projects screen:** "Open from GitHub" — sign in once, pick a repo, it downloads into the projects folder and opens.
- **Editor:** a "Version control" tab beside Output: what changed since the last save to GitHub, a note box, **Save to GitHub** (commit + push), **Get latest** (pull), a **History** list, and **Put on GitHub** for projects that aren't on GitHub yet (creates the repo).
- **Both computers changed the same file:** say which file and let him keep his version or the GitHub one. No merge tools yet.

## How
- Git is built in with **isomorphic-git** (approved), running in the editor's server (works in the desktop app and `npm run dev`), so nothing needs installing on Windows.
- Sign-in: GitHub's device code ("enter this code at github.com/login/device") once a GitHub app client ID is set; until then, and as a fallback, paste a personal access token. The token is saved in the user's config folder (the desktop app's config folder, or ~/.spinneret), readable only by the user.
- GitHub calls (who am I, my repos, create a repo) go through api.github.com with the token.
- Saves are signed with the GitHub account's name and its no-reply email.

## Non-goals
Branches, merge tools, other hosts than GitHub, large-file storage.
