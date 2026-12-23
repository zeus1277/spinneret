# Version control (GitHub)

## How do I open my game from GitHub?
<!-- keywords: github, clone, download, open repo, other computer, git, version control -->
On the Projects screen click **Open from GitHub**. The first time, sign in (see below). Then pick your repo: it downloads into your projects folder and opens. The repo needs the game's `project.json` at the top.

## How do I save my game to GitHub?
<!-- keywords: commit, push, save to github, upload, backup, git -->
Open the **Version control** tab (next to Output). It lists what you've changed since your last save to GitHub. Type a short note about what you did ("added copper ore") and click **⬆ Save to GitHub**. The editor saves your scene first, then sends everything.

If you saved from your other computer since, Spinneret gets those changes first, then sends yours.

## How do I get the changes I made on my other computer?
<!-- keywords: pull, get latest, sync, update project, other computer, download changes -->
In the **Version control** tab click **⬇ Get latest**. Your own changes on this computer are kept. The editor reloads to show the new files.

## What happens when both computers changed the same file?
<!-- keywords: conflict, merge, both changed, keep mine, keep theirs -->
Nothing gets overwritten. The Version control tab lists the file and asks which to keep: **Keep this computer's** or **Keep GitHub's**. Once every file has a choice, click **⬆ Save to GitHub** so the other computer gets the result too.

## How do I put a new project on GitHub?
<!-- keywords: publish, new repo, create repository, upload project, github -->
Open the project, go to the **Version control** tab, choose a repo name (and whether it's private), and click **Put on GitHub**. It makes the repo on your account and saves the project there.

## How do I sign in to GitHub?
<!-- keywords: sign in, login, token, personal access token, github account, sign out -->
Spinneret asks the first time you open the Version control tab or **Open from GitHub**. Click **Sign in with GitHub**: GitHub opens in your browser, you type the short code Spinneret shows and click **Authorize**, and you're signed in.

Or paste a token instead:

1. Click **Make a token on GitHub**. The page is filled in for Spinneret; pick how long it lasts and click **Generate token**.
2. Copy the token and paste it into Spinneret, then **Sign in**.

Spinneret keeps the sign-in on this computer only. To sign out, use **sign out** in the Open from GitHub window. When a token runs out, sign in again with a new one.
