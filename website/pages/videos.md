---
short: Films with moving characters, and videos that show how your app is used
title: Make animated videos and help videos with BuildBanyan
nav: Videos
description: Make short films with moving characters, voices and music, and film how to use your finished app. Ask in a chat, or change every scene by hand.
---

# Tell it as a film

There are two kinds of video, and you can switch on one without the other. Open **Settings**, **Modules**: **Animation videos** and **Screen recording and help videos**.

## A film with moving characters

Ask in a chat:

```
Make a short film: a girl asks her grandfather why he planted a mango tree. Gentle music
```

- **Characters**: a girl, a boy, a woman, a man, grandparents, a farmer, a robot, and animals such as a monkey, a bird and an elephant
- **They can** walk, run, jump, wave, point, talk, cheer, think, sit, hold things, and look happy, sad or surprised
- **Places**: a park, a street, a room, an office, a beach, the night, and space
- **Voices**: your computer reads the lines, a little higher or lower for each character
- **Music**: calm, happy, brave or gentle

Everything is drawn and played by BuildBanyan itself, so you may publish it. You can also add titles, lists, numbers, charts and your own pictures.

## A video that shows how your app is used

Start your app, then ask:

```
Make a help video for http://localhost:3000 that shows how to take an order
```

The steps are carried out in the real app. A pointer moves, the words appear on the screen, and a voice reads them. If a button is not there, you are told which step and what is on the screen instead.

- Use a copy of the app with **made-up data**. Everything on the screen will be in the video.
- Signing in can be done without filming it.
- Your own keys cannot be typed into a page. Only saved values made for this, with names that start with `DEMO_`, can be used.
- For a site on the internet, the agent asks you first.

This works for apps in a browser. For other programs, ask the agent to record the screen.

## Change it by hand

1. Open **Workshop**, then **Creations**.
2. Open a video and press **Change it**. To start from nothing, press **New animated video** or **New help video**.
3. Every scene or step is a form. Change the words, move it, copy it or delete it.
4. Press **Save**. The version before it stays, and you can go back.
5. Press **Make a video file**, or **Film it**.

## Sound and files

macOS and Windows have a voice. On Linux, install `espeak-ng`. Without a voice, the words are shown on the screen.

With **ffmpeg** installed you get MP4, which phones like. Without it you get WebM with the same sound, which browsers play.
