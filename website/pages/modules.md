---
short: Switch on the parts you use, and keep the rest out of the way
title: Choose the parts of BuildBanyan you use
nav: Modules
description: Switch parts of BuildBanyan on and off in Settings. Fewer parts leave more room for your work, which helps small models most.
---

# Choose what you use

BuildBanyan has many parts. You may need only a few. Open **Settings**, then **Modules**, and tick the ones you want.

## What changes when a part is off

- Its tools are not described to the model, so every message is shorter.
- It does not run.
- It leaves the menus.

Your files, boards and earlier work stay. Tick the part again and they are back.

## Start light

Press **Light: only what is always on**. The instructions sent with each message shrink from about 15,700 tokens to about 10,600. A token is a small piece of a word.

This helps most when your model is small or runs on your own computer.

## Always on

These are the trunk of BuildBanyan. They have no checkbox.

- **Story boards**: plans work as stories you approve
- **Agent teams and the swarm dashboard**: several agents build at the same time, and you watch them
- **Council**: your agents plan a big idea together
- **Files and commands**, **tests of its own work**, **memory, skills and reuse**, and **web search**

## Your choice

| Part | What it does |
|---|---|
| Shared browser | Opens web pages, clicks and types in them |
| Website builder | Ready page templates and texts |
| Office documents | Word, Excel, PowerPoint and PDF files |
| Pages and dashboards | Documents to share, and charts with filters |
| Animation videos | Short films with moving characters, voices and music |
| Screen recording and help videos | Records the screen, and films how to use a finished app |
| Games and Android apps | Small games, and the files Google Play asks for |
| GitHub and cloud sessions | Issues, pull requests, and work on GitHub's computers |
| Scheduled work | Runs tasks at set times |
| Questions about your documents | Finds answers in a folder of files |
| Understanding pictures | Describes images and screenshots |
| Control of desktop apps | Clicks and types in other programs |
| Money calculations | Loans, tax and interest |

## From the command line

```
./start.sh modules
./start.sh modules off desktop schedule
./start.sh modules on games
./start.sh modules light
```

The first one shows what is on. Restart the app after a change made here.
