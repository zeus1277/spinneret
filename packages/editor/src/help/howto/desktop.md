# The desktop app

## How do I get the desktop app?
<!-- keywords: download, install, desktop, windows, mac, app, installer, exe, dmg, releases -->
Go to the Spinneret repo on GitHub and open **Releases** (on the right of the repo's page). Under the newest release, download:

- **Windows:** the file ending in `x64-setup.exe`, then run it.
- **Mac (Apple silicon):** the file ending in `aarch64.dmg`, open it and drag Spinneret into Applications.

Windows and macOS warn the first time because the app isn't code-signed yet. On Windows click **More info ▸ Run anyway**. On a Mac, right-click Spinneret in Applications and choose **Open**.

Your projects are kept in **Documents/Spinneret Projects**.

## How do I update the desktop app?
<!-- keywords: update, new version, upgrade, latest, check for updates, pop-up -->
You don't need to do anything: when you open Spinneret and a newer version is out, a pop-up shows **Spinneret X is available** with what's new. Click **Update now**: it downloads, installs and restarts by itself. **Later** asks again next time you open it.

To check yourself, use **Help ▸ Check for updates…** (only in the desktop app).

## How do I make a new release of Spinneret?
<!-- keywords: release, publish, version, tag, github actions, ship -->
From the repo folder:

```
npm run release 0.3.0 -- "What's new in this version"
git push
```

GitHub then builds the Windows and Mac installers and adds them to a new release. Every desktop app that opens after that offers the update. The words after `--` are what the update pop-up shows.

## Make a game ask for a newer Spinneret
<!-- keywords: engine version, needs newer spinneret, update spinneret, does not provide an export, plugin couldn't load, version mismatch -->

When a game uses things only a newer Spinneret has, add the version it needs to its **project.json**:

```json
"engine": "0.8.0"
```

Anyone opening it on an older Spinneret is told to update (close Spinneret and open it again: it offers the update)
instead of seeing the game fail with errors. A plugin that can't load because it was made for a newer Spinneret says
the same. Pull a game from GitHub after updating Spinneret, not before.

