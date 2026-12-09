import { TEAMS, formatTime } from './config.js?v=43';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// DOM HUD, menus and result screens.
// ---------------------------------------------------------------------------
export class HUD {
  constructor(cb) {
    this.cb = cb;
    this.selected = TEAMS[0].id;
    this.diff = 'normal';
    this.condition = 'day';
    this.gameMode = 'attack';
    try {
      const saved = JSON.parse(localStorage.getItem('strikerArena') || '{}');
      if (TEAMS.some((t) => t.id === saved.team)) this.selected = saved.team;
      if (['easy', 'normal', 'hard'].includes(saved.diff)) this.diff = saved.diff;
      if (['day', 'night', 'rain'].includes(saved.condition)) this.condition = saved.condition;
      if (['attack', 'quick', 'penalty'].includes(saved.mode)) this.gameMode = saved.mode;
    } catch (e) { /* ignore */ }
    this.msgTimer = 0;
    this.countTimer = 0;

    this.el = {
      hud: $('hud'),
      menu: $('menu'),
      pause: $('pause'),
      result: $('result'),
      countdown: $('countdown'),
      countNum: $('countNum'),
      countSub: $('countSub'),
      homeName: $('homeName'),
      awayName: $('awayName'),
      homeBadge: $('homeBadge'),
      awayBadge: $('awayBadge'),
      homeScore: $('homeScore'),
      awayScore: $('awayScore'),
      timer: $('timer'),
      possHome: $('possHome'),
      possAway: $('possAway'),
      msgMain: $('msgMain'),
      msgSub: $('msgSub'),
      power: $('power'),
      powerFill: $('powerFill'),
      aimHint: $('aimHint'),
      teamGrid: $('teamGrid'),
      diffRow: $('diffRow'),
      condRow: $('condRow'),
      modeRow: $('modeRow'),
      penaltyBtns: $('penaltyBtns'),
      statLabelA: $('statLabelA'),
      statLabelB: $('statLabelB'),
      pauseLine: $('pauseLine'),
      resultTitle: $('resultTitle'),
      resHome: $('resHome'),
      resAway: $('resAway'),
      resHomeName: $('resHomeName'),
      resAwayName: $('resAwayName'),
      statPoss: $('statPoss'),
      statShots: $('statShots'),
      resultLine: $('resultLine'),
    };

    this.buildTeams();
    this.bind();
    this.syncDevice();
  }

  buildTeams() {
    this.el.teamGrid.innerHTML = '';
    TEAMS.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'team-card' + (t.id === this.selected ? ' on' : '');
      b.style.setProperty('--p', t.css);
      b.style.setProperty('--s', t.css2);
      b.dataset.id = t.id;
      b.innerHTML = `
        <div class="team-strip"><span class="team-num">${String(i + 1).padStart(2, '0')}</span></div>
        <div class="team-meta">
          <div class="team-name">${t.name}</div>
          <div class="team-city">${t.city}</div>
        </div>`;
      b.addEventListener('click', () => {
        this.selected = t.id;
        [...this.el.teamGrid.children].forEach((c) => c.classList.toggle('on', c.dataset.id === t.id));
        this.cb.onUi && this.cb.onUi();
      });
      this.el.teamGrid.appendChild(b);
    });
  }

  bind() {
    [...this.el.diffRow.children].forEach((b) => {
      b.classList.toggle('on', b.dataset.diff === this.diff);
      b.addEventListener('click', () => {
        this.diff = b.dataset.diff;
        [...this.el.diffRow.children].forEach((c) => c.classList.toggle('on', c === b));
        this.cb.onUi && this.cb.onUi();
      });
    });

    [...this.el.condRow.children].forEach((b) => {
      b.classList.toggle('on', b.dataset.cond === this.condition);
      b.addEventListener('click', () => {
        this.condition = b.dataset.cond;
        [...this.el.condRow.children].forEach((c) => c.classList.toggle('on', c === b));
        this.cb.onUi && this.cb.onUi();
      });
    });

    [...this.el.modeRow.children].forEach((b) => {
      b.classList.toggle('on', b.dataset.mode === this.gameMode);
      b.addEventListener('click', () => {
        this.gameMode = b.dataset.mode;
        [...this.el.modeRow.children].forEach((c) => c.classList.toggle('on', c === b));
        this.cb.onUi && this.cb.onUi();
      });
    });

    $('btnGkLeft').addEventListener('click', () => this.cb.onGkLeft && this.cb.onGkLeft());
    $('btnGkDive').addEventListener('click', () => this.cb.onGkDive && this.cb.onGkDive());
    $('btnGkRight').addEventListener('click', () => this.cb.onGkRight && this.cb.onGkRight());

    $('btnStart').addEventListener('click', () => {
      this.cb.onUi && this.cb.onUi();
      try { localStorage.setItem('strikerArena', JSON.stringify({ team: this.selected, diff: this.diff, condition: this.condition, mode: this.gameMode })); } catch (e) { /* ignore */ }
      this.cb.onStart && this.cb.onStart(this.selected, this.diff, this.condition, this.gameMode);
    });
    $('btnPause').addEventListener('click', () => this.cb.onPause && this.cb.onPause());
    $('btnResume').addEventListener('click', () => this.cb.onResume && this.cb.onResume());
    $('btnRestart').addEventListener('click', () => this.cb.onRestart && this.cb.onRestart());
    $('btnQuit').addEventListener('click', () => this.cb.onMenu && this.cb.onMenu());
    $('btnAgain').addEventListener('click', () => this.cb.onAgain && this.cb.onAgain());
    $('btnResultMenu').addEventListener('click', () => this.cb.onMenu && this.cb.onMenu());
    // One round action button on the right: a quick tap is a pass, holding
    // it and releasing fires a shot at goal.
    const action = $('btnAction');
    if (action) {
      let downAt = 0;
      let holding = false;
      const release = (e) => {
        if (!holding) return;
        holding = false;
        action.classList.remove('charging');
        if (e && e.preventDefault) e.preventDefault();
        const held = performance.now() - downAt;
        this.cb.onAction && this.cb.onAction(held < 260 ? 'pass' : 'shoot');
      };
      action.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (action.setPointerCapture) action.setPointerCapture(e.pointerId);
        downAt = performance.now();
        holding = true;
        action.classList.add('charging');
        this.cb.onUi && this.cb.onUi();
      });
      action.addEventListener('pointerup', release);
      action.addEventListener('pointercancel', () => {
        holding = false;
        action.classList.remove('charging');
      });
    }
    $('btnSwitch').addEventListener('click', (e) => {
      e.preventDefault();
      this.cb.onSwitch && this.cb.onSwitch();
    });
    $('rotGo').addEventListener('click', () => {
      const el = document.documentElement;
      if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    });

    window.addEventListener('resize', () => this.syncDevice());
    window.addEventListener('orientationchange', () => setTimeout(() => this.syncDevice(), 120));
    if (window.matchMedia) {
      const mq = window.matchMedia('(orientation: portrait)');
      if (mq.addEventListener) mq.addEventListener('change', () => this.syncDevice());
    }
  }

  syncDevice() {
    const touch = ('ontouchstart' in window) ||
      (navigator.maxTouchPoints || 0) > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    document.body.classList.toggle('touch', touch);
    const portrait = window.innerHeight > window.innerWidth;
    document.body.classList.toggle('portrait-touch', touch && portrait);
    const hint = document.getElementById('menuHint');
    if (hint) {
      hint.innerHTML = touch
        ? 'Left stick to run. Tap PASS to pass, hold it to shoot.<br>Drag on the pitch to aim a shot.<br><b>3-minute match · 11 v 11 · original clubs</b>'
        : 'Tap the pitch to run. Drag and release to shoot.<br>Right-click to pass · Right double-click to lob.<br><b>3-minute match · 11 v 11 · original clubs</b>';
    }
  }

  showMenu() {
    this.el.menu.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.result.classList.add('hidden');
    this.hideCountdown();
  }

  hideMenu() {
    this.el.menu.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  showHUD() {
    this.el.hud.classList.remove('hidden');
  }

  setButtonsVisible(on) {
    const b = document.getElementById('mobileBtns');
    if (b) b.style.display = on ? '' : 'none';
    const s = document.getElementById('moveStick');
    if (s) s.style.display = on ? '' : 'none';
  }

  setPenaltyMode(on) {
    this.penaltyMode = on;
    const poss = document.getElementById('possession');
    if (poss) poss.style.display = on ? 'none' : '';
  }

  setTimerText(text) {
    this.el.timer.textContent = text;
    this.el.timer.classList.remove('low');
  }

  setPenaltyButtons(on) {
    if (this.el.penaltyBtns) this.el.penaltyBtns.style.display = on ? 'flex' : 'none';
  }

  setHint(text) {
    const h = document.getElementById('hint');
    if (h) h.textContent = text;
  }

  setTeams(home, away) {
    this.el.homeName.textContent = home.name;
    this.el.awayName.textContent = away.name;
    this.el.homeBadge.style.background = home.css;
    this.el.awayBadge.style.background = away.css;
    document.documentElement.style.setProperty('--home', home.css);
    document.documentElement.style.setProperty('--away', away.css);
    this.el.resHomeName.textContent = home.name;
    this.el.resAwayName.textContent = away.name;
  }

  setScore(h, a) {
    this.el.homeScore.textContent = h;
    this.el.awayScore.textContent = a;
  }

  setTime(sec) {
    this.el.timer.textContent = formatTime(sec);
    this.el.timer.classList.toggle('low', sec <= 20 && sec > 0);
  }

  setPossession(homePct) {
    const h = Math.round(homePct * 100);
    this.el.possHome.style.width = `${h}%`;
    this.el.possAway.style.width = `${100 - h}%`;
  }

  message(main, sub = '', kind = '') {
    const m = this.el.msgMain;
    const s = this.el.msgSub;
    m.textContent = main;
    s.textContent = sub;
    m.className = '';
    s.className = '';
    void m.offsetWidth;
    m.classList.add('show');
    if (kind) m.classList.add(kind);
    s.classList.add('show');
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => {
      m.classList.remove('show');
      s.classList.remove('show');
    }, 2100);
  }

  countdown(n, sub = 'GET READY') {
    this.el.countdown.classList.remove('hidden');
    this.el.countNum.textContent = n;
    this.el.countSub.textContent = sub;
    this.el.countNum.style.animation = 'none';
    void this.el.countNum.offsetWidth;
    this.el.countNum.style.animation = '';
  }

  hideCountdown() {
    this.el.countdown.classList.add('hidden');
  }

  showPause(on) {
    this.el.pause.classList.toggle('hidden', !on);
  }

  showResult(data) {
    this.el.result.classList.remove('hidden');
    this.el.resultTitle.textContent = data.title;
    this.el.resHome.textContent = data.home;
    this.el.resAway.textContent = data.away;
    if (this.el.statLabelA) this.el.statLabelA.textContent = data.labelA || 'Possession';
    if (this.el.statLabelB) this.el.statLabelB.textContent = data.labelB || 'Shots';
    this.el.statPoss.textContent = data.valueA != null
      ? data.valueA
      : `${data.possHome}% · ${data.possAway}%`;
    this.el.statShots.textContent = data.valueB != null
      ? data.valueB
      : `${data.shotsHome} · ${data.shotsAway}`;
    this.el.resultLine.textContent = data.line;
  }

  hideResult() {
    this.el.result.classList.add('hidden');
  }

  showAim(power) {
    this.el.power.classList.add('show');
    this.el.aimHint.classList.add('show');
    this.el.powerFill.style.width = `${Math.round(power * 100)}%`;
  }

  hideAim() {
    this.el.power.classList.remove('show');
    this.el.aimHint.classList.remove('show');
  }

  setPauseLine(text) {
    this.el.pauseLine.textContent = text;
  }
}
