import type { PropDef } from "../Node";
import { Signal } from "../Signal";
import { CanvasModulate } from "../nodes2d/Light2D";

const SUNRISE = 6, SUNSET = 18;

function mix(a: string, b: string, t: number): string {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.replace("#", "").padEnd(6, "0").slice(i - 1, i + 1), 16) || 0);
  const ca = p(a), cb = p(b);
  return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * Math.min(1, Math.max(0, t))).toString(16).padStart(2, "0")).join("");
}

/**
 * Day and night: tints the 2D world by the time of day (it is a CanvasModulate, so lights glow at night).
 * `time` runs from 0 (midnight) through 0.5 (noon) and back; one full day takes `dayLength` seconds.
 */
export class DayNightCycle extends CanvasModulate {
  static override readonly typeName: string = "DayNightCycle";
  static override props: PropDef[] = [
    ...CanvasModulate.props.filter((p) => p.name !== "color"),
    { name: "dayLength", kind: "number" },
    { name: "time", kind: "number" },
    { name: "running", kind: "boolean" },
    { name: "dayColor", kind: "color" },
    { name: "twilightColor", kind: "color" },
    { name: "nightColor", kind: "color" },
  ];

  /** Seconds for one whole day and night. */
  dayLength = 240;
  /** Time passes (turn off to hold the sky still). */
  running = true;
  /** Which day it is, starting at 1. */
  day = 1;
  readonly sunrise = new Signal<[]>();
  readonly sunset = new Signal<[]>();
  readonly newDay = new Signal<[day: number]>();
  private _time = 0.35;
  private _day = "#ffffff";
  private _twilight = "#e39a7a";
  private _night = "#28305a";

  constructor() {
    super();
    this.recolor();
  }

  get time(): number {
    return this._time;
  }
  /** 0 = midnight, 0.25 = 6 am, 0.5 = noon, 0.75 = 6 pm. */
  set time(t: number) {
    const v = Number(t);
    this._time = Number.isFinite(v) ? ((v % 1) + 1) % 1 : 0;
    this.recolor();
  }
  get dayColor(): string {
    return this._day;
  }
  set dayColor(c: string) {
    this._day = c;
    this.recolor();
  }
  get twilightColor(): string {
    return this._twilight;
  }
  set twilightColor(c: string) {
    this._twilight = c;
    this.recolor();
  }
  get nightColor(): string {
    return this._night;
  }
  set nightColor(c: string) {
    this._night = c;
    this.recolor();
  }

  /** 0 to 24. */
  get hour(): number {
    return this._time * 24;
  }
  get isNight(): boolean {
    return this.hour < SUNRISE || this.hour >= SUNSET;
  }

  private recolor() {
    const h = this.hour;
    const n = this._night, tw = this._twilight, d = this._day;
    if (h < 5 || h >= 19) this.color = n;
    else if (h < 6) this.color = mix(n, tw, h - 5);
    else if (h < 7) this.color = mix(tw, d, h - 6);
    else if (h < 17) this.color = d;
    else if (h < 18) this.color = mix(d, tw, h - 17);
    else this.color = mix(tw, n, h - 18);
  }

  override _engineProcess(delta: number): void {
    if (!this.running || !(this.dayLength > 0)) return;
    const before = this.hour;
    let t = this._time + delta / this.dayLength;
    const wrapped = t >= 1;
    t %= 1;
    this._time = t;
    this.recolor();
    const after = this.hour;
    const crossed = (mark: number) => (wrapped ? before < mark || after >= mark : before < mark && after >= mark);
    if (crossed(SUNRISE)) this.sunrise.emit();
    if (crossed(SUNSET)) this.sunset.emit();
    if (wrapped) {
      this.day++;
      this.newDay.emit(this.day);
    }
  }
}
