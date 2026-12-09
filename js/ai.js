import { PITCH, MATCH, clamp, rand } from './config.js?v=43';

// ---------------------------------------------------------------------------
// Team AI: shape, pressing, passing, shooting, keeper.
// The user's active player is always skipped.
// ---------------------------------------------------------------------------

function dist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function nearestOpponent(p, opp) {
  let best = null;
  let bd = Infinity;
  for (const o of opp.players) {
    if (o.isGK) continue;
    const d = dist(p.pos.x, p.pos.z, o.pos.x, o.pos.z);
    if (d < bd) { bd = d; best = o; }
  }
  return { player: best, dist: bd };
}

function pointLine(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz || 1;
  const t = clamp((wx * vx + wz * vz) / len2, 0, 1);
  const cx = ax + vx * t, cz = az + vz * t;
  return { d: Math.hypot(px - cx, pz - cz), t };
}

export class AI {
  constructor(diff) {
    this.diff = diff;
  }

  setDifficulty(diff) {
    this.diff = diff;
  }

  update(dt, ctx) {
    const { ball, teams, active } = ctx;
    const owner = ball.owner;

    for (const team of teams) {
      const opp = teams[1 - team.index];
      const hasBall = owner && owner.teamIndex === team.index;
      const oppHasBall = owner && owner.teamIndex !== team.index;

      if (ctx.attack && team.index === 1) {
        // ATTACK mode: the opposition is spread over the whole pitch in its
        // formation — not parked in a block in front of its goal. It keeps
        // that spread shape and only the nearest player steps to the ball,
        // so passes have to be threaded through the whole team.
        this.updateAttackOpponent(team, dt, ctx);
        const gk = team.players[0];
        if (gk && gk !== active) this.updateGK(gk, team, opp, dt, ctx);
        continue;
      }

      // The whole team is shaped as a unit. Doing this per player (each
      // one independently chasing the ball) is what made three players
      // collapse onto the ball at once.
      if (hasBall) {
        if (owner && owner !== active && !owner.isGK) {
          this.updateCarrier(owner, team, opp, dt, ctx);
        }
        this.updateAttackingTeam(team, opp, ctx);
      } else if (oppHasBall) {
        this.updateDefendingTeam(team, opp, ctx);
      } else {
        this.updateLooseTeam(team, ctx);
      }

      const gk = team.players[0];
      if (gk && gk !== active) this.updateGK(gk, team, opp, dt, ctx);
    }

    this.updateTackles(dt, ctx);
  }

  // ATTACK mode opposition: hold a spread formation, with at most one
  // player stepping out to the ball.
  updateAttackOpponent(team, dt, ctx) {
    const ball = ctx.ball;
    const owner = ball.owner;
    const outfield = team.players.filter((p) => !p.isGK && p !== ctx.active);
    if (!outfield.length) return;

    const sorted = outfield.slice().sort((a, b) =>
      dist(a.pos.x, a.pos.z, ball.pos.x, ball.pos.z) -
      dist(b.pos.x, b.pos.z, ball.pos.x, ball.pos.z));
    const presser = (owner && owner.teamIndex === 0 && sorted[0] &&
      dist(sorted[0].pos.x, sorted[0].pos.z, ball.pos.x, ball.pos.z) < 9)
      ? sorted[0] : null;

    const shiftX = clamp(ball.pos.x * 0.16, -10, 10);
    const shiftZ = clamp(ball.pos.z * 0.13, -6, 6);
    const list = [];
    for (const p of outfield) {
      if (p === presser) {
        const ox = owner ? owner.pos.x : ball.pos.x;
        const oz = owner ? owner.pos.z : ball.pos.z;
        const dx = ox - p.pos.x;
        const dz = oz - p.pos.z;
        const len = Math.hypot(dx, dz) || 1;
        p.setTarget(ox - (dx / len) * 0.9, oz - (dz / len) * 0.9);
      } else {
        list.push({
          p,
          x: clamp(p.baseX + shiftX, -PITCH.HL + 2, PITCH.HL - 2),
          z: clamp(p.baseZ + shiftZ, -PITCH.HW + 3, PITCH.HW - 3),
        });
      }
    }
    this.applySpacing(list, 7.5);
  }

  // Push targets apart so teammates keep a real distance from each other.
  applySpacing(list, minDist, iterations = 3) {
    if (!list || !list.length) return;
    for (let k = 0; k < iterations; k++) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          let dx = b.x - a.x;
          let dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          if (d < 0.001) {
            dx = Math.random() - 0.5;
            dz = Math.random() - 0.5;
            d = Math.hypot(dx, dz) || 1;
          }
          if (d < minDist) {
            const push = (minDist - d) * 0.5;
            const nx = dx / d;
            const nz = dz / d;
            a.x -= nx * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.z += nz * push;
          }
        }
      }
    }
    for (const it of list) {
      it.p.setTarget(
        clamp(it.x, -PITCH.HL + 2, PITCH.HL - 2),
        clamp(it.z, -PITCH.HW + 2, PITCH.HW - 2)
      );
    }
  }

  // -------------------------------------------------------------------------
  formationTarget(p, team, ctx, forward = 0, back = 0) {
    const ball = ctx.ball;
    const shift = clamp(ball.pos.x * 0.18, -9, 9);
    let tx = p.baseX + shift + team.attackDir * forward - team.attackDir * back;
    let tz = p.baseZ + clamp(ball.pos.z * 0.14, -4.5, 4.5);
    return {
      x: clamp(tx, -PITCH.HL + 2, PITCH.HL - 2),
      z: clamp(tz, -PITCH.HW + 2, PITCH.HW - 2),
    };
  }

  updateCarrier(p, team, opp, dt, ctx) {
    const ball = ctx.ball;
    const goalX = team.goalX;
    const pressure = nearestOpponent(p, opp);
    const dGoal = dist(p.pos.x, p.pos.z, goalX, 0);

    if (p.kickCd <= 0) {
      // Shoot when the angle is good.
      const angleOk = Math.abs(p.pos.z) < 18 && dGoal < 27;
      if (angleOk && (pressure.dist > 1.7 || dGoal < 15)) {
        const aimZ = rand(-PITCH.goalW * 0.34, PITCH.goalW * 0.34);
        this.shoot(p, team, aimZ, ctx);
        return;
      }
      // Pass under pressure or probe forward occasionally.
      if (pressure.dist < 3.6 || Math.random() < dt * 0.8) {
        const best = this.bestPass(p, team, opp, ctx);
        if (best && (pressure.dist < 3.6 || best.score > 7)) {
          this.pass(p, best.player, team, ctx);
          return;
        }
      }
    }

    // Dribble toward goal, curving away from the nearest defender.
    let tx = goalX - team.attackDir * 3;
    let tz = clamp(p.pos.z * 0.5, -17, 17);
    if (pressure.dist < 5.2 && pressure.player) {
      const away = p.pos.z - pressure.player.pos.z;
      tz += Math.sign(away || (Math.random() - 0.5)) * 7;
    }
    p.setTarget(tx, tz);
  }

  updateAttackingTeam(team, opp, ctx) {
    const ball = ctx.ball;
    const owner = ball.owner;
    const carrier = owner && owner.teamIndex === team.index && !owner.isGK ? owner : null;
    const anchorX = carrier ? carrier.pos.x : ball.pos.x;
    const anchorZ = carrier ? carrier.pos.z : ball.pos.z;

    // Commit more players as the ball advances into the attacking half.
    const progress = clamp((anchorX * team.attackDir + PITCH.HL) / PITCH.L, 0, 1);
    const commit = clamp((progress - 0.32) / 0.55, 0, 1);

    const outfield = team.players.filter((p) => !p.isGK && p !== ctx.active && p !== carrier);
    if (!outfield.length) return;

    // Everyone keeps his formation lane and makes a role-based forward run.
    // The old version dragged the two or three nearest players onto fixed
    // slots around the carrier, which is what made them crowd the ball.
    const list = outfield.map((p) => {
      const t = this.attackTarget(p, team, anchorX, anchorZ, commit, ctx);
      return { p, x: t.x, z: t.z };
    });

    // Nobody except the carrier should sit on top of the ball: keep every
    // supporting player at a genuine passing distance.
    const minBall = 8;
    for (const it of list) {
      const dx = it.x - anchorX;
      const dz = it.z - anchorZ;
      const d = Math.hypot(dx, dz);
      if (d < minBall) {
        if (d > 0.01) {
          it.x = anchorX + (dx / d) * minBall;
          it.z = anchorZ + (dz / d) * minBall;
        } else {
          it.x = anchorX + team.attackDir * minBall;
        }
      }
    }

    // A real team spread: wide players stay wide, midfielders stay in their
    // lanes, and no two players stand within 9 m of each other.
    this.applySpacing(list, 9);
  }

  attackTarget(p, team, anchorX, anchorZ, commit, ctx) {
    const base = this.formationTarget(p, team, ctx, 0, 0);
    let push = 0;
    if (p.group === 'ATT') {
      push = 7 + 11 * commit;
    } else if (p.group === 'MID') {
      const holding = p.role === 'DM' || p.role === 'DH';
      push = (holding ? 1 : 3) + (holding ? 4 : 13) * commit;
    } else {
      const wide = p.role === 'RB' || p.role === 'LB' || p.role === 'WB';
      push = wide ? -2 + 32 * commit : -3 + 6 * commit;
    }

    let tx = base.x + team.attackDir * push;
    let tz = base.z;

    if (['RB', 'LB', 'WB', 'RW', 'LW'].includes(p.role)) {
      tz += Math.sign(tz || 1) * 4 * commit;
    }
    if (p.group === 'ATT') {
      tx += team.attackDir * 4 * commit;
      tz += Math.sin(ctx.time * 1.1 + p.index * 1.7) * 3.5 * commit;
    } else if (p.group === 'MID') {
      tz += Math.sin(ctx.time * 0.9 + p.index) * 2.2 * commit;
    }

    if (dist(tx, tz, anchorX, anchorZ) < 9) {
      tz += Math.sign(tz - anchorZ || 1) * 9;
    }

    return {
      x: clamp(tx, -PITCH.HL + 2, PITCH.HL - 2),
      z: clamp(tz, -PITCH.HW + 2, PITCH.HW - 2),
    };
  }

  // Defending as a unit: one presser, one cover defender, everyone else
  // holds a spread formation. Nobody doubles up on the ball unless the user
  // is nowhere near it.
  updateDefendingTeam(team, opp, ctx) {
    const ball = ctx.ball;
    const active = ctx.active;
    const outfield = team.players.filter((p) => !p.isGK && p !== active);
    if (!outfield.length) return;

    const ox = ball.owner ? ball.owner.pos.x : ball.pos.x;
    const oz = ball.owner ? ball.owner.pos.z : ball.pos.z;

    const sorted = outfield.slice().sort((a, b) =>
      dist(a.pos.x, a.pos.z, ox, oz) - dist(b.pos.x, b.pos.z, ox, oz));

    // If the user's active player is already the closest defender, the AI
    // stays in shape and backs him up instead of sending a second player
    // into the same challenge.
    const activeD = active && !active.isGK
      ? dist(active.pos.x, active.pos.z, ox, oz) : Infinity;
    const nearestD = dist(sorted[0].pos.x, sorted[0].pos.z, ox, oz);
    const aiPresses = activeD > nearestD + 0.75 || activeD > 9;

    const gx = team.ownGoalX;
    const dx = gx - ox;
    const dz = 0 - oz;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;

    let index = 0;
    if (aiPresses) {
      const presser = sorted[index++];
      // Get onto the goal-side shoulder so the challenge actually lands
      // (tackles trigger inside 1.25 m).
      presser.setTarget(ox + nx * 0.85, oz + nz * 0.85);
    }

    if (sorted[index]) {
      const cover = sorted[index++];
      // Cover the space behind the presser, offset into his own lane.
      const side = Math.sign(cover.baseZ - oz) || 1;
      cover.setTarget(
        clamp(ox + nx * 10 - nz * side * 5, -PITCH.HL + 2, PITCH.HL - 2),
        clamp(oz + nz * 10 + nx * side * 5, -PITCH.HW + 2, PITCH.HW - 2)
      );
    }

    const list = sorted.slice(index).map((p) => {
      const back = p.group === 'DEF' ? 5 : p.group === 'MID' ? 3 : 1;
      const t = this.formationTarget(p, team, ctx, 0, back);
      return { p, x: t.x, z: t.z };
    });
    this.applySpacing(list, 8.5);
  }

  // Loose ball: the user chases with the active player by default. Only one
  // AI teammate joins in, and only when he is genuinely the closest to the
  // ball. The rest keep their lanes and spacing.
  updateLooseTeam(team, ctx) {
    const ball = ctx.ball;
    const active = ctx.active;
    const outfield = team.players.filter((p) => !p.isGK && p !== active);
    if (!outfield.length) return;

    const sorted = outfield.slice().sort((a, b) =>
      dist(a.pos.x, a.pos.z, ball.pos.x, ball.pos.z) -
      dist(b.pos.x, b.pos.z, ball.pos.x, ball.pos.z));

    const activeD = active && !active.isGK
      ? dist(active.pos.x, active.pos.z, ball.pos.x, ball.pos.z) : Infinity;
    const chaserD = dist(sorted[0].pos.x, sorted[0].pos.z, ball.pos.x, ball.pos.z);
    const chases = activeD > chaserD + 0.75 || activeD > 9;

    if (chases) {
      const c = sorted[0];
      const sx = ball.pos.x - c.pos.x;
      const sz = ball.pos.z - c.pos.z;
      const sl = Math.hypot(sx, sz) || 1;
      // Approach from the side rather than charging straight through the
      // ball so the first touch stays clean.
      c.setTarget(ball.pos.x + (sx / sl) * 0.4, ball.pos.z + (sz / sl) * 0.4);
    }

    const rest = chases ? sorted.slice(1) : sorted;
    const list = rest.map((p) => {
      const base = this.formationTarget(p, team, ctx, p.group === 'ATT' ? 2 : 0, 0);
      return { p, x: base.x, z: base.z };
    });

    // Keep shape players off the ball as well.
    for (const it of list) {
      const dx = it.x - ball.pos.x;
      const dz = it.z - ball.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 5.5) {
        if (d > 0.01) {
          it.x = ball.pos.x + (dx / d) * 5.5;
          it.z = ball.pos.z + (dz / d) * 5.5;
        } else {
          it.x = ball.pos.x + (team.attackDir > 0 ? -5.5 : 5.5);
        }
      }
    }
    this.applySpacing(list, 8.5);
  }

  updateGK(p, team, opp, dt, ctx) {
    const ball = ctx.ball;
    const gx = team.ownGoalX;
    const dirToField = team.attackDir;
    const ballDist = Math.hypot(ball.pos.x - gx, ball.pos.z);

    if (ball.owner === p) {
      if (p.kickCd <= 0) {
        if (ctx.attack && team.index === 0) {
          const outlet = this.attackOutlet(p, team, opp, ctx);
          if (outlet) { this.attackPass(p, outlet, team, ctx); return; }
        }
        const best = this.bestPass(p, team, opp, ctx);
        if (best) this.pass(p, best.player, team, ctx);
        else {
          const kickZ = rand(-0.25, 0.25);
          p.faceKick(team.attackDir, kickZ);
          ball.kick(team.attackDir, kickZ, 24, 6.0, 0, p);
          p.kick(0.8);
          p.kickCd = 1.2;
          ctx.cb.onPass && ctx.cb.onPass(p, null);
        }
      }
      p.setTarget(gx + dirToField * 1.4, 0);
      p.targetFacing = dirToField > 0 ? 0 : Math.PI;
      return;
    }

    let tx = gx + dirToField * 1.7;
    let tz = clamp(ball.pos.z * 0.62, -3.3, 3.3);

    // Rush out for a loose ball or a carrier inside the box.
    if (!ball.owner && ballDist < 11) {
      tx = gx + dirToField * 3.6;
    } else if (ball.owner && ball.owner.teamIndex !== team.index && ballDist < 19) {
      tx = gx + dirToField * clamp(17 - ballDist, 2, 9);
    }

    // Shot prediction -> dive.
    if (!ball.owner && ball.vel.x * dirToField < -4) {
      const t = (gx - ball.pos.x) / ball.vel.x;
      if (t > 0 && t < 1.35) {
        const zPred = ball.pos.z + ball.vel.z * t;
        if (Math.abs(zPred) < PITCH.goalW / 2 + 1.3) {
          tz = clamp(zPred, -4.2, 4.2);
          if (p.diveT <= 0 && Math.abs(zPred - p.pos.z) > 0.85) {
            p.dive(Math.sign(zPred - p.pos.z) || 1);
          }
        }
      }
    }

    p.setTarget(tx, tz);
    p.targetFacing = dirToField > 0 ? 0 : Math.PI;
  }

  // ATTACK mode: choose a safe outlet ahead of the keeper (midfield).
  attackOutlet(p, team, opp, ctx) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of team.players) {
      if (mate === p || mate.isGK) continue;
      const dx = mate.pos.x - p.pos.x;
      const dz = mate.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (dx * team.attackDir < 10 || d < 10 || d > 38) continue;
      let laneClear = true;
      for (const o of opp.players) {
        if (o.isGK) continue;
        const r = pointLine(o.pos.x, o.pos.z, p.pos.x, p.pos.z, mate.pos.x, mate.pos.z);
        if (r.d < 1.5 && r.t > 0.1 && r.t < 0.95) { laneClear = false; break; }
      }
      if (!laneClear) continue;
      let nearest = Infinity;
      for (const o of opp.players) {
        if (o.isGK) continue;
        nearest = Math.min(nearest, dist(o.pos.x, o.pos.z, mate.pos.x, mate.pos.z));
      }
      const score = -Math.abs(d - 27) * 0.25 + nearest * 0.9;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    return best;
  }

  // ATTACK mode: a slow, easy-to-receive pass that keeps the move flowing.
  attackPass(p, target, team, ctx) {
    const ball = ctx.ball;
    const lead = 0.4;
    const tx = target.pos.x + target.vel.x * lead;
    const tz = target.pos.z + target.vel.z * lead;
    const dx = tx - p.pos.x;
    const dz = tz - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 2) return;
    const speed = clamp(d / 0.8, 10, 19);
    const time = d / speed;
    let loft = (0.4 - ball.pos.y + 0.5 * MATCH.gravity * time * time) / time;
    loft = clamp(loft, 0.15, 2.4);
    p.faceKick(dx, dz);
    ball.kick(dx, dz, speed, loft, 0, p);
    ball.passTarget = target;
    target.setTarget(tx, tz);
    p.kick(0.6);
    p.kickCd = 0.9;
    ctx.cb.onPass && ctx.cb.onPass(p, target);
  }

  bestPass(p, team, opp, ctx) {
    const ball = ctx.ball;
    let best = null;
    for (const mate of team.players) {
      if (mate === p || mate.isGK) continue;
      const dx = mate.pos.x - p.pos.x;
      const dz = mate.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 4 || d > 45) continue;

      let nearest = Infinity;
      for (const o of opp.players) {
        if (o.isGK) continue;
        const od = dist(o.pos.x, o.pos.z, mate.pos.x, mate.pos.z);
        if (od < nearest) nearest = od;
      }
      if (nearest < 2.3) continue;

      let laneClear = true;
      for (const o of opp.players) {
        if (o.isGK) continue;
        const r = pointLine(o.pos.x, o.pos.z, p.pos.x, p.pos.z, mate.pos.x, mate.pos.z);
        if (r.d < 1.7 && r.t > 0.12 && r.t < 0.9) { laneClear = false; break; }
      }
      if (!laneClear) continue;

      const progress = (mate.pos.x - p.pos.x) * team.attackDir;
      let score = progress * 0.22 + nearest * 1.15 - d * 0.07;
      if (mate.group === 'ATT') score += 2.4;
      if (mate.group === 'MID') score += 0.8;
      if (mate.pos.x * team.attackDir > PITCH.HL - 24) score += 2.6;

      if (!best || score > best.score) best = { player: mate, score };
    }
    return best;
  }

  pass(p, target, team, ctx) {
    const ball = ctx.ball;
    if (!target) return;
    const lead = 0.26;
    const tx = target.pos.x + target.vel.x * lead;
    const tz = target.pos.z + target.vel.z * lead;
    const dx = tx - p.pos.x;
    const dz = tz - p.pos.z;
    const d = Math.hypot(dx, dz);
    const err = (1 - this.diff.pass) * 0.42;
    const ang = Math.atan2(dz, dx) + (Math.random() - 0.5) * err;
    const power = clamp(d * 1.25, 10, 25);
    const loft = d > 24 ? 1.8 : 0.12;
    p.faceKick(Math.cos(ang), Math.sin(ang));
    ball.kick(Math.cos(ang), Math.sin(ang), power, loft, (Math.random() - 0.5) * 0.25, p);
    ball.passTarget = target;
    target.setTarget(tx, tz);
    p.kick(0.55);
    p.kickCd = 0.6;
    ctx.cb.onPass && ctx.cb.onPass(p, target);
  }

  shoot(p, team, aimZ, ctx) {
    const ball = ctx.ball;
    const goalX = team.goalX;
    const dx = goalX - p.pos.x;
    const dz = aimZ - p.pos.z;
    const d = Math.hypot(dx, dz);
    const err = (Math.random() - 0.5) * (this.diff.error / 22);
    const ang = Math.atan2(dz, dx) + err;
    const power = clamp(21 + d * 0.26, 21, 30);
    const loft = 1.6 + Math.random() * 2.2;
    p.faceKick(Math.cos(ang), Math.sin(ang));
    ball.kick(Math.cos(ang), Math.sin(ang), power, loft, (Math.random() - 0.5) * 0.5, p);
    p.kick(1);
    p.kickCd = 1.15;
    ctx.cb.onShoot && ctx.cb.onShoot(p, team);
  }

  updateTackles(dt, ctx) {
    const ball = ctx.ball;
    const owner = ball.owner;
    if (!owner) return;
    // During the user's brief aim window the opponents still press and
    // block, but they do not steal the ball out from under the drag.
    if (ctx.aimLock && owner.teamIndex === 0) return;
    // The ATTACK restart gets a short grace period before challenges count.
    if (ctx.attackGrace > 0 && owner.teamIndex === 0) return;
    const opp = ctx.teams[1 - owner.teamIndex];
    // Your team is the one challenging when the opposition is carrying.
    const userChallenge = owner.teamIndex === 1;

    for (const p of opp.players) {
      if (p.isGK || p.tackleCd > 0 || p.slideT > 0) continue;
      const d = dist(p.pos.x, p.pos.z, owner.pos.x, owner.pos.z);
      if (d < 1.25) {
        let chance = this.diff.tackle * dt * 1.9;
        if (userChallenge) {
          // Your players win the ball back quickly at every difficulty.
          chance *= this.diff.userSteal ?? 1;
        } else {
          // Opposition challenges are dialled by difficulty. Attack mode
          // keeps them rare so the drill stays about building moves.
          chance *= this.diff.oppSteal ?? 1;
          if (ctx.attack) chance *= 0.25;
        }
        if (Math.random() < chance) {
          if (userChallenge || ctx.attack || Math.random() < (this.diff.oppKeep ?? 0)) {
            ball.attach(p);
          } else {
            // In a match a challenge knocks the ball loose instead of
            // gifting clean possession, so the 50/50 is decided by the
            // pickup bias (which favours your team). It squirts away
            // from the tackler, back toward your supporting players.
            const ang = Math.atan2(owner.pos.z - p.pos.z, owner.pos.x - p.pos.x)
              + (Math.random() - 0.5) * 0.9;
            const sp = rand(5, 8.5);
            ball.kick(Math.cos(ang), Math.sin(ang), sp, rand(0.1, 0.6), 0, p);
          }
          owner.stumble();
          p.tackleCd = 1.25;
          p.slide();
          ctx.cb.onTackle && ctx.cb.onTackle(p, owner);
          return;
        }
      }
    }
  }
}
