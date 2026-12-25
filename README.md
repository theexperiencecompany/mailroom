# Mailroom

See every email you send, from every provider, in one place on your own computer.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/overview-light.webp">
  <img src="docs/overview-dark.webp" alt="The overview: what needs attention, then emails sent and delivered over the last 30 days as a line chart">
</picture>

Resend, Cloudflare and Amazon SES each have their own dashboard, count things their own way, and delete your history after about 30 days. Mailroom reads all of them, keeps what it has read, and tells you in words what needs attention.

## What it does

- **Says what is wrong first.** "120 of 158 bounces are test addresses", with a button that does something about it.
- **Follows each email.** Sent, delayed, delivered, opened, clicked or bounced, with the wait between steps and the receiving server's own words when it was refused.
- **Sorts email into types.** Receipts, welcome emails, digests: name them once, and see how each one does. It finds subjects that look alike for you, and sorts what you already sent.
- **Puts rates next to their limits.** Bounce and spam rates are drawn with the line where providers start to act, and a domain that was in trouble but no longer is says so.
- **Compares block lists.** Which addresses one provider refuses to mail while another still would.
- **Writes to many people at once.** Write a broadcast next to the email itself, pick an audience, see how many people that is, and send it with Touch ID. It goes out a little a day, and pauses itself when too many bounce. This part needs [a service that sends](#broadcasts).
- **Works with your agent.** An MCP server lets it read results and write drafts. It cannot press Send.
- **Checks your domains.** DNS records, tracking and health for every domain, at every provider.
- **Works from the keyboard.** <kbd>⌘</kbd> <kbd>K</kbd> finds any email, page or action. <kbd>?</kbd> lists the rest.

|                                                                                              |                                                                                             |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| ![The list of emails, each with its status, subject and provider](docs/emails.webp)          | ![One bounced email: three delays, then the reason and the server's reply](docs/email.webp) |
| ![Bounces by reason, and by domain and day](docs/bounces.webp)                               | ![A domain's health, with its DNS records at two providers](docs/domain.webp)               |
| ![Types of email, each with its volume over time and its rates](docs/types.webp)             | ![One type: how much was sent, and its bounce, spam, open and click rates](docs/type.webp)  |
| ![Writing a broadcast: who gets it, what it says, and the email itself](docs/broadcast.webp) | ![A broadcast being sent: how far it got and how its emails did](docs/broadcast-sent.webp)  |

Every name, address and number in these pictures is invented.

## Start

You need [Node.js](https://nodejs.org) 26 or newer and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/theexperiencecompany/mailroom
cd mailroom
pnpm install
pnpm start
```

Open http://127.0.0.1:4180 and connect a provider. The app tells you which key to create and where. To look around first, open http://127.0.0.1:4180/demo/, which is full of invented mail.

## Providers

|                          | Resend     | Cloudflare             | Amazon SES |
| ------------------------ | ---------- | ---------------------- | ---------- |
| Delivered and bounced    | Yes        | Yes                    | Yes        |
| Opened and clicked       | Yes        | Not tracked            | Yes        |
| Marked as spam           | Yes        | Per day, not per email | Yes        |
| What the email said      | Yes        | Yes                    | Not kept   |
| Domains and block lists  | Yes        | Yes                    | Yes        |
| Sending limit            | Not shared | Yes                    | Yes        |
| History when you connect | 30 days    | 31 days                | 30 days    |

A rate never includes email from a provider that cannot report it, and Mailroom says "Not reported" instead of showing a zero.

The Amazon SES adapter is written and tested against AWS's documented formats. It has not been run on a live account yet, so [tell us](https://github.com/theexperiencecompany/mailroom/issues) how it goes. It needs Virtual Deliverability Manager, which AWS charges for.

## Your data

- **It stays on your computer.** The server only listens on `127.0.0.1` and refuses requests from other websites. There is no account, no tracking and no cloud part.
- **Mailroom only reads your providers.** Each adapter lists the requests it may make, and anything else is stopped before it reaches the network. It cannot send, change or delete anything there. Broadcasts are sent by your own service, and only after your finger.
- **Keys are encrypted** and never reach the browser or a log. On macOS the master key is in the Keychain. On other systems it is `data/master.key`, which only your user can read.
- **Looking is not opening.** A preview loads nothing from the internet, so it never counts as an open.

Everything is in `data/mailroom.db`. Copy the folder to back it up, or delete it to start again. `MAILROOM_DATA` moves the folder and `MAILROOM_PORT` changes the port.

## Broadcasts

Mailroom does not hold your contacts and does not send. Your own service does, because it already knows who your users are, who opted out and what else is going out today. Mailroom is where you write, check, approve and watch.

Give it the service's address and a key, and say who the email is from in `data/brand.json`:

```sh
MAILROOM_BROADCASTS_URL=https://api.example.com/v1
MAILROOM_BROADCASTS_TOKEN=a-long-random-key
```

```json
{
  "name": "Tidewater",
  "address": "Tidewater Ltd, 4 Harbour Row, Fernmouth",
  "logo": "https://tidewater.example/logo.png",
  "color": "#0f6fde"
}
```

The address goes at the end of every broadcast, as the law in most countries asks. `logo` can be left out.

The service answers these, in JSON, to requests that carry the key as `X-Mailroom-Token`. The shapes are in [`shared/broadcasts.ts`](shared/broadcasts.ts), and [`server/demo/broadcasts.ts`](server/demo/broadcasts.ts) is a small one to copy.

| Request                                          | What it does                                                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `GET`, `POST /audiences`                         | Lists or saves audiences. An audience is a rule, not a list.                                          |
| `POST /audiences/count`                          | Says how many people a rule reaches now.                                                              |
| `PUT`, `DELETE /audiences/:id`                   | Changes or deletes one.                                                                               |
| `GET`, `POST /broadcasts`                        | Lists broadcasts, or saves a draft.                                                                   |
| `GET`, `PUT`, `DELETE /broadcasts/:id`           | Reads, changes or deletes one. Only a draft can change.                                               |
| `POST /broadcasts/:id/test`                      | Sends it to your test accounts. Returns their addresses.                                              |
| `POST /broadcasts/:id/send`                      | Starts sending, if the audience is still about `people` strong and `updated_at` is still the draft's. |
| `POST /broadcasts/:id/pause`, `resume`, `cancel` | Holds it, carries on, or stops it for good.                                                           |

The `html` it gets holds `{{name}}` and `{{unsubscribe_url}}`, for the service to fill in for each reader. When it refuses something, the `message` it answers with is shown as it is.

**Only a person can send.** Mailroom has no login, so sending, and carrying on after a pause, ask for a passkey such as Touch ID. The first one you set up is the only one. It approves one broadcast, as it reads at that moment, for the number of people you were shown.

**It stops itself.** After 200 emails, Mailroom pauses a broadcast once 4% bounced or 0.08% of readers marked it as spam. That is where providers step in.

## Visits

An open says little, because some mail apps open everything by themselves, and Cloudflare reports none. A visit says more: someone followed a link in the email to your site. If your site tells [PostHog](https://posthog.com) about those visits, Mailroom can show them next to each type.

Give it a personal API key that has only the Query Read scope, and describe the event in `data/visits.json`:

```sh
MAILROOM_POSTHOG_KEY=phx_...
```

```json
{
  "host": "https://us.posthog.com",
  "project": 1,
  "event": "email_visit",
  "campaign": "utm_campaign",
  "content": "utm_content",
  "since": "2026-12-01",
  "types": { "Welcome": "welcome", "Trial ending": "trial/last_day" }
}
```

`campaign` and `content` are the event's properties that say which email it was. `types` names your types as they are called in Mailroom, and `content` can be left out. `since` is the first day you counted.

## Agents

The MCP server is at `/mcp`:

```sh
claude mcp add --transport http mailroom http://127.0.0.1:4180/mcp
```

An agent can read how each type of email is doing, look up and save audiences, write and change drafts, send a test to your test accounts, and pause a broadcast. There is no tool to send one.

## Keep it running on a server

Mailroom has no login, so anyone who can open it can read your email. Put it on a private network such as [Tailscale](https://tailscale.com), never on the open internet. `MAILROOM_URL` is the address you will open it at, and requests for any other are refused.

```ini
# ~/.config/systemd/user/mailroom.service
[Unit]
Description=Mailroom
After=network-online.target

[Service]
WorkingDirectory=%h/mailroom
Environment=MAILROOM_URL=https://my-server.my-tailnet.ts.net:4180
ExecStart=/usr/bin/env pnpm start
Restart=always
RestartSec=5
NoNewPrivileges=yes
UMask=0077

[Install]
WantedBy=default.target
```

```sh
systemctl --user enable --now mailroom
tailscale serve --bg --https=4180 http://127.0.0.1:4180
```

## Add a provider

Write one file in `server/providers/` that exports a `ProviderAdapter`, and add it to `server/providers/registry.ts`. The adapter says what the provider can report, which fields its connect form has, and how to turn its answers into emails, events, domains and blocked addresses. The pages read that and need no change. `resend.ts` is a good one to copy.

## Work on it

```sh
pnpm dev     # runs from source and reloads as you type
pnpm check   # types and lint
pnpm test
```

- `shared/`: the model both sides use, such as statuses, bounce reasons and ranges.
- `server/providers/`: one adapter per provider, and the transport that guards them.
- `server/sync/`: reading, resuming and storing.
- `server/queries/`: every number on the pages.
- `server/demo/`: providers that answer with invented mail in the real formats.
- `web/src/`: the pages. [DESIGN.md](DESIGN.md) explains how they should look and why.

Found a security problem? [Report it privately](https://github.com/theexperiencecompany/mailroom/security/advisories/new).

## Credits

The look owes a lot to [Resend](https://resend.com)'s dashboard. Provider marks are from [Simple Icons](https://simpleicons.org), icons from [Lucide](https://lucide.dev), and the typeface is [Inter](https://rsms.me/inter/). Mailroom is not affiliated with any of the providers it reads.

[MIT](LICENSE)
