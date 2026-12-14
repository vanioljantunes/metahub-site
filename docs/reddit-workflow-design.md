# Reddit workflow: design system

How closed MetaHub questions go to Reddit, and how the admin and team pages show it.
Code: `app/assets/forum.js` (`JOB`, `jobState`, `stTag`, the Assign list and `redditTeamView`) and the
"Reddit jobs" block in `app/assets/forum.css`.

## Flow

1. **All.** Only closed questions (a MetaHub team answer exists). The admin approves or denies.
2. **Selected.** The admin writes how it reads on Reddit and approves the text.
3. **Assign.** The admin picks a question poster and a reply person.
4. The question poster posts on Reddit and saves the link. This is the only link in the flow.
5. The reply person opens that link, replies on Reddit and ticks **Replied**.
6. The admin opens the same link, checks the reply and marks it **Verified**.

A question flagged From Reddit is already on Reddit: it has no question poster, and the admin saves the thread link instead.

After Approve and after Approve text, the view moves to the stage where the card now sits.

## Tokens

| Token | Use | Colours (bg / text) |
|---|---|---|
| `ready` | the person looking at the card can act now | `#13294a` / `#7fb2ff` |
| `waiting` | someone else acts next; no button | `#1c2433` / `#9aa4b2` |
| `verify` | waiting for the admin's check | `#3a2f12` / `#f1c35a` |
| `done` | posted, replied or verified | `#10301f` / `#5fd08f` |
| primary | the one filled button of a card | mint `#5cc9b0` |

Every colour comes with its text label. The Team panel's load bar uses the same ready / waiting / done colours.

## Card

One component on both pages (`.fo-job`):

1. Title and one status tag.
2. One status line: what happens next and who does it. The question link sits here when it exists.
3. Only the fields this state needs.
4. At most one primary action. Full width on a phone.
5. Secondary actions are text links in the footer (Edit the text, Change people, Undo verify).

Waiting and finished cards have no button. Finished team jobs fold into Done.

## States and their one action

| Page | State | Tag | Primary action |
|---|---|---|---|
| Admin, Assign | Needs people | ready | choose the two people (saves on pick) |
| Admin, Assign | Waiting for link | waiting | none (From Reddit: Save link) |
| Admin, Assign | Waiting for reply | waiting | none |
| Admin, Assign | To verify | verify | Verify |
| Admin, Assign | Verified | done | none (Undo verify in the footer) |
| Team, poster | To post | ready | Save link |
| Team, poster | Posted | done | none |
| Team, reply person | Waiting for link | waiting | none |
| Team, reply person | To reply | ready | tick Replied |
| Team, reply person | Replied | done | none (untick to undo) |
| Team, both | Verified | done | none |

Admin Assign order: To verify, Needs people, Waiting for link, Waiting for reply, Verified.
Team order: actions first, waiting next, done folded.

## Removed

- The reply link box and every second link.
- Copy boxes, Open Reddit and Save link on the admin card; they belong to the poster.
- Title and Text as two copy boxes: one block, title then question.
- The repeated Closed status in the All list (everything there is closed).

## Not taken from the reviews

- Removing the Team load panel: the owner asked for workload graphics.
- A Send button after choosing people: picking already saves, so a button would be a second step.
- Autosave and an overflow menu in Selected: more moving parts than the brief asks for.
- Dropping the Demo tag: the owner asked for demo data to be marked.
