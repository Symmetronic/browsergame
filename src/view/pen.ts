export class Pen {
  public static readonly FULL_TURN = Math.PI + Math.PI;

  public constructor(public readonly context: CanvasRenderingContext2D) {}

  public save(): void {
    this.context.save();
  }

  public restore(): void {
    this.context.restore();
  }

  public translate(x: number, y: number): void {
    this.context.translate(x, y);
  }

  public rotate(angle: number): void {
    this.context.rotate(angle);
  }

  public scale(x: number, y: number): void {
    this.context.scale(x, y);
  }

  public reset(ratio: number): void {
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.globalAlpha = 1;
  }

  public alpha(value: number): void {
    this.context.globalAlpha = value;
  }

  public fillAll(color: string, width: number, height: number): void {
    this.context.fillStyle = color;
    this.context.fillRect(0, 0, width, height);
  }

  public rect(
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
  ): void {
    this.context.fillStyle = color;
    this.context.fillRect(x, y, width, height);
  }

  public roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
    color: string,
  ): void {
    this.context.fillStyle = color;
    this.context.beginPath();
    this.context.roundRect(x, y, width, height, radius);
    this.context.fill();
  }

  public circle(x: number, y: number, radius: number, color: string): void {
    this.context.fillStyle = color;
    this.context.beginPath();
    this.context.arc(x, y, Math.max(0, radius), 0, Pen.FULL_TURN);
    this.context.fill();
  }

  public ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    color: string,
    rotation = 0,
  ): void {
    this.context.fillStyle = color;
    this.context.beginPath();
    this.context.ellipse(
      x,
      y,
      Math.max(0, radiusX),
      Math.max(0, radiusY),
      rotation,
      0,
      Pen.FULL_TURN,
    );
    this.context.fill();
  }

  public ring(
    x: number,
    y: number,
    radius: number,
    color: string,
    width: number,
    from = 0,
    to = Pen.FULL_TURN,
  ): void {
    this.context.strokeStyle = color;
    this.context.lineWidth = width;
    this.context.beginPath();
    this.context.arc(x, y, Math.max(0, radius), from, to);
    this.context.stroke();
  }

  public line(
    points: readonly (readonly [number, number])[],
    color: string,
    width: number,
    cap: CanvasLineCap = "round",
  ): void {
    this.context.strokeStyle = color;
    this.context.lineWidth = width;
    this.context.lineCap = cap;
    this.context.lineJoin = "round";
    this.context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) {
        this.context.moveTo(x, y);
      } else {
        this.context.lineTo(x, y);
      }
    });
    this.context.stroke();
  }

  public curve(
    from: readonly [number, number],
    control: readonly [number, number],
    to: readonly [number, number],
    color: string,
    width: number,
  ): void {
    this.context.strokeStyle = color;
    this.context.lineWidth = width;
    this.context.lineCap = "round";
    this.context.beginPath();
    this.context.moveTo(from[0], from[1]);
    this.context.quadraticCurveTo(control[0], control[1], to[0], to[1]);
    this.context.stroke();
  }

  public shape(color: string, draw: (path: CanvasPath) => void): void {
    this.context.fillStyle = color;
    this.context.beginPath();
    draw(this.context);
    this.context.closePath();
    this.context.fill();
  }

  public text(
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    outline: string | null = null,
  ): void {
    this.context.font = `800 ${String(Math.round(size))}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    this.context.textAlign = "center";
    this.context.textBaseline = "middle";
    if (outline !== null) {
      this.context.strokeStyle = outline;
      this.context.lineWidth = Math.max(1, size / TEXT_OUTLINE);
      this.context.lineJoin = "round";
      this.context.strokeText(value, x, y);
    }
    this.context.fillStyle = color;
    this.context.fillText(value, x, y);
  }

  public image(
    source: CanvasImageSource,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    this.context.drawImage(source, x, y, width, height);
  }
}

const TEXT_OUTLINE = 5;
