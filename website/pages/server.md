---
short: Put BuildBanyan on a computer that stays on, and open it from anywhere
title: Run BuildBanyan on your own server with one command
nav: Your own server
description: Install BuildBanyan on a server over SSH, open it in your browser, update it, go back, make backups, use your own web address with a password, and run the apps you made there too.
---

# Plant it on a server

Your laptop sleeps. A server does not. Put BuildBanyan there, and your agents keep working while you are away.

## Before you start

You need a computer that stays on and that you can reach with **SSH**, a safe way to type commands on another computer. A small rented Linux server is enough: 1 GB of memory, with Ubuntu or Debian. If this command opens it, you are ready:

```
ssh me@203.0.113.7
```

Use your own name and address in place of these.

You also need a key from an online AI service, because a small server cannot run a large model. See [API keys](api-keys.html).

## 1. Look first

```
./start.sh deploy me@203.0.113.7 --dry-run
```

It reads what the server has and lists each step. Nothing is changed.

## 2. Install

```
./start.sh deploy me@203.0.113.7
```

You see the list again and type **yes**. It uses the AI service you use on your own computer. To use another one:

```
./start.sh deploy me@203.0.113.7 --base-url https://ai.example.com/v1 -m model-name
```

- It runs as your own user. It needs no administrator rights.
- Only the one key it needs is sent, through the safe connection. It never appears in a command.
- No port is opened to the internet.

## 3. Open it

```
./start.sh deploy connect
```

Your browser opens the app through the safe connection. Keep the window open while you use it. When you close it, the server keeps working.

## Look after it

| You want to | Type |
|---|---|
| See if it runs | `./start.sh deploy status` |
| Read what it says | `./start.sh deploy logs` |
| Get the newest version | `./start.sh deploy update` |
| Go back one version | `./start.sh deploy rollback` |
| Save your work to this computer | `./start.sh deploy backup` |
| Put a saved copy back | `./start.sh deploy restore file.tar.gz` |
| Pause it, and go on | `./start.sh deploy stop`, then `start` |
| Take it off the server | `./start.sh deploy remove` |

An update makes a backup first. If the new version does not start, the old one comes back by itself. A backup holds your keys and chats, so keep it private.

## Open it on your phone

For this you need your own web address, such as `build.example.com`.

1. Set a password. Whoever opens the app can run commands on the server, so this step cannot be skipped.

```
./start.sh deploy password
```

2. Tell the app its address. You then see the last steps, which are yours: point the address to your server, and install **Caddy**, a free program that adds HTTPS.

```
./start.sh deploy open build.example.com
```

3. Open the address on your phone and sign in.

## Put your own app there too

When your agents have finished a website or an app, the same server can run it. Name its folder:

```
./start.sh deploy app my-shop
```

You see each step first and type **yes**. It works for websites, and for apps that run on Node.js. Its files are sent, it starts, and it is checked. If a newer version does not answer, the version before it comes back by itself.

- **It lives apart.** The app stays inside its own folder. It cannot read BuildBanyan's keys or start other programs.
- **Its data stays.** What people enter in the app is kept when you send a newer version. The data on your computer is sent only if you add `--with-data`, and only the first time.
- **Private files stay here.** Passwords in `.env`, key files, databases and logs are not sent. If the app needs the settings in `.env`, add `--with-env`.

| You want to | Type |
|---|---|
| See it in your browser | `./start.sh deploy app connect my-shop` |
| See all your apps there | `./start.sh deploy apps` |
| Give it a setting, such as a key | `./start.sh deploy app env my-shop PAY_KEY` |
| Go back one version | `./start.sh deploy app rollback my-shop` |
| Read what it says | `./start.sh deploy app logs my-shop` |
| Save its data to this computer | `./start.sh deploy app backup my-shop` |
| Take it off the server | `./start.sh deploy app remove my-shop` |

To open it to everyone, give it a web address. You then see the last steps, which are yours:

```
./start.sh deploy app address my-shop shop.example.com
```

The wall around an app stops ordinary mistakes and curious code. It is not made to hold a hostile program, so send only apps you trust. Some apps need to start other programs. For those there is `--trust`, which takes the wall away.

## If something goes wrong

- **Could not connect**: try the plain `ssh` command first.
- **The server cannot reach your model**: your model runs on your own computer. Choose an online service with `--base-url`.
- **It stops when you sign out**: run `sudo loginctl enable-linger $USER` on the server once.
- **It did not start**: `./start.sh deploy logs` shows why.
- **Your app did not answer**: the last lines it wrote are shown, often with what to add. `./start.sh deploy app help` lists every choice.
