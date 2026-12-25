# Mailroom design

One person looks at this alone, on a laptop, by day and by night. It should answer "is my email
all right?" in seconds, and be good to look at while it does.

The ground is true black in the dark theme and white in the light one. Depth comes from hairlines
and light, never from grey panels. Colour, surface and light carry meaning here. They are not
decoration on top of it. The starting point was Resend's dashboard, which does this very well.

## The pieces

- **Tile** (`ui/tile.tsx`). A small lit window. The hue says how it went, the glyph says what it is.
  32px in a row, 80px at the top of a page about one thing.
- **Card** (`ui/card.tsx`). One subject per card. Cards never sit inside cards.
- **Figure** (`ui/figure.tsx`). A label, one large light number, and how far it moved since the period
  before. Green or red only when the change is good or bad news.
- **Frame** (`charts/frame.tsx`). What every chart shares: grid, scale, dates, the lit day. Pointing at
  a day lights the same day in every chart on the page, and only the chart under the pointer says more.
- **Area chart** for how much and when. Today is dashed, because it is not over.
- **Rate bars** for a rate per day, with the line where providers start to act.
- **Count bars** for how many per day, when there is no rate to speak of.
- **Bounce rows**, one per domain on the same days, sized by square root so one bounce still shows
  next to a hundred. While a day is lit, the total column shows that day.
- **Trend**: a type's volume in a table row. Each row has its own scale, because it shows when, not
  how much. The number next to it says how much.
- **Pattern**: a rule as people read it, with a gap where anything can go.
- **Letter**: a broadcast as it lands, its line in an inbox and then the email. It sits next to the
  words while they are written, and under the results once it is sent.
- **Field** (`ui/field.tsx`). A name, something to type in, and a hint only when the name is not enough.
- **Trail** on the email page: what happened, left to right on a dot grid, with the wait on the line.

## Rules

- **It says what needs attention first**, in words, each with the one thing to do about it.
- **Sentence case everywhere.** Labels are quiet because they are small and grey, not because they
  are in capitals.
- **A bounce says why** in the list, instead of "Bounced" on every line.
- **Every rate shows its two numbers.** What a provider cannot report reads "Not reported" with the
  reason on hover, and never counts as zero.
- **Sending says the number.** The button that sends reads "Send to 989 people", never "Confirm".
- **Previews never load anything remote,** so looking at an email cannot count as an open.
- **Provider marks have no colour,** so they never compete with an outcome.

## Tokens

All in `web/src/styles/tokens.css`. A component that takes an outcome's colour sets `data-tone` and
reads `--tone`, `--tone-ink` and `--tone-wash`, so no component names a hue.

| Tone   | Means                                    |
| ------ | ---------------------------------------- |
| green  | Delivered, healthy, verified             |
| blue   | Opened                                   |
| violet | Clicked                                  |
| red    | Bounced, failed, at risk                 |
| amber  | Marked as spam, near a limit, unfinished |
| slate  | On its way, or nothing to judge          |

Colour never works alone: every tone comes with a word, a glyph or a legend.

Type is Inter with its optical sizes, self-hosted. Titles and figures use the display cut. Ids and
server replies use the system monospace. Numbers in columns are tabular.

| Role                 | Size                                |
| -------------------- | ----------------------------------- |
| Figure               | 36/42, weight 380, tracked -0.04em  |
| Page title           | 28/34, weight 550, tracked -0.026em |
| Body, controls, rows | 14/20                               |
| Label, heading bar   | 12/16                               |
| Axis                 | 11/14                               |

Radii: 22px cards, 17px menus, 12px controls and heading bars, 8px badges. Gaps between cards 24px.

## Motion

Controls 160ms, menus 160ms, dialogs 200ms. Charts draw themselves once, from left to right, when
they first appear. Only opacity, transform and clip move. With reduced motion, movement is removed
and fades stay.

## Words

Sentence case. Buttons name their action. Errors say what is wrong and what to do about it.
