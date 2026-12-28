# ACZ Bot

An inline Telegram bot. Type `@aczbot` and part of a name in any chat, and it
offers matching contacts from a Google Sheet. Picking one sends that
contact's details into the chat.

The sheet is read as JSON (for example through OpenSheet) and refreshed every
5 minutes. The first column of each row is the name that searches match.

## Settings

| Variable | Needed | What it is |
| --- | --- | --- |
| `ACZ_BOT_TOKEN` | yes | Bot token from @BotFather |
| `ACZ_SHEET_URL` | yes | JSON link to the contacts sheet |
| `ACZ_REFRESH_MINUTES` | no | Minutes between sheet refreshes, default 5 |

Inline mode must be turned on for the bot in @BotFather (`/setinline`).

## Run with Docker

```sh
cp .env.example .env
chmod 600 .env        # then fill in the values
docker compose up -d --build
docker compose logs -f
```

The bot uses long polling, so it needs no open ports. Only one copy can run
per token at a time.

## Run locally

Needs Node 18 or newer (see `.nvmrc`).

```sh
npm ci
ACZ_BOT_TOKEN=... ACZ_SHEET_URL=... npm start
```

## Develop

```sh
npm run lint
npm test
```

GitHub Actions runs lint and tests on Node 18, 20 and 22, and checks that the
Docker image builds, on every pull request.

| File | What it does |
| --- | --- |
| `src/index.js` | Entry point: loads settings, starts the contact store and the bot, stops cleanly on SIGINT and SIGTERM |
| `src/bot.js` | Telegram handlers: inline search, `/start` and `/help` |
| `src/contacts.js` | Keeps the contact list in memory and reloads it from the sheet on a timer |
| `src/sheet.js` | Fetches the sheet's JSON and turns its rows into contacts |
| `src/inline.js` | Builds Telegram inline results |
| `src/settings.js` | Reads settings from the environment |
| `src/logger.js` | Leveled log lines |
