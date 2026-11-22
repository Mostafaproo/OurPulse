# OurPulse 🧍‍♂️🧍‍♀️🧍

![OurPulse: a reminder every morning, a quick standup form, and one report for the team](slack/banner.png)

A Slack bot that runs the **daily standup** for the Our Education teams (Testing, Frontend and Backend), so nobody has to type their status into the channel by hand every day.

## What does the bot do?

OurPulse runs the **daily standup** in Slack, without a meeting: everyone writes what they did and what they'll do next, and the bot collects it and shows it to the whole team in one place.

### How the day goes

1. **Reminder:** At the team's time (e.g. 10:00 AM, Sunday to Thursday), the bot sends everyone a private message with a **✍️ Write standup** button.
2. **Writing:** Click the button or type `/ourpulse` to open a short form with the team's questions: What did you do yesterday? What will you do today? Is anything blocking you? You can edit your answers all day.
3. **Second reminder:** Anyone who hasn't written yet gets a second reminder an hour later.
4. **Report:** At the report time (e.g. 12:00 PM), the bot posts one message in the team channel with how many people posted (e.g. 4 of 5), ⚠️ who needs help, who hasn't posted yet, and everyone's details. If someone writes late, the same report updates itself, with no extra messages.

### Each team has its own settings

Each team has its own channel, questions and schedule. From the **Home** tab on the bot's page you can change the workdays, the reminder and report times, the questions, the members and leads, and the report style: details in a thread, grouped by person, grouped by question, or each standup posted as soon as it's written.

### Who can change what

- **Workspace admin:** every team; can also create and delete teams and pick the leads.
- **Lead:** their own team only (its settings, questions and members).
- **Any member:** writes their own standup and can join a team.

All the commands are in [Slack commands](#slack-commands) below.


## Status

| Step | Status |
|---|---|
| 1. Slack app and first bot | ✅ |
| 2. Teams, the form, MongoDB, and posting in the team channel | ✅ |
| 3. Schedule and reminders (Sunday to Thursday at 10:00, a second reminder an hour later) | ✅ |
| 4. The report (at 12:00, standups in a thread) | ✅ |
| 5. Settings from Slack (Home tab, admins and a lead per team) | ✅ |
| 6. History and reports | 🔜 |

## First-time setup

1. **Create the app:** open [api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From a manifest** → pick the workspace → **YAML** tab → paste the contents of [`slack/manifest.yml`](slack/manifest.yml) → **Create**
2. **App-level token:** **Basic Information** → **App-Level Tokens** → **Generate Token and Scopes** → add the `connections:write` scope → copy the token that starts with `xapp-`
3. **Install:** **Install App** → **Install to Workspace** → copy the **Bot User OAuth Token** that starts with `xoxb-`
4. **Put both tokens in `.env`** (open it from VS Code, not PowerShell). If MongoDB isn't on `127.0.0.1:27017`, add `MONGODB_URI`
5. Run:

```powershell
npm install
npm run seed
npm run dev
```

6. In Slack: create a channel for each team, and in each one type `/invite @OurPulse` and then `/ourpulse link backend` (or `frontend` or `testing`). You can also pick the channel from **Settings** in the Home tab
7. Anyone can now type `/ourpulse` and write their standup
8. Settings (times, questions, members, leads, new teams): **Apps → OurPulse → Home tab**, or `/ourpulse settings`

> **App icon:** Slack doesn't take it from the manifest, so upload it by hand: **Basic Information** → **Display Information** → **App icon** → upload [`slack/icon.png`](slack/icon.png) → **Save Changes**. (The source is [`slack/icon.svg`](slack/icon.svg) if you want to edit it.)

> **Home tab pictures (optional):** the top of the Home tab can show the pictures in [`slack/`](slack/): the three cards ([`card-1.png`](slack/card-1.png), [`card-2.png`](slack/card-2.png), [`card-3.png`](slack/card-3.png)) or the one-picture banner above ([`banner.png`](slack/banner.png)). Send them in a **public** channel the bot is in → open each one → **⋮** → **Copy link to file** (the link has `/files/` in it) → put the links in `.env`, in order and separated by commas: `HOME_BANNER_URL=<link 1>,<link 2>,<link 3>`. Pictures uploaded to Slack show one under another. To show them **side by side** (a carousel), the links must be public `https://` image links instead: Slack refuses files uploaded to Slack inside carousel cards. If Slack can't show the pictures, the Home tab simply shows without them and the bot logs why. To change the pictures, edit [`slack/banner.html`](slack/banner.html) and draw them again with `npm run banner` (needs Edge or Chrome).

> **If the app was created before step 5:** update the manifest (**App Manifest** → paste `slack/manifest.yml` → **Save**, and **Reinstall** if Slack asks) so the Home tab and the `app_home_opened` event work.

## Slack commands

| Command | What it does |
|---|---|
| `/ourpulse` | Write today's standup (or edit it) |
| `/ourpulse join` | Join another team |
| `/ourpulse teams` | Teams and channels, reminder and report times, and members |
| `/ourpulse settings` | A link to the Home tab: your teams, and team management |
| `/ourpulse link <team>` | **Admins and the team's lead:** links the current channel to a team |
| `/ourpulse remind <team>` | **Admins and the team's lead:** reminds everyone who hasn't written yet, right now |
| `/ourpulse report <team>` | **Admins and the team's lead:** posts today's report now (or refreshes it) |
| `/ourpulse whoami` and `/ourpulse help` | Your details, and help |

## Project commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the bot and restarts it on every save |
| `npm start` | Runs it without watch. Reads `.env` if it exists, otherwise the environment variables (that's how it runs on a server) |
| `npm run seed` | Creates the three teams if they don't exist, and gives old teams the default settings (reminders, report, leads). Safe to run more than once |
| `npm run banner` | Draws the Home tab pictures in `slack/` again from `slack/banner.html` (the one-picture banner and the 3 carousel cards), with Edge or Chrome |
| `npm run backup` | Saves the whole database to `backups/<date_time>/`, one JSON file per collection, in about a second. No extra tools needed |
| `npm run restore <backup>` | Puts a backup back (each collection in the backup is replaced). **Stop the bot first.** It saves the current data first, so it can be undone the same way. Without a name it lists the backups |
| `npm test` | 117 tests (needs MongoDB running; uses temporary databases that are dropped at the end) |

**Backups:**

- `backups/` is git-ignored because it holds people's standups. Don't share it.
- To back up another database (Atlas, for example), set the URI for that terminal only:

  ```powershell
  $env:MONGODB_URI = "mongodb+srv://..."; npm run backup; Remove-Item Env:MONGODB_URI
  ```

- Indexes aren't in the files: the bot creates them when it starts.
