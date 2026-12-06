# Box Stock

Each Renegade box carries an NFC tag. Tapping it with a phone opens that box's
page at https://yarvo-pty-ltd.github.io/box-stock/, where each item has a
plus and a minus button.

The counts live in `stock.json` in the private repo
`Yarvo-Pty-Ltd/box-stock-data`. Every save is a commit, so the repo's history
is the stock log: `50 mm PVC elbows -2 = 10`. Taps made in a burst go out as
one commit.

## Install kits

A kit is the parts one install uses, for example `Studio install`: 4 elbows,
1 skimmer lid. Add one under Install kits on the All boxes page, then Edit
kit to list its parts from any box. Take kit (tap twice) takes every part
out of its box in one commit. A part short of stock takes what is there and
shows as short. Put it back, shown straight after, undoes exactly that take.

## Count a box

Count box on a box page swaps the steppers for number fields. Type what is
really there and Save count: every count is set and the box shows "checked"
with the date. Taps still waiting to save go out first. The − and + beside
each field change the typed number only.

## Stocktake

Stocktake on All boxes walks every box with items through the count screen,
in list order: Save, next box, Skip, or Stop. Leaving the box by any other
link ends the walk.

Each walk that saves at least one box is also written to `box-stock-data` as
`stocktakes/YYYY-MM-DD-HHMM.csv` (phone's local time), columns `box, item,
count, unit`, one row per item in each counted box. Open two in Excel to
compare. A skipped box has no rows. The phone keeps the file until GitHub
has it, so a stocktake done without signal is sent later.

## Item photos

Edit items > Add photo takes or picks a photo. The phone shrinks it to at
most 1000 px as a JPEG of about 150 KB, which also drops the photo's GPS
position, and saves it as `images/<item id>.jpg` in `box-stock-data`. Each
phone downloads a photo once and keeps it. Replacing or removing a photo
leaves the old one in the repo history.

## Categories

Each item has a category, typed or picked under Edit items. The item row
shows the category's icon, or the item's photo when it has one, and the All
boxes list shows the icons of what each box holds. Nine categories ship with
an icon in `assets/cats/`: Plumbing, Electrical, Fixings, Sealants, Concrete,
Tools, PPE, Fencing, General. An item with no category shows General.

A category typed in with no icon is recorded in `stock.json` under `cats`
with `needsIcon: true`. It shows its first letter until its icon exists, and
All boxes lists it under Icons to make. To make one:

1. Render it with Codex (`/codex-image`) in the style of `art/icon-sheet.png`:
   a flat icon, teal `#0E7774` and near-black `#10201F` on white.
2. `python tools/icons.py one <render.png> <key>`, where the key is the
   category's `id` in `stock.json`. It writes `assets/cats/<key>.png`.
3. Commit and push. The first phone to load the new icon sets `needsIcon` to
   false, which empties it from Icons to make.

`python tools/icons.py sheet art/icon-sheet.png` and `art art/box-art.png`
rebuild the built-in icons and the box art from the Codex renders in `art/`.

## Don't refill

For stock that will not be bought again, tick Don't refill on the item under
Edit items. The item stays in the box and still counts down, but it never
shows as low or under Running low. At 0 it reads "Used up, no refill": delete
it then, or untick the box if the item goes back on the order list.

## Liquids

For bottles that get part used, such as PVC priming fluid, tick Liquid on the
item under Edit items. The stepper then counts sealed bottles, and the row
gets Open a bottle, which takes one sealed bottle and adds it as open and
full. Each open bottle has its own slider in tenths, so two open bottles show
as two sliders: judge each by eye and let go to save. A bottle slid to empty
shows Bin it (tap twice).

Running low counts sealed bottles plus the open levels: 1 sealed with open
bottles at 30% and 20% is 1.5 bottles. Count box sets the sealed count only;
set the open bottles with their sliders.

## Rolls

For a roll measured in metres, such as the orange electrical warning tape,
tick Roll on the item under Edit items and give its sizes:

- Core diameter: across the cardboard tube, in mm.
- Thickness of the film in mm.
- Across the roll now: today's measurement across the roll, in mm.

Save and work out metres saves the sizes and the metres left in one go.
If the thickness is unknown, leave it empty and open Don't know the
thickness?: give a new, unused roll's length on the label (m) and how wide
it was when new (mm). That works the thickness out more reliably than
measuring a film about 0.1 mm thick. Those two fields are not today's
measurement.

The row then shows about how many metres are left. To update it later,
measure across the roll in mm and tap Work out metres. The material is a
ring, so

    metres = pi x (outer^2 - core^2) / (4 x thickness) / 1000   (sizes in mm)

A 76 mm core, 300 mm across and 0.1 mm film is 661 m. Film that is loosely
wound reads high, so treat the figure as approximate. Low at is in metres.

## Read out

For a spoken QA check with two people. Read out on the All boxes page lists
every box's items, box by box, with what to say for each: `7 kg`, `about
341 m`, `1 sealed, open 20%`. Read out on a box page lists that box only.
One person reads each line aloud, the other checks it against the box, and
a tap ticks the line once it matches. Ticks stay on that phone and change
nothing; fix a wrong count on the box page.

## Trailer

Add a box or trailer > Add trailer makes a trailer. Its items are the tools
on its side that go to site, each with how many should be on it (the field
that is Low at on a box). Check trailer swaps the steppers for number
fields: count the tools, Save check, and the page names anything missing,
e.g. "Missing: 1 Shovels." The commit says the same, and All boxes lists
missing tools under Missing from the trailer, apart from Running low. A
tool shows missing at one fewer than it should have; a box item shows low
at its number.

The trailer art is `art/trailer-art.png`, a Codex render, cut with
`python tools/icons.py art art/trailer-art.png`.

## Box labels

Each box page ends with a 90 x 50 mm label: the box art, the box name, the
icons of what is inside and a Tap phone here mark. Save label downloads it as
a PNG to print and stick over the NFC tag. It redraws when the box's items
change, so print it once the box is filled.

## Make the tag code (once)

The tag code is a fine-grained GitHub token that can only read and write
`box-stock-data`.

1. Open https://github.com/settings/personal-access-tokens/new
2. Name: `box-stock tags`. Resource owner: `Yarvo-Pty-Ltd`.
3. Expiration: the longest offered. GitHub emails before it runs out.
4. Repository access: Only select repositories > `box-stock-data`.
5. Permissions > Repository > Contents: Read and write. Nothing else.
6. Generate, then copy the token (`github_pat_...`). If the org asks for
   approval, approve it under the org's Settings > Personal access tokens.

The token goes only on the tags and phones. Never commit it.

## Write a tag

1. On your phone, open https://yarvo-pty-ltd.github.io/box-stock/ and paste
   the token into "No tag yet?". The phone keeps it after that.
2. Add the box, open it, and tap Copy link at the bottom of its page.
3. In an NFC writer app (NFC Tools on iPhone or Android), write the link to
   an NTAG215 sticker as a URL record, then stick it on the box.

## Add it to the home screen

Tap a box tag first, so the address carries the code, then in Safari use
Share > Add to Home Screen. The icon opens the app at that box. An NFC tap
still opens Safari, not the home screen app: iOS sends every tag to Safari.

`manifest.webmanifest` has no `start_url` on purpose. Without one the app
opens at the address it was added from, which is what carries the code.

Icons live in `assets/icons/`: `icon-1024.png` is the master (also the App
Store size), the others are cut from it. The art came from Codex imagegen,
and the wordmark on top is the site's own Inter Tight 700 in `#008A8A`.

## Change the code

Anyone who reads a tag has the code, and with it can change `stock.json`.
The history keeps every version, so a bad change can be reverted. To cut off
old tags, delete the token in GitHub settings, make a new one, and rewrite
every tag.

## Undo a wrong count

Edit the number on the box page, or revert the commit in `box-stock-data`.

Tests, run from this folder: `node gates/test-store.js` (stock rules,
categories and two phones saving at once) and `node gates/smoke.js` (page in
headless Edge against a fake GitHub API, including categories and labels).
