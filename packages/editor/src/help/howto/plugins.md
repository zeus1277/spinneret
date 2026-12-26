# Plugins

## How do I add a plugin to my game?
<!-- keywords: add plugin, install plugin, official plugin, block world, enable plugin, turn on plugin -->
Open **🧩 Plugins** in the top bar, find it under **Official plugins** and press **Add**. That copies it into your project (`plugins/<name>/`) and turns it on. Its node types appear in **+** in the Scene panel, and its Help pages under **Plugins** in Help. Untick it to turn it off; the files stay.

## How do I make my own plugin?
<!-- keywords: make plugin, create plugin, new plugin, share code, plugin template, author -->
Open **🧩 Plugins**, type a name under **Make your own** and press **New plugin**. You get a folder with a working node type written in Silk (it spins), a `plugin.json` and a Help page. Change the Silk to make it do what you want, add more node types under `"nodes"` in `plugin.json`, and write Help pages for whoever uses it. See the [Plugins guide](help:guide-plugins) for everything a plugin can hold.

## How do I change how an official plugin works?
<!-- keywords: edit plugin, customize plugin, modify plugin, change plugin code -->
Once it's added, it's your copy. In **🧩 Plugins**, press **Edit** next to it to open its code. Your changes apply when you turn it off and on again, or reopen the project.

## How do I update a plugin?
<!-- keywords: update plugin, upgrade plugin, newer version, old plugin, plugin backup, loom update -->
A project keeps its own copy of each plugin, so updating Spinneret doesn't change it. When this Spinneret has a newer version of an official plugin, **🧩 Plugins** shows an **Update** button next to it. Your old copy (with any changes you made to its code) is kept in the project's hidden `.plugin-backups` folder.
