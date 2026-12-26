---
short: Turn a small game into an Android app, with the files Google Play asks for
title: Make an Android game and put it on Google Play with BuildBanyan
nav: Android games
description: Ask for a small game, play it in the browser, then get a signed Android app, an icon, store pictures and a privacy page. Step by step, for beginners.
---

# Make a game for Android

Describe a game in a chat. Play it. Then turn it into an app for phones and for Google Play.

## Before you start

You need **Google Chrome** and [Android Studio](https://developer.android.com/studio), which is free. Open Android Studio once and let it install its files. In its settings, under **Android SDK**, choose **Android 16**.

## 1. Ask for a game

```
Make a tall game where I tap to fly a bird between trees. 20 points to win
```

There are seven starting points:

- **Jump** over things and collect others
- **Shoot** what comes down
- **Catch** the good, avoid the bad
- **Match** pairs of cards
- **Fly** through gaps with one tap
- **Stack** blocks into a tower
- **Slide** numbers together

Play it under **Workshop**, **Creations**. Say what to change: "slower at the start", "a mango instead of a coin".

> Ask for BuildBanyan's own characters, such as the monkey, the bird or the banyan tree. They look the same on every phone, and you may use them in your store pictures.

## 2. Make the app

Open the game under **Creations**. Write your name or company and press **Make the Android app**. It takes about half a minute.

| You get | What it is for |
|---|---|
| APK | Install it on your own phone to try the game |
| Bundle (AAB) | Upload this one to Google Play |
| Icon, banner and pictures | Your store page |
| Privacy page | Google asks for a web address. Put this page on any website |
| Store page and steps | The text and answers for each question Google asks |

The game works without the internet, has no adverts and asks for no permissions.

## 3. Try it on a phone

Send the APK to your phone and open it. Android asks once whether to allow the installation. Play a few rounds: turn the sound off and on, answer a call, come back.

## 4. Publish it

You do this part yourself, in your own Google account.

1. Open an account at [Google Play Console](https://play.google.com/console). Google charges 25 US dollars, once.
2. Create the app and upload the bundle.
3. Fill in the page from **Store page and steps**.
4. If your account is a personal one made after 13 November 2023, run a closed test first: at least 12 people, for 14 days in a row.
5. Send it for review.

## Update your game

Change the game, then press **Make a new version**. Upload the new bundle.

> Keep a copy of the folder `keys/android` inside your BuildBanyan folder. It holds the key that signs your game, and every update needs it.

| What you see | What to do |
|---|---|
| "This computer needs Java" or "the Android SDK" | Install Android Studio and open it once |
| "Google Play asks for Android API 36" | In Android Studio, open **Settings**, **Android SDK** and install Android 16 |
| "Google Play allows 30 letters in a name" | Give the game a shorter title |
