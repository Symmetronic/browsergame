import {
  credit,
  purchase,
  toggle,
  type Cosmetic,
  type Wardrobe,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import {
  Phase,
  Step,
  type MatchEvent,
  type PierView,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import {
  aimPoint,
  catPosition,
  flatDistance,
  homeLook,
  type Look,
} from "#/src/games/cat-pier/game/lake.ts";
import { Grade, Rhythm } from "#/src/games/cat-pier/game/rhythm.ts";
import { Item } from "#/src/games/cat-pier/game/shop.ts";
import {
  FEEL,
  HEIGHTS,
  Team,
  TEAMS,
} from "#/src/games/cat-pier/game/tuning.ts";
import { Role } from "#/src/games/cat-pier/session/roles.ts";
import { Session } from "#/src/games/cat-pier/session/session.ts";
import style from "#/src/games/cat-pier/style.css";
import { Audio } from "#/src/games/cat-pier/view/audio.ts";
import { Hud, offscreen } from "#/src/games/cat-pier/view/hud.ts";
import { LookControl } from "#/src/games/cat-pier/view/look.ts";
import { Paws } from "#/src/games/cat-pier/view/paws.ts";
import { Screens, TEAM_NAMES } from "#/src/games/cat-pier/view/screens.ts";
import {
  loadMuted,
  loadWardrobe,
  saveMuted,
  saveWardrobe,
} from "#/src/games/cat-pier/view/storage.ts";
import { Tip, Tips } from "#/src/games/cat-pier/view/tips.ts";
import { World } from "#/src/games/cat-pier/view/world.ts";
import * as Dom from "#/src/kit/dom.ts";
import type * as Game from "#/src/kit/game.ts";
import * as THREE from "three";

const MS = 1000;
const MAX_DT = 0.05;
const CAMERA_SMOOTH = 12;
const SNAP_SMOOTH = 14;
const SPLASH_SIZE = 0.9;
const SPLASH_RANGE = 20;
const GULL_TALK = { perChar: 60, maxMs: 3000 } as const;
const GULL_FLAP_CHANCE = 0.04;
const GULL_FLAP_MS = 700;
const DOUBLE_TAP_MS = 350;
const TAP_SLOP_PX = 10;
const KEYBOARD_SWIPE = 2;
const EXCITE = { fight: 1, bite: 0.4 } as const;
const KEYS: Readonly<
  Record<string, { readonly lane: number; readonly swipe: boolean }>
> = {
  f: { lane: 0, swipe: false },
  j: { lane: 1, swipe: false },
  r: { lane: 0, swipe: true },
  u: { lane: 1, swipe: true },
};

export function start(context: Game.Context): Game.Running {
  const app = new App(context);
  app.run();
  return {
    dispose: () => {
      app.dispose();
    },
  };
}

class App {
  private readonly aborter = new AbortController();
  private readonly session: Session;
  private readonly world: World;
  private readonly audio = new Audio();
  private readonly look: LookControl;
  private readonly rhythm = new Rhythm(FEEL.defaultWindowMs);
  private readonly hud: Hud;
  private readonly paws: Paws;
  private readonly screens: Screens;
  private readonly tips = new Tips();
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly view: HTMLElement;
  private readonly names: ReadonlyMap<number, string>;
  private wardrobe: Wardrobe = loadWardrobe();
  private frame = 0;
  private last = performance.now();
  private clock = 0;
  private cameraLook: Look = homeLook(Team.Red);
  private drag: { id: number; x: number; y: number } | null = null;
  private lastTouch = 0;
  private touchStart: { x: number; y: number } | null = null;
  private lastStep: Step | null = null;
  private lastPhase: Phase | null = null;
  private layoutKey = "";
  private readonly resizer: ResizeObserver;

  public constructor(private readonly context: Game.Context) {
    this.names = new Map(context.players.map((p) => [p.slot, p.name]));
    this.session = new Session({
      net: context,
      random: Math.random,
      clock: () => performance.now(),
    });
    const myTeam = this.session.seatTeam() ?? Team.Red;
    this.look = new LookControl(myTeam);
    this.cameraLook = homeLook(myTeam);
    const canvas = Dom.element("canvas", { className: "world" });
    this.world = new World(canvas);
    this.hud = new Hud({
      recenter: () => {
        this.look.recenter();
      },
      mute: () => {
        this.toggleMute();
      },
      quit: () => {
        this.quit();
      },
    });
    this.paws = new Paws(
      {
        down: (lane) => {
          this.pawDown(lane);
        },
        swipe: (lane, speed) => {
          this.pawSwipe(lane, speed);
        },
      },
      this.aborter.signal,
    );
    this.screens = new Screens({
      seat: (team, role) => {
        this.unlock(role === Role.Eyes);
        this.session.seat(team, role);
      },
      start: () => {
        this.unlock(true);
        this.session.start();
      },
      toSetup: () => {
        this.session.toSetup();
      },
      leave: () => {
        context.leave();
      },
      buy: (item) => {
        this.session.buy(item);
      },
      ready: (ready) => {
        this.session.ready(ready);
      },
      wardrobeBuy: (id) => {
        this.setWardrobe(purchase(this.wardrobe, id));
      },
      wardrobeWear: (id: Cosmetic) => {
        this.setWardrobe(toggle(this.wardrobe, id));
      },
    });
    this.view = Dom.element("div", { className: "view" }, [
      canvas,
      this.hud.element,
      this.tips.element,
    ]);
    this.stage = Dom.element("div", { className: "stage" }, [
      this.view,
      this.paws.element,
    ]);
    this.root = Dom.element("div", { className: "cat-pier" }, [
      Dom.element("style", { text: style }),
      this.stage,
      this.screens.element,
    ]);
    context.root.append(this.root);
    this.resizer = new ResizeObserver(() => {
      this.world.resize(this.view.clientWidth, this.view.clientHeight);
    });
    this.resizer.observe(this.view);
    this.session.onEvent((event) => {
      this.onEvent(event);
    });
    this.session.onLobby(() => {
      this.onLobby();
    });
    this.audio.setMuted(loadMuted());
    this.hud.setMuted(this.audio.isMuted);
    this.bindInput();
  }

  public run(): void {
    this.session.outfit(this.wardrobe.outfit);
    this.onLobby();
    const loop = (): void => {
      this.tick();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  public dispose(): void {
    cancelAnimationFrame(this.frame);
    this.aborter.abort();
    this.resizer.disconnect();
    this.session.dispose();
    this.look.dispose();
    this.audio.dispose();
    this.world.dispose();
    this.root.remove();
  }

  private unlock(gyro: boolean): void {
    this.audio.unlock();
    if (gyro) {
      void this.look.enableGyro();
    }
  }

  private toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted);
    this.hud.setMuted(this.audio.isMuted);
    saveMuted(this.audio.isMuted);
  }

  private quit(): void {
    if (this.session.isHost && this.session.lobby().playing) {
      this.session.toSetup();
      return;
    }
    this.context.leave();
  }

  private setWardrobe(wardrobe: Wardrobe): void {
    if (wardrobe === this.wardrobe) {
      return;
    }
    const outfitChanged =
      JSON.stringify(wardrobe.outfit) !== JSON.stringify(this.wardrobe.outfit);
    this.wardrobe = wardrobe;
    saveWardrobe(wardrobe);
    if (outfitChanged) {
      this.session.outfit(wardrobe.outfit);
    }
    this.renderScreens();
  }

  private myTeam(): Team | null {
    return this.session.mine().team ?? this.session.seatTeam();
  }

  private myRoles(): readonly Role[] {
    return this.session.mine().roles;
  }

  private myLanes(): number[] {
    const roles = this.myRoles();
    return [0, 1].filter((lane) =>
      roles.includes(lane === 0 ? Role.PawOne : Role.PawTwo),
    );
  }

  private myPier(snapshot: Snapshot | null): PierView | null {
    const team = this.myTeam();
    return snapshot?.piers.find((p) => p.team === team) ?? null;
  }

  private onLobby(): void {
    const playing = this.session.lobby().playing;
    const lanes = playing ? this.myLanes() : [];
    const team = this.myTeam();
    this.paws.setLanes(lanes);
    this.hud.setRoles(
      team,
      this.myRoles(),
      team === null ? "" : TEAM_NAMES[team],
    );
    this.audio.setSpeaker(playing && this.myRoles().includes(Role.Eyes));
    const key = `${String(playing)}-${lanes.join(",")}-${String(team)}`;
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.root.classList.toggle("playing", playing);
      this.root.classList.toggle("hands", lanes.length > 0);
      this.root.classList.toggle("one-hand", lanes.length === 1);
      if (!playing) {
        this.rhythm.stop();
        this.world.clearFish();
        this.lastPhase = null;
      }
      if (team !== null) {
        this.look.reset(team);
        this.cameraLook = homeLook(team);
      }
    }
    this.renderScreens();
  }

  private renderScreens(): void {
    this.screens.render({
      me: this.session.me,
      isHost: this.session.isHost,
      lobby: this.session.lobby(),
      names: this.names,
      snapshot: this.session.snapshot(),
      myTeam: this.myTeam(),
      wardrobe: this.wardrobe,
      offered: (item: Item) => this.session.offered(item),
    });
  }

  private onEvent(event: MatchEvent): void {
    const team = this.myTeam();
    const now = performance.now();
    switch (event.type) {
      case "say":
        this.world.piers[event.team].talkUntil =
          now +
          Math.min(GULL_TALK.maxMs, event.text.length * GULL_TALK.perChar);
        if (event.team === team) {
          this.hud.say(event.speaker, event.text, now);
          this.audio.speak(event.text, event.voice);
        }
        break;
      case "msg":
        if (event.team === team) {
          this.hud.msg(event.text);
          if (event.text.startsWith("Too early")) {
            this.tips.show(Tip.Early);
          }
        }
        break;
      case "sfx":
        if (event.team === null || event.team === team) {
          this.audio.world(event.sound);
        }
        break;
      case "ripple":
        this.world.ripple(event.x, event.z, event.size);
        if (
          team !== null &&
          event.size >= SPLASH_SIZE &&
          flatDistance(event, catPosition(team)) < SPLASH_RANGE
        ) {
          this.audio.splash();
        }
        break;
      case "pop":
        if (event.team === team) {
          this.hud.pop(event.text, event.quality, now);
          if (event.text === "NOT TOGETHER") {
            this.tips.show(Tip.Sync);
          }
        }
        break;
      case "notes":
        if (event.team === team) {
          this.rhythm.load(event.notes, this.myLanes());
        }
        break;
      case "notesStop":
        if (event.team === team) {
          this.rhythm.stop();
        }
        break;
      case "caught":
        if (event.team === team) {
          this.hud.caught(event.value);
          this.setWardrobe(credit(this.wardrobe, event.value));
        }
        break;
      case "snow":
        if (event.team === team) {
          this.hud.snowFor(event.seconds, now);
        }
        break;
    }
  }

  private pawDown(lane: number): void {
    this.audio.unlock();
    if (!this.session.lobby().playing || !this.myLanes().includes(lane)) {
      return;
    }
    if (this.rhythm.active(lane)) {
      const judged = this.rhythm.tap(lane, this.session.hostNow());
      this.audio.tock(judged.grade);
      this.paws.pop(lane, judged.grade);
      if (judged.judgement === null) {
        this.session.stray();
      } else {
        this.session.judge(judged.id, judged.judgement);
      }
      return;
    }
    this.audio.tock(Grade.Good);
    this.session.tap(lane);
  }

  private pawSwipe(lane: number, speed: number): void {
    if (this.session.lobby().playing && this.myLanes().includes(lane)) {
      this.session.swipe(lane, speed);
    }
  }

  private bindInput(): void {
    const signal = this.aborter.signal;
    this.view.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !this.myRoles().includes(Role.Eyes) ||
          event.target instanceof HTMLButtonElement
        ) {
          return;
        }
        this.unlock(true);
        this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        this.view.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    this.view.addEventListener(
      "pointermove",
      (event) => {
        if (this.drag?.id !== event.pointerId) {
          return;
        }
        this.look.drag(
          event.clientX - this.drag.x,
          event.clientY - this.drag.y,
        );
        this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      },
      { signal },
    );
    const release = (): void => {
      this.drag = null;
    };
    this.view.addEventListener("pointerup", release, { signal });
    this.view.addEventListener("pointercancel", release, { signal });
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.target instanceof HTMLInputElement) {
          return;
        }
        if (this.look.key(event.key, true)) {
          event.preventDefault();
          return;
        }
        const binding = KEYS[event.key.toLowerCase()];
        if (binding === undefined || event.repeat) {
          return;
        }
        this.paws.press(binding.lane);
        this.pawDown(binding.lane);
        if (binding.swipe) {
          this.pawSwipe(binding.lane, KEYBOARD_SWIPE);
        }
      },
      { signal },
    );
    window.addEventListener(
      "keyup",
      (event) => {
        this.look.key(event.key, false);
      },
      { signal },
    );
    this.root.addEventListener(
      "touchstart",
      (event) => {
        const touch = event.touches[0];
        this.touchStart =
          touch === undefined ? null : { x: touch.clientX, y: touch.clientY };
      },
      { passive: true, signal },
    );
    this.root.addEventListener(
      "touchend",
      (event) => {
        const now = performance.now();
        const quick = now - this.lastTouch < DOUBLE_TAP_MS;
        this.lastTouch = now;
        if (!quick) {
          return;
        }
        event.preventDefault();
        const target = event.target instanceof Element ? event.target : null;
        const button = target?.closest("button");
        const touch = event.changedTouches[0];
        const still =
          touch !== undefined &&
          this.touchStart !== null &&
          Math.hypot(
            touch.clientX - this.touchStart.x,
            touch.clientY - this.touchStart.y,
          ) < TAP_SLOP_PX;
        if (
          still &&
          button instanceof HTMLButtonElement &&
          !button.disabled &&
          this.screens.element.contains(button)
        ) {
          button.click();
        }
      },
      { passive: false, signal },
    );
    this.root.addEventListener(
      "touchmove",
      (event) => {
        const target = event.target instanceof Node ? event.target : null;
        const onScreen =
          target !== null &&
          !this.screens.element.classList.contains("hidden") &&
          this.screens.element.contains(target);
        if (
          event.touches.length > 1 ||
          (this.root.classList.contains("playing") && !onScreen)
        ) {
          event.preventDefault();
        }
      },
      { passive: false, signal },
    );
    for (const name of ["gesturestart", "dblclick", "contextmenu"]) {
      this.root.addEventListener(
        name,
        (event) => {
          event.preventDefault();
        },
        { signal },
      );
    }
  }

  private tick(): void {
    const now = performance.now();
    const dt = Math.min(MAX_DT, (now - this.last) / MS);
    this.last = now;
    this.clock += dt;
    this.session.tick(dt);
    const snapshot = this.session.snapshot();
    const playing = this.session.lobby().playing && snapshot !== null;
    const team = this.myTeam();
    const pier = this.myPier(snapshot);
    const eyes = this.myRoles().includes(Role.Eyes);
    if (playing && team !== null) {
      this.followLook(team, pier, eyes, dt);
      this.world.view(team, this.cameraLook);
    } else {
      this.world.orbit(this.clock, team ?? Team.Red);
    }
    this.updatePiers(snapshot, dt, now);
    if (snapshot === null) {
      this.world.clearFish();
    } else {
      this.world.syncFish(snapshot.fish, dt, this.session.isHost);
    }
    this.updateMarks(snapshot, pier, team, eyes, now);
    this.updateRhythm(pier);
    this.updateTips(snapshot, pier, eyes);
    this.hud.update(playing ? snapshot : null, pier, eyes, now);
    this.hud.setLink(this.linkText(eyes));
    this.world.update(dt, this.clock);
    this.renderScreens();
    this.world.render();
  }

  private linkText(eyes: boolean): string {
    if (eyes) {
      return this.look.usingGyro ? "📱" : "👆";
    }
    const latency = this.session.latency();
    return latency === null ? "" : `${String(latency)} ms`;
  }

  private followLook(
    team: Team,
    pier: PierView | null,
    eyes: boolean,
    dt: number,
  ): void {
    if (eyes) {
      const look = this.look.update(dt);
      this.cameraLook = look;
      this.session.look(look);
      return;
    }
    const target = pier?.look ?? homeLook(team);
    const k = 1 - Math.exp(-dt * CAMERA_SMOOTH);
    const turn = Math.atan2(
      Math.sin(target.yaw - this.cameraLook.yaw),
      Math.cos(target.yaw - this.cameraLook.yaw),
    );
    this.cameraLook = {
      yaw: this.cameraLook.yaw + turn * k,
      pitch: this.cameraLook.pitch + (target.pitch - this.cameraLook.pitch) * k,
    };
  }

  private updatePiers(
    snapshot: Snapshot | null,
    dt: number,
    now: number,
  ): void {
    const myTeam = this.myTeam();
    const k = this.session.isHost ? 1 : 1 - Math.exp(-dt * SNAP_SMOOTH);
    for (const team of TEAMS) {
      const scene = this.world.piers[team];
      const view = snapshot?.piers.find((p) => p.team === team) ?? null;
      const santa = view?.owned.includes(Item.SantaHat) ?? false;
      scene.dress(
        this.session.outfitOf(team),
        santa,
        view?.owned.includes(Item.FairyLights) ?? false,
      );
      const yaw =
        team === myTeam && snapshot !== null
          ? this.cameraLook.yaw
          : (view?.look.yaw ?? homeLook(team).yaw);
      scene.turn(yaw, dt);
      scene.showLine(view?.bob ?? null, view?.step === Step.Fight, k);
      let excite = 0;
      if (view?.step === Step.Fight) {
        excite = EXCITE.fight;
      } else if (view?.step === Step.Bite || view?.step === Step.Nibble) {
        excite = EXCITE.bite;
      }
      if (Math.random() < dt * GULL_FLAP_CHANCE) {
        scene.flapUntil = now + GULL_FLAP_MS;
      }
      scene.animate(this.clock, now, excite, this.world.camera.position);
    }
  }

  private updateMarks(
    snapshot: Snapshot | null,
    pier: PierView | null,
    team: Team | null,
    eyes: boolean,
    now: number,
  ): void {
    const aiming =
      pier !== null &&
      snapshot?.phase === Phase.Fishing &&
      (pier.step === Step.Aim || pier.step === Step.Wait);
    this.world.showReticle(
      aiming && team !== null ? aimPoint(team, this.cameraLook) : null,
      this.clock,
    );
    const hooked =
      pier !== null && pier.step === Step.Fight
        ? this.world.fishPosition(pier.hooked)
        : null;
    this.world.showRing(hooked, pier?.onFish ?? true, now);
    if (hooked !== null && eyes) {
      const projected = new THREE.Vector3(
        hooked.x,
        HEIGHTS.water,
        hooked.z,
      ).project(this.world.camera);
      this.hud.point(
        offscreen(projected),
        this.view.clientWidth,
        this.view.clientHeight,
      );
    } else {
      this.hud.point(null, 0, 0);
    }
  }

  private updateRhythm(pier: PierView | null): void {
    const hostNow = this.session.hostNow();
    for (const missed of this.rhythm.expire(hostNow)) {
      this.audio.tock(Grade.Miss);
      this.paws.pop(missed.lane, Grade.Miss);
      if (missed.judgement !== null) {
        this.session.judge(missed.id, missed.judgement);
      }
    }
    this.paws.draw(this.rhythm, hostNow, {
      step: pier?.step ?? null,
      pending: pier?.pending ?? -1,
      onFish: pier?.onFish ?? true,
    });
  }

  private updateTips(
    snapshot: Snapshot | null,
    pier: PierView | null,
    eyes: boolean,
  ): void {
    const phase = snapshot?.phase ?? null;
    const paws = this.myLanes().length > 0;
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      if (phase === Phase.Fishing) {
        if (eyes && paws) {
          this.tips.show(Tip.Solo);
        } else {
          this.tips.show(eyes ? Tip.Eyes : Tip.Paws);
        }
      } else if (phase === Phase.Shop) {
        this.tips.show(Tip.Shop);
      } else if (phase === Phase.Over) {
        this.tips.show(Tip.Wardrobe);
      }
    }
    const step = pier?.step ?? null;
    if (step !== this.lastStep) {
      this.lastStep = step;
      if (step === Step.Nibble && paws) {
        this.tips.show(Tip.Bite);
      } else if (step === Step.Fight) {
        this.tips.show(eyes && !paws ? Tip.FightEyes : Tip.FightPaws);
      }
    }
  }
}
