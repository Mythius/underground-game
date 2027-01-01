# Plan

Last updated 29 December 2026.

People have been playing this game for almost three months and it works well. **Part 1** is new content the owner asked for: it's built and waits for the owner to play it. **Part 2** is a cleanup, on hold until later. Neither may break what's there.

## Where things stand

| Work | State |
|---|---|
| A–J: all the new content | **Built**, and checked by tests and in a real browser. Not played by hand yet |
| Commit | On the branch `new-content`, not merged into `main` yet. Everything is committed and on GitHub. `~/underground-test` on the server doesn't have item 18 under "Next" yet |
| Live game | Untouched. Still runs commit `44b0edc` |
| Part 2: cleanup | On hold. Most of its step 1 (unreliable tests) is done |

**Next:** the owner plays the test copy, says what to change, then decides on merging it into `main` and going live. The owner's next wishes are listed under "Next" in Part 1.

## Rules

- **Never restart the live server without being told to.**
- **Build and try everything on the test copy first.**
- **Everything already in the game keeps working**, and existing accounts still load.
- **Run the tests before and after every change.** New features get their own tests.
- **Small commits, one thing each**, so any can be undone alone.
- Numbers go in `src/config.js`, and every message from a player is checked in `src/net/protocol.js`.

## How the project works

The README is out of date, so start here:

- `src/index.js`: HTTP, admin routes, sign-in, WebSocket messages, shutdown.
- `src/game/RoomManager.js`: runs the town, the underground, the four worlds below and the tutorial as separate rooms.
- `src/game/Room.js`: the 30-ticks-a-second loop, snapshots, events and saving.
- `src/game/World.js`: the simulation, with no networking. It steps one module per feature; most explain themselves in a comment at the top.
- `src/config.js` has the tunable numbers; `src/net/protocol.js` has every message.
- `public/index.html`: the whole client, about 16,700 lines, no build step.
- `data/` (ignored by git): accounts in `game.db`, plus sounds, music, dialogue and `player-radio/` (players' songs).

## Testing

**Don't work in `~/Github/underground-game`: that's the live game.** Use `~/underground-test` on the server, a separate clone with its own data.

```bash
export PATH=$HOME/.nvm/versions/node/v25.7.0/bin:$PATH
cd ~/underground-test
nice -n 19 node --test                                    # about 10 seconds
nice -n 19 node --test --test-name-pattern="flash flood"  # one test
nice -n 19 node scripts/try.js                            # a private copy to play, everyone an admin
```

In `scripts/try.js`, typing `give grenade` or `give vodka 20` in the chat puts it in your hotbar, `skip season` jumps to the next one, `give money 5000` pays you that in cash and again in your bank, and Admin → "Spawn in" opens every world. It only answers its own machine and won't start in the live folder.

To play the copy from the PC, open an SSH tunnel (`ssh -L 5055:127.0.0.1:5055 …`) and go to http://localhost:5055. Stop the copy afterwards. The microphone works on localhost and on https, not on a plain http address.

The PC's own Node (18) is too old, but a portable Node 22.13 or newer runs the tests and the game there too.

# Part 1: New content

**Decided by the owner:** new weapons work everywhere, under the usual star rules. Each world has its own theme. Paint is freehand, fades, and is gone after two years of seasons. Weapons come from underground traders, different ones on each level. Mines and tripwires go about 10 minutes after their owner leaves. Everyone near a car hears its owner's songs. Voice chat. A new look with the same layout.

**Chosen while building, for the owner to confirm or change:** everything marked *Chosen* below.

## What was built

**A–D. Weapons** (`src/game/ordnance.js`). All illegal, like the Molotov. Using one is 1 star if seen; hurting and killing count as usual, and whoever set a trap is blamed for it.

- **Grenade:** 2.4-second fuse, bounces off walls, sets off dynamite.
- **Mine:** you and your team always see yours; others only from close up. On foot it spares you and your team; any moving car sets it off, yours too. *Chosen:* 6 per player.
- **Tripwire:** click to string it. It takes a grenade or a loaded shotgun from your hotbar; R picks which. Like a mine, it spares your side on foot, but any moving car sets it off. *Chosen:* 4 per player.
- **Flamethrower:** burns fuel from the hotbar, leaves small fires, doesn't work underwater.
- **Harpoon gun:** *Chosen.* The one gun that fires underwater. Blades, grenades, mines and tripwires work there too.
- *Chosen:* for 5 seconds after spawning, you can't set off traps.

**E. Spray paint** (`src/game/streetart.js`). Buy a can at a market (30 ₽), hold click to draw, R for the next colour. The oldest paint goes first once someone's limit is reached. Settings can hide it. Seen spraying in town, you're fined 50 ₽ on the spot (at most every 30 seconds): no stars, no arrest. It fades steadily and is gone after two years of seasons (5 hours 20 minutes), or if the server restarts. It looks faded and worn, and only sticks to roads, town sidewalks, car roofs and the inside of factories (the town's, and players' warehouses). Paint on a roof rides along with the car; a player's own car keeps it in the garage, until it's repainted.

**F. Posters** (`src/game/furnishing.js`). 12 original designs, 25 ₽ at markets. R changes the design, click hangs it, E takes it down. *Chosen:* in your own home or warehouse they're saved; in the street or underground they stay until the restart, and anyone can tear them down.

**G. New look.** The menu is a Soviet poster; panels have red title strips, square corners and warm ink colours. Everything is where it was. It's in the `<style>` block of `public/index.html`: the section headed "the look", plus the greys above it changed to warm tones.

**H. Four worlds** (`src/game/depths.js`, `src/game/beasts.js`).

| World | How you get in | Dangers | Trader's new things (bottles of vodka) |
|---|---|---|---|
| 1. Underground | As before | As before | Grenades 2, mask 6, scuba tank 10 |
| 2. Ocean | Level 1's lake, with mask and tank | Air runs out in about 2 minutes; sharks, anglerfish, leviathan | Harpoon 5, mines 2, grenades 2 |
| 3. Jungle | The deep trench in the ocean | Raptors, triceratops, a T. rex that hunts by sound | Tripwires 1, grenades 2, shotgun 4, sheepskin coat 8 |
| 4. Lava land | The volcano in the jungle | Lava, rising rivers, crumbling ground; salamanders, magma golems | Flamethrower 8, fuel 1, coat 6 |
| 5. Frozen world | A cold lava tube | Cold; ice wolves, mammoths, the Master of the Ice | Coat 5, flamethrower 7, sniper 6, and the cheapest grenades, mines and tripwires |

- *Chosen:* the mask, tank and coat are worn, take no hotbar slot, and stay yours when you die.
- *Chosen:* camps are safe from beasts and refill air. Moving slowly through leaves or kelp hides you.
- *Chosen:* the final boss drops 15,000–25,000 ₽, gold and a sniper rifle. That's a lot next to the town's prices, so watch it.
- *Chosen:* dying below puts you back in town.
- An admin can go straight to any world with "Spawn in" on the menu.

**I. My radio** (`src/playersongs.js`). On the menu: add, name, reorder and delete songs. In your own car, V goes off, town's songs, my songs; N is next. *Chosen:* 10 songs each, 10 MB and 15 minutes a song, 10 GB in all, and only for players signed in with Google. The server never decodes the files; it only checks that they start like audio.

**J. Voice chat** (`src/net/voice.js`). Hold **K** for people nearby (it fades out by 900 units), **L** for your team anywhere, or the 🎙 buttons on a phone. The microphone opens the first time you talk and closes 20 seconds after the last. Voices go through the server and are never stored. Settings has on/off, volume and a mute list; muting someone also mutes their songs. *Chosen:* hearing others is on by default.

**Admin chat commands added:** `/wipepaint [name]`, `/songs [name]`, `/delsong id`, `/delsongs name` (also stops them uploading), `/allowsongs name`, `/mutevoice name`. Reports can be about paint, a song or voice chat.

**Billboards** (`src/game/billboards.js`; pictures in `public/index.html`, "the big billboards"). About 30 large propaganda billboards: up to 14 in town (on two posts by the road where there's room, otherwise on the flat roofs of apartment blocks and offices) and 18 along the roads outside. Eight pictures of our own, four about feeding the nation and four about standing by the government. The posts are solid; the panel goes see-through while you're behind it, hides you from others like a tree does, and is floodlit at night. They're worked out from the map, so they aren't saved with it and the same map always gets the same ones. How many and how far apart: `config.world.billboards`. The owner's reference pictures are in `docs/reference/billboards/`, for style only (one carries a print shop's watermark); don't put those files in the game.

**The edge of the map** (`src/game/mountains.js`; roads in `src/game/placement.js`, forest in `src/game/terrain.js`). Above ground only, and only seen on a newly made town (a saved map gets the mountains, but keeps its own roads and trees).

- **Mountains:** solid rock all the way round, 300 to 620 deep, snow-capped, on the maps too. Worked out from the map like the billboards, not saved with it. Nothing is built, parked or grown in them.
- **Tunnels:** the train comes out of one and goes into the other. Roads that run off the map end in a tunnel that's barred to everyone ("ПРОЕЗДА НЕТ"), at least one on each side.
- **Forest:** a thick band of big trees at the foot of the rock, about 4,600 extra. Trees are sent to the browser in a short form because of it.
- **Roads** (`wildEdges`): the outermost roads lose stretches at random, so the outskirts aren't a grid. What's left is all joined up, with no dead ends in the country. The town and the roads near it are as before.
- Settings: `config.world.mountains` and `config.world.wildEdges`; set to `null` and `false` for the old look.

**Bigger deep worlds** (`src/game/depths.js`, `config.depths`). The ocean, jungle, lava land and frozen world are now as big across as the town (`size: 168` cells, twice what they were each way); the first underground is unchanged. Everything in them grew with the room: 8 traders each, about 60 chests, 3 to 4 times the creatures. New:

- **Landmarks** (`LANDMARKS`): 7 in each world, of two kinds: shipwrecks and drowned villages; lost planes and nesting grounds; ruined fortresses and drilling rigs; polar stations and icebreakers. Each has 2 or 3 chests, one of them rich, and every other one has a pack about it. Its name comes up when you find it, and it's red on the map.
- **Air and warmth:** nowhere is more than about 22 cells' walk from air or 28 from a fire (`airWithin`, `warmWithin`).
- **Finding the way:** traders say roughly which way the passage down is (or the Master of the Ice's lair) and how far, and your browser remembers the parts of the map you've been through.
- **Speed:** all four are dug once, when the server starts (`depthMap()` keeps them), so nobody waits while someone goes down.

**Minigames** (`src/game/skillchecks.js`, `config.skill`). Robbing an ATM, shop or bank, picking a lock and picking a pocket are no longer a wait. Press F, then stop the marker in the green (click, F or Space). There's a spin bar and a slide bar.

- Hits needed: pocket 1, car or home lock 2, ATM or shop 3, bank 5. *Chosen:* prison locks and the oil hall 3.
- A miss makes a noise people nearby can notice. 3 misses and it fails, with 10 seconds before you can try again. A pocket gets one try. Esc gives up.
- The server judges every click, with an allowance for lag.

**Talking** (`src/smalltalk.js`, `src/game/townsfolk.js`). E on a townsperson opens a box with their name and job and a few things to say (keys 1 to 9). They tell you about life and gossip, give tips, and show the way to places. Answers fit the season, the time and whether you're wanted. They almost never talk to themselves any more. Every line can be changed in the dialogue editor.

**Casino** (`src/game/casino.js`, `tafl.js`, `poker.js`, `chance.js`, `config.casino`). One big legal one in town, only in a newly made town. E at a table; bets of 50 to 5,000 ₽ against the house or a friend, who walks up and presses E.

- **Memory:** 16, 20 or 24 cards against the clock; the faster, the more it pays (up to 3 times the bet).
- **Darts:** your hand sways, so timing counts. *Chosen:* 4 turns of 3 darts.
- **Hnefatafl:** 11 x 11, either side, three strengths. *Chosen:* defending pays less against the house, because it's easier.
- **Texas hold'em:** 2 to 6 at the table, with regulars who each have their own way of playing, or only friends. You sit down with 50 to 5,000 ₽ in chips and get up with what's in front of you; what's in the pot stays there. A friend can take a regular's chair between hands. *Chosen:* no limit, 30 seconds a turn; asleep twice running and you're out of the chair.
- **Roulette wheel:** one zero, everyone standing round it bets on the same spin. It turns when all who've bet press Spin, or after 20 seconds. *Chosen:* at most 500 ₽ on one number and 5,000 ₽ on red, a dozen and so on. The house keeps 2.7% in the long run.
- **Slot machines:** 10 to 250 ₽ a pull, up to 500 times the bet. *Chosen:* the machines keep about 7% in the long run.
- **Russian roulette,** in the back room, 2 to 6 at the table. The loser really dies and the last one left takes the pot. *Chosen:* you may spin the cylinder once, or walk out and lose your bet.
- The house plays you as often as you like, however much you win (the owner's decision). *Chosen:* winnings are paid in cash. Leaving a running game loses the bet.

## Next: asked for on 28 to 31 December 2026 (all done)

The owner's list. Every question was answered on 31 December 2026, and the owner said to build them one after another. Order: 11 and 12, 10, 8, 7, 9, 4, 5, 6, 3, 2, 1, 14.

1. **Done: something to ride in every lower world** (`src/game/mounts.js`, `src/game/minecarts.js`, `config.depths.mounts` and `minecarts`): a turtle in the ocean, a raptor in the jungle, a mammoth in the frozen world. Tame a wild one with the food that level's trader sells (kelp, meat, hay). It waits for you, bites while you ride it, takes part of the harm meant for you, and is saved with its health till it dies. In the lava land, minecarts on tracks instead.
2. **Done: the lower worlds are cave mazes** (`generateDepth` in `src/game/depths.js`, `config.depths.maze`): less than half of each is open now (it was three quarters), with winding passages, big caverns, a few loops and many dead ends, where most chests are. Fewer creatures, to match. The first underground is unchanged.
3. **Done: a natural disaster in each deep world,** at random every 35 to 45 minutes (`src/game/disasters.js`, `config.depths.disaster`): an earthquake in the ocean (no pocket of air holds, the sea bed splits), falling rocks in the jungle, an eruption in the lava land, a blizzard in the frozen world. 30 seconds of warning; the traders leave 7 seconds into it. Standing still kills you in seconds; dodging well usually gets you through with about half your health. Admins can start one with `/disaster`. The ways up and down stay open.
4. **Done: new dialogue for the traders,** a different man on each level (`src/characters.js`, `src/dialogue.js`).
5. **Done: the bunker key is permanent.** It's saved to the account, shown at the left of the screen, and never lost or used up.
6. **Done: a shooting range in the gun shops.** "Try it on the range" lends you any gun for free; it goes back when you leave. Steel plates that fall and paper targets that slide. Gun shops saved on an old map without room for it keep the small shop.
7. **Done: bodies turn into skeletons** after two seasons (80 minutes), and are gone after three. They can still be looted, and don't get you wanted.
8. **Done: items lying on the ground disappear** after 10 minutes, blinking for the last 30 seconds.
9. **Done: cars left without petrol look weathered:** it starts after 20 minutes and is at its worst after two seasons. Filling up stops it; a repaint makes the car look new.
10. **Done: an X marks where you last died,** on the map and on the ground. Only you see it, and it goes when you reach it.
11. **Done: screen effects** (`drawFx` in `public/index.html`): red edges that beat like a heart when badly hurt, dark blue and bubbles as your air runs out, flames along the bottom when you're on fire.
12. **Done: screen shake.** Crashes throw the whole view (the owner found the old shake too weak), being rammed counts too, and the ground jumps at each step of a big monster or a charging bear. Settings has "Screen shake and flashes" to turn it off.
13. **A complete rework of the UI and popups,** so it looks like a game on Steam and not an .io game. Being talked over with the owner (29 December 2026). Proposed: a real main menu; a nearly empty screen while playing; one big Tab screen with pages in place of separate popups; one layout for every shop, bank and trader; drawn icons in place of emoji; one style of message in one corner. **The owner agreed and added:** symbols over text, popup menus and side menus, and several loading screens and a main menu that move like propaganda films (a leader with his arm outstretched while troops march, war airships over the city, men swinging hammers one after another with sparks). Four styles were mocked up to choose from: Poster (slanted red and cream), Papers (passport, coupons, cardboard file), Control panel (metal, dials, lamps) and Quiet (thin white symbols, almost no boxes). **Chosen 29 December 2026: Poster, for every screen.** Built (30 December 2026): every screen. First the main menu and the loading screens (`public/film.js` draws the three moving posters, `public/symbols.js` the symbols: `sym('heart')`, or `<i data-sym="heart">`; the styles are under "the main menu and the loading screens" in `public/index.html`, sizes in `--u`). Then the game itself: its look is `public/ui.css`, what shows and when is `public/hud.js`. The hotbar (small, bottom middle) and the money (top right) are always there, as the owner asked. Health, the clock's small print, key hints and the next achievement slide away when nothing about them changes. Tab is the menu (bag, map, property, jobs, achievements, team, goons, keys, settings; M, J, T and B open their own page), the right mouse button a small popup of what you can do now, Q the trunk while driving. Every shop, trader, bank, cabinet and trunk has theirs on the left and yours on the right. Messages all come through `tell()` in one corner. Emoji in panels and on the canvas are turned into symbols (`EMOJI` in `public/symbols.js`): a new emoji needs a line there. The wanted stars stay off the screen on purpose (you know from the sirens). Not done: a real phone (only Chrome's phone mode was tried). The mock-up is in `docs/reference/ui-styles/`.
14. **Done: less lag in town** (`public/index.html`). Measured with the processor slowed 4 times: on foot in town 20 to 25 frames a second before, 60 now; driving 13 before, 59 now. Three things cost the most: everything inside a building was drawn and then hidden by its roof (`roofOn`, `underRoof`); the roads were painted afresh every frame (now a picture that slides along, `drawRoadPicture`); and every step checked all 8,000 trees and buildings (`solidsNear`). Settings has a **Low graphics** switch too, off unless you turn it on: fewer pixels, no tree shadows or smoke, less rain and snow. The server was never the cause (about 1 ms of its 33 ms a step).
15. **Done: the warehouse build menu.** A bar at the bottom with tabs (`public/build.js`), and a small popup on each machine you click.
16. **Done: the car builder and the scrapper,** both 5 by 3 tiles (`src/game/warehouse.js`).
17. **Done: the junkyard,** right beside a scrapyard (`src/game/junkyard.js`, `config.junkyard`; only in a newly made town). The owner, Uncle Fedya, trades scrap and parts, sells broken cars (three at a time, a new one every 7 minutes), buys cars you bought or built, and runs the crusher for 50 ₽. A broken car needs about 40% of what building one takes, put in by hand with E. The dog (`src/game/wolves.js`) is loose at night; food makes him a friend till morning. *Known limit:* a broken car that isn't mended yet is lost when the server restarts, because only running cars are saved.
    - **Also done on 31 December 2026:** point at your money to see what came in and went out (`src/game/ledger.js`), and E talks to every special character in the new talk box (`src/characters.js`, `src/game/talk.js`).
    - **Agreed for 15 to 17 (31 December 2026).** Build menu: a bar of same-size tiles above the hotbar, with tabs (machines, belts, storage, illegal), drawn symbols only; a machine, pallet or container opens its own small popup when clicked. Car builder (5 by 3): Lada, UAZ, Mercedes or KAMAZ, different materials for each, 1 minute for a Lada up to 4 for a KAMAZ; the finished car stands on it, is saved in your garage, and the dealer buys it. Scrapper: a 5 by 3 machine for your warehouse and a public crusher at the junkyard for a small fee; your own and abandoned cars give scrap, glass and a few normal parts, stolen ones more parts but contraband. Junkyard: an owner to talk to who trades scrap, parts and old cars; broken cars to buy cheap and fix with materials; a guard dog at night.
    - **Selling cars (owner, 31 December 2026):** the dealer only buys cars you bought or built; offering him a stolen one or one from the roadside fails and he calls the Militsiya. **Numbers I proposed (the owner didn't object):** materials (steel, parts, glass, plastic): Lada 8, 5, 4, 4; UAZ 14, 8, 4, 5; Mercedes 14, 16, 8, 12; KAMAZ 30, 22, 6, 12 (about two thirds of the dealer's price); the dealer pays about 80% of his price; scrapping always gives less than building costs; builder 12,000, scrapper 4,000; the free "Strip the car" button goes, and shacks may have a scrapper; one junkyard in a town; broken cars about 30% of the price; the dog can be fed to calm it.
19. **Done: the car scrapper moves** (asked for on 31 December 2026): the car is dragged down between the rollers, here and in the junkyard's crusher, and whoever stands on it while it runs is ground up (`World.#grind`). What they had comes out beside it. Nobody is blamed for it.
18. **Done on 31 December 2026:**
    - **The trunk** is a row of smaller slots right of the hotbar, there whenever you drive; click or drag to move things either way. Q no longer opens anything in a car. On a phone its button opens it.
    - **Unloader** (120 ₽, under Belts): a straight belt against a pallet, container or machine that pulls out only the good you pick. From a machine it takes finished goods, from any side.
    - **Dragging belts:** hold the click and drag; the turns come by themselves, the price shows, and letting go puts them down (`planRun` in `src/game/warehouse.js`, mirrored by `planBeltRun` in `public/index.html`). Right click calls it off.
    - **Scrolling** turns the belt, machine or furniture you're about to put down; otherwise it still changes hotbar slot.
    - **E uses what you're facing** (`unfaced` in `src/utils/math.js` and `public/index.html`): a door, car, person or counter within about 45° of where you look comes before anything closer; facing none, the closest as before.
    - **A second health bar** for the car you're in, under yours. (Yours no longer stands still while you're in a car.)
    - **The money** no longer flashes when it changes, and the season timer on the Map page keeps to its own row.

## What was checked

- **Tests:** 459 in all. They pass on the server and on the PC; see Part 2, step 1 for the few that still fail now and then.
- **In Chrome, with one or two players:** diving, all four worlds, spray paint, posters, radio songs, voice (with a fake microphone), the shops, the minigames, talking, every casino game (memory, both kinds of roulette and poker between friends too), and a phone-sized screen.
- **Load:** 40 bots in town used the same processor time and memory as the live version's code. With 20 players in one world, a step takes under 1 ms on average, of the 33 ms there is.

**Not checked:** a real microphone or a real phone, how voices sound between two homes, other browsers, how hard the new worlds are, and whether the prices are right. These need people.

# Part 2: Cleanup (on hold)

Tidy the code and docs **without changing how the game plays**. If a cleanup would alter behaviour, leave it out and add it to "Found along the way". Don't touch the database layout, saved formats or message formats. If in doubt, leave it alone.

## 1. Make the tests reliable (test files only)

On the original code, about half of all full runs had one or two failures. The causes were random maps, and creatures killing the test's player.

- [x] Fixed: the flood, the homeless, the governor, his guards, the overseer's key, the mine, and Katya's cell.
- [ ] Left: "town planning" fails in 2–4% of runs, on the original code too, because some random towns have too few businesses with parking. "Stolen car out of petrol" was failing about 1 in 10 full runs and hasn't been looked into.

A failure in any other test is a real warning.

**Done when:** ten full runs in a row pass.

## 2. Correct the docs

- [ ] Rewrite `README.md`. It still describes the original eat-and-grow game.
- [ ] In `.env.example`, remove `ADMIN_PASSWORD` (unused) and add `ADMIN_EMAILS` and `IDLE_SHUTDOWN_SEC`.
- [ ] In `package.json`, set the Node version to `>=22.13`. It says `>=21.7`, which can't run the game.
- [ ] Fix the comment in `src/dialogue.js` that mentions an admin password. Admins sign in with Google now.
- [ ] Say in the README that the on-demand start and stop in `scripts/systemd/` is optional. The live server doesn't use it and stays running.

**Done when:** someone new can set the game up from the README alone.

## 3. Tidy the server code

One at a time, running the tests after each:

- [ ] `src/index.js`: `readRaw` and `readBody` are the same apart from the last step. Make one use the other.
- [ ] `src/game/Room.js`, in `#step`: about ten near-identical loops pass events to players. Move the identical ones into one helper, in the same order. Leave the special cases alone.
- [ ] `src/game/Room.js`: move the stray "Cash and hotbar onto the account" comment from above `#saveHomes` to `#saveCarried`.
- [ ] Look for functions, imports and settings nothing uses. Check the client too, and list them here before removing any.

**Done when:** the tests pass and so does the playing checklist.

## 4. Guard the duplicated movement code (tests only)

The browser has its own copies of the server's walking, car, collision and water code. They work, so they stay.

- [ ] Add tests that run both copies on the same inputs and compare the results, covering walking, sprinting, swimming, ice, driving, drifting and boost.

**Done when:** changing only one copy makes a test fail.

## Before anything goes live

- [ ] The owner has said to restart.
- [ ] The tests and the playing checklist pass on the test copy.
- [ ] `data/` has been backed up that day. `scripts/backup.sh` also covers players' songs, and unchanged songs take no extra room.
- [ ] The owner has decided about the town. The live server has no `data/map.json`, so **every restart builds a new random town**. Accounts, homes, factories and cars are saved separately. `GET /map` on the live site returns the current map; saving it as `data/map.json` keeps the town.

## Playing checklist

- [ ] Join, walk, sprint, open doors, and go in and out of buildings
- [ ] Drive, drift and crash; get in and out; use the trunk
- [ ] Buy and eat food, use an ATM, sell something at a market
- [ ] Take a job and deliver it
- [ ] Shoot, get wanted, get arrested, go to prison
- [ ] Go underground and come back up
- [ ] Place furniture at home, and run a machine in a warehouse
- [ ] Have two players see each other, chat and team up
- [ ] The new things: throw a grenade, set a tripwire, spray, hang a poster, play your own song, talk to someone, pick a lock, play each casino game, and go down to every world
- [ ] Restart the test copy: the bank, hotbar, home, factory and cars are all still there

## Left alone on purpose

Each of these risks breaking something that works. Only do one if it becomes a real problem.

- Splitting up `public/index.html`. Its parts share a lot of state, and the page has no automated tests.
- Merging the duplicated movement code into one shared copy.
- Changing how snapshots are sent to save bandwidth.

## Found along the way

Bugs and oddities to decide on separately:

- **A random map can have no governor.** 6 of 356 generated maps had no governor's residence. Whenever there was one, killing him was credited correctly (350 of 350).

Fixed while building:

- **Roads across a frozen lake were slippery,** as if you were on the ice. Not any more.
- Homeless people underground could get stuck wading in the sewers.
- The underground trader could hand over a bat as cargo instead of a weapon.
- The "Follow" button in Achievements ran off the edge of its panel.
- Two paths in `src/moderation.js` didn't work on Windows. Nothing changes on the server.
