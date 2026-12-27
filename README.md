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

```sh
npm ci
ACZ_BOT_TOKEN=... ACZ_SHEET_URL=... npm start
```

## Tests

```sh
npm test
```
