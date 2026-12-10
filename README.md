# ZovUp

ZovUp is a Telegram Mini App backed by SQLite. Users are authenticated with
Telegram; the app does not ask them to create a separate username or password.
Balances, gifts, and custom cases are stored in `data/zovup.sqlite`.

## Telegram setup

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its API
   token. Keep the token private.
2. In Render, set `TELEGRAM_BOT_TOKEN` to that token and redeploy.
3. On startup, the server configures the Mini App menu button and a webhook
   that replies to `/start` with an **Играть** button.
4. Open the bot and send `/start`. The Render configuration bootstraps
   `@pudw_pudw` as the first administrator when that account opens the app.
   Alternatively, set `ZOVUP_ADMIN_TELEGRAM_ID` in Render to a numeric
   Telegram ID, then redeploy.

Administrator access is ultimately matched by numeric Telegram ID, not by a
changeable Telegram username. The configured username is bound to its verified
Telegram ID on first login, so a later username change or reassignment cannot
transfer admin access. Until that account first opens the app, users can play
but there is no administrator. Do not send the bot token to anyone.

Administrators can add Telegram collectible gifts by pasting a `t.me/nft/...`
link and choosing its value in Stars. The gift's transparent TGS animation is
saved with the shared case data and can then be added to any case for all users.
Case reels show all eligible gifts in randomized, weight-based order. Gift icons
animate while the reel spins, including custom gifts. Administrators can upload
a PNG, JPG, or WebP case preview instead of the default box image. There is no
default starter case.
Custom gifts can also be toggled as upgrade targets. The profile's **Обновить**
button fetches the latest shared cases and gifts. Admins can search for an
account, choose Stars or a gift, set a quantity, and confirm the grant.
A responsive **Промокод** tab is available on desktop and mobile; the one-time
admin code can only be redeemed by the verified `@pudw_pudw` Telegram account.

The Upgrader calculates odds and resolves every roll on the server. Its house
edge, item limit, chance limits, and target-page size are defined in
`UPGRADER_CONFIG` in `server.mjs`; upgrades validate the user's inventory and
balance and apply the result in a SQLite transaction. Repeated requests use an
idempotency key so a network retry cannot charge the same bet twice.

Administrators can temporarily enable **Технический режим** from the admin
panel. Regular users see a maintenance screen and cannot use platform actions;
administrators retain access to disable the mode.

Opening the website outside Telegram shows instructions to launch it from the
bot. The server verifies Telegram's signed Mini App data before creating a
session. Legacy password-account databases are not deleted automatically;
an unsupported schema now stops startup with an explicit migration error.

## Run locally

Use Node.js 22.13 or newer. Set `TELEGRAM_BOT_TOKEN` and either
`ZOVUP_ADMIN_TELEGRAM_ID` or `ZOVUP_ADMIN_TELEGRAM_USERNAME` in the environment,
then run:

```sh
npm start
```

The default address is [http://localhost:4174](http://localhost:4174), but
authentication works only when the app is opened as a Telegram Mini App.

## Render

The root `render.yaml` configures a Render Starter web service with a 1 GB
persistent disk mounted at `/var/data`. SQLite is stored at
`/var/data/zovup.sqlite`, so balances, inventories, cases, gifts, and settings
survive deploys and restarts. A persistent disk requires a paid Render plan.
The website URL is public; visitors do not need a GitHub account, but must
open the Mini App through the Telegram bot.
