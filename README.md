# velvet-albatross-47

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Cervus121212/velvet-albatross-47/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Cervus121212/velvet-albatross-47/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**EMBERLINE — Dawn Patrol over Caldera Coast.** One cream-and-ember bush
plane, one volcanic island at first light, three contracts. Chase, cockpit
and wing cameras; a lit four-gauge instrument panel; altitude, airspeed,
heading and vertical speed always on the HUD.

## The three contracts

1. **Ring Run — Caldera Slalom** (key `1`): twelve gold gates from the
   harbour, past the lighthouse and the turbine ridge, around the crater
   rim. Centred passes pay more; the clock pays a bonus at the end.
2. **Cliff Landing — Runway 09** (key `2`): a crosswind final to the 460 m
   cliff strip with approach lights, PAPI-style green zone and a live
   touchdown score — zone, centreline, sink rate and speed all counted.
3. **Harbour Cargo — Medicine Drop** (key `3`): release the crate with `X`
   and watch the parachute drift honestly with the wind onto the harbour
   target rings. Bullseye pays 1,200.

## Flying the Ember-9

- **W/S** throttle · **arrow keys / A,D** stick · **drag the mouse** for a
  virtual stick · **Q/E** rudder.
- **G** landing gear · **F** flaps (up / take-off / land) · **B/Space**
  wheel brakes on the ground.
- **C** chase → cockpit → wing camera · **P** pause · **R** restart ·
  **M** mute · **Esc** menu.
- Real consequences: stall break with warning, flap and gear drag, fuel
  burn, hull damage from hard arrivals, gusts off the crater, and a
  windsock that tells the truth.

## The island

Everything is generated in code — no images, no fonts, no network: a
vertex-coloured heightfield island with a smoking caldera and lava lake,
harbour town with lit windows, cranes and bobbing boats, a striped
lighthouse with a rotating beam, seven ridge turbines, 620 pines, dawn
clouds, and a sun-glitter ocean. Sound is synthesized WebAudio: engine,
ring chimes, touchdown thud, fanfare. Three.js r184 is vendored under
`game/vendor/` as minified builds.

Screenshot staging: `?shot=cover|cockpit|landing|cargo` builds a rich state
through the real engine for the four shots in `screenshots/`.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
node main.ts         # hand the game in: copies game/ + screenshots/ to /output
                     # (MAKEFUN_OUTPUT_DIR stands in for /output locally)
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
