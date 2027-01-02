# Match Engine

One physical engine for every situation: single-player exercises, small-sided duels, set pieces and the full 11v11 use the same Rapier world, the same movement, the same actions and the same 60 Hz tick.

**Status:** experimental and DEV-only. It is not connected to official fixtures, D1 or production pages yet. Design decisions and progress are tracked in [issue #452](https://github.com/FraGioco9/football-conductor/issues/452).

## Run locally (Node 22)

```bash
npm --prefix backend ci
npm --prefix match-engine ci
node tools/dev.mjs
```

Sign in as an Administrator and open <http://app.localhost:2000/dev/match-engine> (or the same path on the LAN address when `tools/dev.mjs --lan` is on). On Cloudflare DEV Preview (`https://app.preview.footballconductor.com/dev/match-engine`), the page is available only to authenticated Administrators and returns `404` for everyone else; it remains disabled on public hosts and in Production.

## Test

```bash
npm --prefix match-engine test
node --test match-engine/tests/action-labs-browser.test.mjs match-engine/tests/lab-viewport-browser.test.mjs
npm --prefix match-engine run bench -- 6000
```

## Where things are

| Area | File |
|------|------|
| Scenario catalog and launch | `src/canonical-scenario.mjs` |
| Runtime and shared tick | `src/canonical-runtime.mjs`, `src/canonical-tick.mjs` |
| Physical world and ball | `src/core.mjs` |
| Shoe-to-ball contact | `src/rapier-foot-contact-bridge.mjs` |
| Player and team movement | `src/player-movement.mjs` |
| Player objectives in the 1v1s, 2v2 and 3v3 | `src/player-objectives.mjs`, exercise end in `src/lab-exercise-policy.mjs` |
| Passes, shots, control, duels | `src/private-physical-action-executor.mjs` |
| Exercises and 11v11 sessions | `src/action-labs.mjs`, `src/full-field-session.mjs`, `src/movement-labs.mjs` |
| LAB page | `lab/index.html`, `lab/lab.css`, `src/lab.mjs` |

## Rules

- Never fabricate a contact, a possession, a score or a result: every event comes from the physical world.
- In the two 1v1 exercises the defender's objective is to clear the ball at the first touch, and the attacker's is to dribble past the defender and shoot. That clearance is struck high and as far as possible, into touch if needed; every other clearance is unchanged. The exercise ends with a goal, when the clearance lands or leaves the pitch, or 1.25 seconds after the goalkeeper's first touch on a shot. In the 2v2 exercise the defenders have the same objective, and the attackers shoot when they have room, pass when the teammate is better placed (first time if the ball is arriving), and otherwise take the opponent on; the one without the ball runs beyond it. It ends like the 1v1s. The 3v3 has the same objectives and end: the passer may choose either teammate, one attacker without the ball stays near and the other goes wide or deep, and each defender away from the ball marks one attacker. Objectives guide choices only; real contacts decide the outcome. The 11v11 and every other exercise have no objectives.
- In the 11v11, teammates who bump into each other slide past with real steps, so nobody blocks the player going to the ball. Opponents still stop each other.
- In the 11v11, a player shut in between two bodies steps back and goes round them, and a player standing over a resting ball steps off it before playing it. A runner may put his body just over a line to reach or play a ball resting on it, in a corner too, never through a goalpost. With no ground behind the ball for a run-up, he plays it from where he stands.
- A full match (`matchHalfTicks` on `full-field-native`; without it the LAB keeps its staged situation) follows `src/match-clock-policy.mjs`. A repeatable 50/50 draw picks the team that kicks off; the other one starts the second half after the change of ends. The clock never stops: waits beyond the normal time of each restart are added on, rounded to the nearest minute. When time is up, only a dangerous attack already under way (ball in the last 30 m) may finish, for 20 seconds at most.
- A restart taker who does not reach the ball walks back and tries again; a restart nobody takes within two minutes stops the match with an error.
- Restarts follow the Laws of the Game (`src/restart-positions.mjs`): both teams in their own half and opponents 9.15 m away at a kick-off, opponents outside the penalty area at a goal kick, 9.15 m away at a corner and 2 m away at a throw-in. The goalkeeper takes goal kicks. The taker aims at a real team-mate, short or long, and then leaves the ball until somebody else has touched it. A thrower who shuts an opponent in beside the ball steps aside, so that every throw-in can be taken.
- When several players are on the ball together, the referee names the last touching team only when the contacts prove it: all of them are teammates, only one team began a new contact, or only one team was still on the ball after the others had left it. If it is still undecided, the ball goes to the team defending that part of the pitch: the match never stops because of it.
- In the modern 11v11, `src/rules-of-play.mjs` adds the offences that need no foul: a taker who plays the ball twice before anybody else touches it, a goalkeeper who handles a deliberate kicked back-pass, and a goalkeeper who puts the ball down and takes it in his hands again before anybody else touches it, give an indirect free kick to the other team. A throw-in or an indirect free kick cannot score directly (goal kick), and no restart scores directly in the taker's own goal (corner).
- Offside (`src/offside.mjs`) applies to the modern 11v11 only. Positions are judged at every touch by a team-mate: beyond the halfway line, the ball and the second-last opponent. The whistle comes when a player judged offside touches the ball, and gives an indirect free kick; standing in an opponent's way is not judged yet. Goal kicks, throw-ins and corners are exempt. Passers do not aim at a team-mate beyond the line, players looking for space stay half a metre behind it, and a player judged offside leaves the ball and comes back.
- In the modern 11v11 every team keeps a shape (`src/team-shape.mjs`). A formation is only a list of ten places; the DEV engine has three test ones, 4-3-3, 4-4-2 and 3-5-2, picked per team with `formations` (4-3-3 when omitted). The rules never name a formation, a line or a shirt number: the block moves with the ball, is wide with the ball and narrower and in line without it. With the ball two team-mates come to receive and one runs forward; without it one presses, one covers and the others guard their own area. LABs have no formation.
- In the modern 11v11 a pass on the ground is weighted for the real grass: the ball skids first, then rolls, and arrives at a pace the receiver can control. He moves on to the line of the ball, chasers run to where it will be, and a player with room cushions a loose ball. Before kicking, a player checks that the ball gets past his own feet and the bodies right in front, and otherwise looks for another option. A long ball is chosen only by a player with room, for a team-mate with room; otherwise the pass on the ground comes first. The bounded LABs keep their approved passes.
- In the modern 11v11 players follow a basic logic. Whoever wins the ball controls it, turns and plays, without running at his own goal. With the ball he looks, in order, for a shot, a pass or a cross to a free team-mate and space to carry the ball, and hurries after a few seconds. He clears only when defending and under pressure. When the ball is wide near the goal, two forwards go to the near and the far post. The goalkeeper carries the ball away from his line and from opponents, then plays to a free team-mate or kicks long. The bounded LABs keep their approved behaviour.
- Unknown options are rejected, so a removed experiment cannot be switched on by mistake.
- Without a canonical profile the engine reproduces the certified reference used by the comparison tests. No page uses that mode.

Two notes are still in use: the [data access request](research/data-access-request.md) and the [trajectory hold-out protocol](research/trajectory-holdout-protocol.md). Design decisions and progress are in [#452](https://github.com/FraGioco9/football-conductor/issues/452). Logs of finished experiments are only in the Git history.
