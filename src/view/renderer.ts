import { Simulation } from "#/src/game/simulation.ts";

export interface Renderer {
  readonly draw: (
    state: Simulation.MatchState,
    events: readonly Simulation.MatchEvent[],
    localSide: Simulation.Side,
    dt: number,
  ) => void;
  readonly fieldXAt: (clientX: number, localSide: Simulation.Side) => number;
  readonly reset: () => void;
}

interface Particle {
  x: number;
  y: number;
  readonly vx: number;
  readonly vy: number;
  life: number;
  readonly maxLife: number;
  readonly color: string;
  readonly size: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

const COLORS = {
  local: "#22d3ee",
  opponent: "#f472b6",
  ball: "#fef9c3",
  ballGlow: "#facc15",
  wall: "#8b5cf6",
  line: "rgba(139, 92, 246, 0.35)",
  score: "rgba(226, 232, 240, 0.08)",
  countdown: "#e2e8f0",
  backgroundInner: "#151a3a",
  backgroundOuter: "#05060d",
} as const;

const LAYOUT = {
  margin: 0.94,
  wallWidth: 0.08,
  dash: 0.35,
  lineWidth: 0.05,
  scoreSize: 3.2,
  scoreOffset: 0.25,
  countdownSize: 2.4,
  gridStep: 1,
  gridAlpha: 0.05,
} as const;

const GLOW = { paddle: 24, ball: 30, wall: 18, particle: 12 } as const;

const TRAIL_LENGTH = 14;

const TRAIL_ALPHA = 0.5;

const PARTICLES = {
  hit: 18,
  wall: 6,
  score: 40,
  life: 0.6,
  speed: 7,
  size: 0.09,
  drag: 2.5,
} as const;

const SHAKE = { score: 0.35, hit: 0.06, decayPerSecond: 6 } as const;

const FLASH_DECAY_PER_SECOND = 5;

const HALF = 0.5;

const FULL_TURN = Math.PI + Math.PI;

const DEFAULT_PIXEL_RATIO = 1;

const MAX_PIXEL_RATIO = 2;

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("Canvas 2D is not supported");
  }
  return context;
}

function create(container: HTMLElement): Renderer {
  const canvas = document.createElement("canvas");
  container.append(canvas);
  const context = contextOf(canvas);
  let particles: Particle[] = [];
  let trail: Point[] = [];
  let shake = 0;
  const flash: Record<Simulation.Side, number> = { south: 0, north: 0 };
  let scale = 1;
  let origin: Point = { x: 0, y: 0 };

  function resize(): void {
    const ratio = Math.min(
      window.devicePixelRatio || DEFAULT_PIXEL_RATIO,
      MAX_PIXEL_RATIO,
    );
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    scale =
      Math.min(
        width / Simulation.FIELD.width,
        height / Simulation.FIELD.height,
      ) *
      LAYOUT.margin *
      ratio;
    origin = {
      x: (canvas.width - Simulation.FIELD.width * scale) * HALF,
      y: (canvas.height - Simulation.FIELD.height * scale) * HALF,
    };
  }

  function burst(
    at: Point,
    count: number,
    color: string,
    direction: number,
  ): void {
    for (let index = 0; index < count; index++) {
      const angle =
        direction === 0
          ? Math.random() * FULL_TURN
          : Math.random() * Math.PI + (direction > 0 ? 0 : Math.PI);
      const speed = PARTICLES.speed * (HALF + Math.random());
      particles.push({
        x: at.x,
        y: at.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: PARTICLES.life,
        maxLife: PARTICLES.life,
        color,
        size: PARTICLES.size * (HALF + Math.random()),
      });
    }
  }

  function colorOf(side: Simulation.Side, localSide: Simulation.Side): string {
    return side === localSide ? COLORS.local : COLORS.opponent;
  }

  function react(
    event: Simulation.MatchEvent,
    state: Simulation.MatchState,
    localSide: Simulation.Side,
  ): void {
    switch (event.type) {
      case "paddleHit": {
        const face =
          Simulation.paddleY(event.side) +
          (event.side === "south"
            ? -Simulation.PADDLE.height
            : Simulation.PADDLE.height);
        flash[event.side] = 1;
        shake = Math.max(shake, SHAKE.hit);
        burst(
          { x: event.x, y: face },
          PARTICLES.hit,
          colorOf(event.side, localSide),
          event.side === "south" ? -1 : 1,
        );
        break;
      }
      case "wallHit": {
        burst(event, PARTICLES.wall, COLORS.wall, 0);
        break;
      }
      case "score": {
        shake = SHAKE.score;
        burst(
          trail.at(-1) ?? state.ball,
          PARTICLES.score,
          colorOf(event.side, localSide),
          0,
        );
        trail = [];
        break;
      }
      case "matchOver": {
        break;
      }
    }
  }

  function advance(state: Simulation.MatchState, dt: number): void {
    const drag = Math.exp(-PARTICLES.drag * dt);
    particles = particles
      .map((particle) => ({
        ...particle,
        x: particle.x + particle.vx * dt,
        y: particle.y + particle.vy * dt,
        vx: particle.vx * drag,
        vy: particle.vy * drag,
        life: particle.life - dt,
      }))
      .filter((particle) => particle.life > 0);
    shake = Math.max(0, shake - SHAKE.decayPerSecond * shake * dt);
    flash.south = Math.max(0, flash.south - FLASH_DECAY_PER_SECOND * dt);
    flash.north = Math.max(0, flash.north - FLASH_DECAY_PER_SECOND * dt);
    if (state.phase === "playing") {
      trail = [...trail, state.ball].slice(-TRAIL_LENGTH);
    } else {
      trail = [];
    }
  }

  function setFieldTransform(localSide: Simulation.Side): void {
    const shakeX = (Math.random() - HALF) * shake * scale;
    const shakeY = (Math.random() - HALF) * shake * scale;
    context.setTransform(
      scale,
      0,
      0,
      scale,
      origin.x + shakeX,
      origin.y + shakeY,
    );
    if (localSide === "north") {
      context.translate(Simulation.FIELD.width, Simulation.FIELD.height);
      context.rotate(Math.PI);
    }
  }

  function drawBackground(): void {
    context.setTransform(1, 0, 0, 1, 0, 0);
    const gradient = context.createRadialGradient(
      canvas.width * HALF,
      canvas.height * HALF,
      0,
      canvas.width * HALF,
      canvas.height * HALF,
      Math.max(canvas.width, canvas.height) * HALF,
    );
    gradient.addColorStop(0, COLORS.backgroundInner);
    gradient.addColorStop(1, COLORS.backgroundOuter);
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawField(): void {
    context.strokeStyle = `rgba(148, 163, 184, ${String(LAYOUT.gridAlpha)})`;
    context.lineWidth = LAYOUT.lineWidth * HALF;
    context.beginPath();
    for (
      let x: number = LAYOUT.gridStep;
      x < Simulation.FIELD.width;
      x += LAYOUT.gridStep
    ) {
      context.moveTo(x, 0);
      context.lineTo(x, Simulation.FIELD.height);
    }
    for (
      let y: number = LAYOUT.gridStep;
      y < Simulation.FIELD.height;
      y += LAYOUT.gridStep
    ) {
      context.moveTo(0, y);
      context.lineTo(Simulation.FIELD.width, y);
    }
    context.stroke();

    context.strokeStyle = COLORS.line;
    context.lineWidth = LAYOUT.lineWidth;
    context.setLineDash([LAYOUT.dash, LAYOUT.dash]);
    context.beginPath();
    context.moveTo(0, Simulation.FIELD.height * HALF);
    context.lineTo(Simulation.FIELD.width, Simulation.FIELD.height * HALF);
    context.stroke();
    context.setLineDash([]);

    context.shadowColor = COLORS.wall;
    context.shadowBlur = GLOW.wall;
    context.fillStyle = COLORS.wall;
    context.fillRect(
      -LAYOUT.wallWidth,
      0,
      LAYOUT.wallWidth,
      Simulation.FIELD.height,
    );
    context.fillRect(
      Simulation.FIELD.width,
      0,
      LAYOUT.wallWidth,
      Simulation.FIELD.height,
    );
    context.shadowBlur = 0;
  }

  function drawUpright(
    text: string,
    at: Point,
    localSide: Simulation.Side,
  ): void {
    context.save();
    context.translate(at.x, at.y);
    if (localSide === "north") {
      context.rotate(Math.PI);
    }
    context.fillText(text, 0, 0);
    context.restore();
  }

  function drawScores(
    state: Simulation.MatchState,
    localSide: Simulation.Side,
  ): void {
    context.font = `700 ${String(LAYOUT.scoreSize)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = COLORS.score;
    const quarter = Simulation.FIELD.height * HALF * HALF;
    drawUpright(
      String(state.score.north),
      { x: Simulation.FIELD.width * HALF, y: quarter },
      localSide,
    );
    drawUpright(
      String(state.score.south),
      {
        x: Simulation.FIELD.width * HALF,
        y: Simulation.FIELD.height - quarter,
      },
      localSide,
    );
  }

  function drawPaddle(
    state: Simulation.MatchState,
    side: Simulation.Side,
    localSide: Simulation.Side,
  ): void {
    const color = colorOf(side, localSide);
    const x = state.paddles[side] - Simulation.PADDLE.width * HALF;
    const y = Simulation.paddleY(side) - Simulation.PADDLE.height * HALF;
    context.shadowColor = color;
    context.shadowBlur = GLOW.paddle * (1 + flash[side]);
    context.fillStyle = flash[side] > HALF ? "#ffffff" : color;
    context.beginPath();
    context.roundRect(
      x,
      y,
      Simulation.PADDLE.width,
      Simulation.PADDLE.height,
      Simulation.PADDLE.height * HALF,
    );
    context.fill();
    context.shadowBlur = 0;
  }

  function drawBall(state: Simulation.MatchState): void {
    trail.forEach((point, index) => {
      const progress = (index + 1) / trail.length;
      context.fillStyle = `rgba(250, 204, 21, ${String(progress * TRAIL_ALPHA)})`;
      context.beginPath();
      context.arc(
        point.x,
        point.y,
        Simulation.BALL_RADIUS * progress,
        0,
        FULL_TURN,
      );
      context.fill();
    });
    context.shadowColor = COLORS.ballGlow;
    context.shadowBlur = GLOW.ball;
    context.fillStyle = COLORS.ball;
    context.beginPath();
    context.arc(
      state.ball.x,
      state.ball.y,
      Simulation.BALL_RADIUS,
      0,
      FULL_TURN,
    );
    context.fill();
    context.shadowBlur = 0;
  }

  function drawParticles(): void {
    context.shadowBlur = GLOW.particle;
    for (const particle of particles) {
      context.globalAlpha = particle.life / particle.maxLife;
      context.shadowColor = particle.color;
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.size, 0, FULL_TURN);
      context.fill();
    }
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function drawCountdown(
    state: Simulation.MatchState,
    localSide: Simulation.Side,
  ): void {
    if (state.phase !== "serving") {
      return;
    }
    const seconds = Math.ceil(state.countdown);
    const pulse = state.countdown - Math.floor(state.countdown);
    context.font = `800 ${String(LAYOUT.countdownSize)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.globalAlpha = pulse;
    context.shadowColor = COLORS.local;
    context.shadowBlur = GLOW.paddle;
    context.fillStyle = COLORS.countdown;
    drawUpright(
      String(seconds),
      { x: Simulation.FIELD.width * HALF, y: Simulation.FIELD.height * HALF },
      localSide,
    );
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  new ResizeObserver(resize).observe(canvas);
  resize();

  return {
    draw(state, events, localSide, dt) {
      for (const event of events) {
        react(event, state, localSide);
      }
      advance(state, dt);
      drawBackground();
      setFieldTransform(localSide);
      drawField();
      drawScores(state, localSide);
      drawCountdown(state, localSide);
      drawParticles();
      drawPaddle(state, "south", localSide);
      drawPaddle(state, "north", localSide);
      drawBall(state);
    },
    fieldXAt(clientX, localSide) {
      const bounds = canvas.getBoundingClientRect();
      const ratio = canvas.width / bounds.width;
      const viewX = ((clientX - bounds.left) * ratio - origin.x) / scale;
      return localSide === "north" ? Simulation.FIELD.width - viewX : viewX;
    },
    reset() {
      particles = [];
      trail = [];
      shake = 0;
    },
  };
}

export const Renderer = { create } as const;
