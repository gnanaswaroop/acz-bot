# ACZ Bot

An inline Telegram bot. Type `@aczbot` and part of a name in any chat, and it
offers matching contacts from a Google Sheet. Picking one sends that
contact's details into the chat.

The sheet is refreshed every 5 minutes. The first column of each row is the
name that searches match. `ACZ_SHEET_URL` can be either:

- Google's own JSON link for a sheet tab, which needs the sheet shared as
  "anyone with the link can view":
  `https://docs.google.com/spreadsheets/d/<sheet id>/gviz/tq?tqx=out:json&sheet=<tab name>`
- any link that returns a plain JSON list of rows, such as OpenSheet.

## Settings

| Variable | Needed | What it is |
| --- | --- | --- |
| `ACZ_BOT_TOKEN` | yes | Bot token from @BotFather |
| `ACZ_SHEET_URL` | yes | Link to the contacts sheet (see above) |
| `ACZ_REFRESH_MINUTES` | no | Minutes between sheet refreshes, default 5 |
| `ACZ_ADMIN_USER_ID` | no | Numeric Telegram user ID of the admin (comma-separated for more). Blank turns admin commands off |
| `ACZ_INLINE_CACHE_SECONDS` | no | Seconds Telegram may reuse an answer for the same search, default 300. `0` always asks the bot |
| `ACZ_TIME_ZONE` | no | Time zone for daily counts and log times, default `Asia/Kolkata` |
| `ACZ_DATA_DIR` | no | Where usage counts are saved, default `data/` (`/app/data` in Docker) |

Inline mode must be turned on for the bot in @BotFather (`/setinline`). To
log which contact each person picks, also turn on inline feedback: send
`/setinlinefeedback` to @BotFather, choose the bot, then choose `100%`.

## Usage stats and logs

The bot counts how many people use it and how many searches they make, per
day. The counts store only a salted hash of each Telegram user ID, and are
saved to `usage.json` in the data folder (a Docker volume), so they survive
restarts.

The log records who used the bot and what for: each search with the user's
name, username and ID, what they typed and how many contacts matched, and
each picked result with the contact's name (picks need inline feedback, see
above). These lines go to the container log and the admin's `logs` command
only, never to Git.

The admin set in `ACZ_ADMIN_USER_ID` can send these in a private chat with
the bot, with or without the slash:

- `stats`: version, uptime, contacts loaded, and people and searches today,
  over 7 and 30 days, and all time.
- `update`: reloads the contacts sheet now, then replies with the contact
  count and the last updated time, or the error if the reload failed.
- `logs`: recent warnings and errors, then the latest log lines, including
  who searched for what and which contact they picked.

When a sheet reload (the automatic one every few minutes, or `update`)
finds the data changed, each admin gets a private message with how many
contacts were added, removed or changed, and their names. Nothing is sent
when nothing changed. The last loaded list is kept in the data folder
(`contacts-snapshot.json`), so changes made while the bot was stopped are
noticed after a restart. Telegram only lets the bot message an admin who has
started a chat with it; an admin it can't reach is logged as a warning.

The commands appear in the admin's command menu only. Anyone else, any group
chat, and any inline search gets no reply to them, and each refused attempt
is logged as a warning with the sender's user ID. Other private messages from
non-admins are ignored and logged without their text.

## Run with Docker

```sh
cp .env.example .env
chmod 600 .env        # then fill in the values
docker compose up -d --build
docker compose logs -f
```

Usage counts live in the `acz-data` volume. To keep them when moving the
bot, copy `usage.json` out of that volume.

```sh
docker compose down    # stops the bot; the volume and counts stay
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
| `src/bot.js` | Telegram handlers: inline search, `/start`, `/help` and the admin commands |
| `src/contacts.js` | Keeps the contact list in memory, reloads it from the sheet on a timer and notices changes |
| `src/sheet.js` | Fetches the sheet (Google Sheets or plain JSON) and turns its rows into contacts |
| `src/inline.js` | Builds Telegram inline results |
| `src/settings.js` | Reads settings from the environment |
| `src/logger.js` | Leveled log lines, with the most recent kept in memory for `logs` |
| `src/usage.js` | Counts people and searches per day, saved to `usage.json` |
| `src/admin.js` | Builds the `stats`, `update` and `logs` replies |
| `src/changes.js` | Compares sheet loads and builds the change alert sent to admins |
