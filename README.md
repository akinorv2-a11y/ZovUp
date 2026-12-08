# ZovUp

ZovUp is a small Node.js website backed by SQLite. Accounts, balances, gifts,
and custom cases are stored in `data/zovup.sqlite`.

## Run locally

Use Node.js 22.13 or newer. Configure the initial administrator on the first
run, then start the server:

```sh
ZOVUP_ADMIN_USERNAME=admin ZOVUP_ADMIN_PASSWORD='replace-with-a-strong-password' npm start
```

Open [http://localhost:4174](http://localhost:4174). Choose your own strong
administrator password instead of the example value. The initial admin is
created if that username does not already exist. If the username belongs to a
non-admin account, startup stops rather than changing its role. The environment
variables do not change an existing admin account's password.

The database is created automatically. Back up `data/zovup.sqlite` to preserve
accounts and game progress. Set `PORT` or `ZOVUP_DB_PATH` to use a different
port or database file.

Administrators can view account names, balances, inventory counts, and game
statistics; credit stars, grant gifts, promote another account to admin, and
set a new password for another account. Passwords are stored as salted scrypt
hashes and are never viewable. Password resets sign out the affected account.
Admin access is seeded from the environment; it cannot be enabled by users
themselves. The configured administrator is restored with the configured
password if another administrator removes that role, and cannot be demoted
through the admin panel.

The site includes synthesized sound effects and a sound on/off button.

## Publish on Render

The root `render.yaml` describes a public Node.js service on Render's free
plan. It uses SQLite on the service filesystem, which is not persistent:
restarts or redeploys may erase accounts and game progress. The free service
may also sleep when idle and take longer to respond to the first visit.

1. Push this project to a GitHub repository you control.
2. In Render, choose **New → Blueprint** and connect that repository.
3. Set a new strong `ZOVUP_ADMIN_PASSWORD` for the preconfigured `lakikot`
   administrator.
4. Deploy. Render will show the public `onrender.com` address when the service
   is ready.

Visitors can open that address without signing into GitHub. They will still
need a ZovUp account to use the game. The SQLite database currently in
Codespaces is not copied to Render; the deployed service starts with a fresh
database and the admin account configured during deployment.
