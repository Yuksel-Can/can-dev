import { SnowBank, clamp } from './snow-bank';
import type { Ball, Flake, Grain, Prop, PropKind, Rect, SnowEvent, Snowman } from './snow-types';

/** Yerçekimi (px/s²). */
const GRAVITY = 1700;
/** Sabit fizik adımı. Kare hızı değişse de top aynı yere düşer. */
const STEP = 1 / 120;
/** Gevşek kar sıkışınca alanının bu kadarına iner. */
const PACK = 0.8;
/** Üst üste topların birbirine gömülme payı (1 = yalnızca değerler). */
const STACK_GAP = 0.84;
/** Kardan adamın eklemlerindeki yayın sertliği (rad/s) ve sönümü. */
const JOINT = 26;
const JOINT_DAMPING = 0.26;
/** Aynı anda sahnede durabilecek en çok top. */
const MAX_BALLS = 24;
const MAX_GRAINS = 700;

/** `buildSnowman` sırasında tek bir topun yolu ve zamanlaması (saniye). */
interface BuildPart {
  r: number;
  from: number;
  stop: number;
  start: number;
  rolled: number;
  landed: number;
  ball: Ball | null;
}

interface Build {
  x: number;
  clock: number;
  parts: BuildPart[];
}

const random = (min: number, max: number): number => min + Math.random() * (max - min);
const areaOf = (r: number): number => (Math.PI * r * r) / PACK;

/* ------------------------------------------------------------------- dünya */

/**
 * Kar fiziğinin tamamı. Ne Angular'ı ne de DOM'u bilir: barın yerini `placeBar` ile
 * öğrenir, `step` ile ilerler, durumunu `SnowPainter` okuyup çizer.
 */
export class SnowWorld {
  /** Yağış şiddeti (0–1). */
  snowfall = 0.5;
  /** Rüzgâr (−1 sola, 1 sağa). */
  wind = 0;
  /** Barın üstünde yağışla birikebilecek en çok kar (px). */
  maxDepth = 34;
  /** Sayfanın altında da kar tutsun mu? */
  hasFloor = true;
  floorDepth = 36;
  onEvent: (event: SnowEvent) => void = () => {};

  width = 0;
  height = 0;
  time = 0;
  bar: Rect = { x: 0, y: 0, width: 0, height: 0, radius: 0 };
  /** Sarsılan barın dikey kayması (px); bileşen bunu `transform` olarak uygular. */
  barOffset = 0;

  readonly ledge = new SnowBank(random(0, 100));
  readonly floor = new SnowBank(random(0, 100));
  readonly flakes: Flake[] = [];
  grains: Grain[] = [];
  balls: Ball[] = [];
  snowmen: Snowman[] = [];
  props: Prop[] = [];
  /** Tutulan top bırakılırsa oturacağı yer. */
  dropSpot: { x: number; y: number; r: number } | null = null;

  private ready = false;
  private clock = 0;
  private barVelocity = 0;
  private windSpeed = 0;
  private meltLeft = 0;
  private flowing = false;
  private spillLeft = 0;
  private spillRight = 0;
  private builds: Build[] = [];
  private gaze = { x: 0, y: 0, until: 0 };
  private hold: {
    ball: Ball;
    x: number;
    y: number;
    dx: number;
    dy: number;
    vx: number;
    vy: number;
    at: number;
  } | null = null;

  get holding(): boolean {
    return this.hold !== null;
  }

  get melting(): boolean {
    return this.meltLeft > 0;
  }

  /** Bundan büyüyen kar topu kendi ağırlığını taşıyamaz. */
  get maxBall(): number {
    return clamp(this.bar.width * 0.075, 30, 54);
  }

  /* ---------------------------------------------------------- yerleşim */

  resize(width: number, height: number): void {
    const dy = height - this.height;
    if (this.height > 0 && dy !== 0) this.carry(this.floor, 0, dy);
    this.width = width;
    this.height = height;
    // Kenarlar ekranın dışında kalsın ki kar sayfanın iki yanında incelmesin.
    this.floor.place(-60, height + 10, width + 120);
  }

  /** Barın yeri. İlk çağrıda `initialDepth` kadar hazır kar serilir. */
  placeBar(rect: Rect, initialDepth = 0): void {
    const radius = Math.min(rect.radius, rect.height / 2);
    const dx = rect.x - this.bar.x;
    const top = rect.y - this.bar.y;
    const bottom = top + rect.height - this.bar.height;

    if (this.ready && (dx !== 0 || top !== 0)) {
      if (Math.abs(top - bottom) < 0.5) {
        // Bar bütünüyle taşındı (kaydırma, pencere boyutu): üstündekiler de gelir.
        this.carry(this.ledge, dx, top);
      } else if (top < 0) {
        // Yazı uzadı, bar yukarı büyüdü: üstündekiler kalkar ve hafifçe zıplar.
        this.carry(this.ledge, dx, top);
        for (const ball of this.balls) {
          if (ball.bank === this.ledge) ball.vy -= Math.min(240, -top * 6);
        }
      }
      // Bar kısaldıysa taşımayız; toplar yeni yüzeye kendi düşer.
    }

    this.bar = { ...rect, radius };
    this.ledge.place(rect.x, rect.y + this.barOffset, rect.width, radius);

    if (!this.ready) {
      this.ready = true;
      for (let i = 0; i < 60 && initialDepth > 0; i++) {
        this.ledge.grow(initialDepth / 14, initialDepth * 1.3);
        this.floor.grow(initialDepth / 14, initialDepth + 10);
      }
      for (let i = 0; i < 60; i++) this.ledge.settle();
    }
  }

  private carry(bank: SnowBank, dx: number, dy: number): void {
    const riders = new Set<Ball>();
    for (const ball of this.balls) {
      if (ball.bank !== bank && !(ball.scripted && bank === this.ledge)) continue;
      riders.add(ball);
      for (const other of ball.man?.balls ?? []) riders.add(other);
    }
    for (const ball of riders) {
      ball.x += dx;
      ball.y += dy;
      for (const point of ball.man?.balls[0] === ball ? ball.man.scarf : []) {
        point.x += dx;
        point.ox += dx;
        point.y += dy;
        point.oy += dy;
      }
    }
    if (bank === this.ledge) {
      for (const build of this.builds) {
        build.x += dx;
        for (const part of build.parts) {
          part.from += dx;
          part.stop += dx;
        }
      }
    }
  }

  /* ------------------------------------------------------------- imleç */

  /** İmlecin altında tutulabilecek ne var? */
  hitTest(x: number, y: number, reach = 0): 'ball' | 'snow' | null {
    if (this.ballAt(x, y, reach)) return 'ball';
    return this.bankAt(x, y, reach) ? 'snow' : null;
  }

  /** Topu tutar; imleç karın üstündeyse bir avuç kardan yeni top yapar. */
  grab(x: number, y: number, reach = 0): boolean {
    let ball = this.ballAt(x, y, reach);
    let fresh = false;
    if (!ball) {
      const bank = this.bankAt(x, y, reach);
      if (!bank) return false;
      const area = bank.scoop(x, 15, 190);
      if (area < 40) {
        bank.deposit(x, area, 6);
        return false;
      }
      ball = this.addBall(x, bank.surfaceY(x) - 3, Math.sqrt((area * PACK) / Math.PI));
      ball.bank = bank;
      fresh = true;
    }
    this.cancelBuildOf(ball);
    ball.held = true;
    this.hold = {
      ball,
      x,
      y,
      dx: fresh ? 0 : ball.x - x,
      dy: fresh ? 0 : ball.y - y,
      vx: 0,
      vy: 0,
      at: this.time,
    };
    return true;
  }

  drag(x: number, y: number, vx: number, vy: number): void {
    if (!this.hold) return;
    Object.assign(this.hold, { x, y, vx, vy, at: this.time });
    this.lookAt(x, y);
  }

  /** Bırakılan top ya başka bir topun üstüne oturur ya da imlecin hızıyla fırlar. */
  release(): void {
    const hold = this.hold;
    if (!hold) return;
    const { ball } = hold;
    this.hold = null;
    this.dropSpot = null;
    ball.held = false;

    const low = this.seatFor(ball);
    if (low && Math.hypot(ball.vx, ball.vy) < 900) {
      this.join(low, ball);
      return;
    }
    if (this.time - hold.at < 0.08) {
      ball.vx = clamp(hold.vx * 0.95, -2400, 2400);
      ball.vy = clamp(hold.vy * 0.95, -2400, 2400);
    }
  }

  /** İmlecin yarattığı esinti: yakındaki taneleri savurur, kara değerse tozutur. */
  stir(x: number, y: number, vx: number, vy: number): void {
    const speed = Math.hypot(vx, vy);
    if (speed < 40) return;
    for (const flake of this.flakes) {
      const near = 1 - Math.hypot(flake.x - x, flake.y - y) / 120;
      if (near <= 0) continue;
      flake.vx += clamp(vx, -1400, 1400) * near * 0.1 * (0.4 + flake.depth);
      flake.vy += clamp(vy, -1400, 1400) * near * 0.07 * (0.4 + flake.depth);
    }
    const bank = speed > 450 ? this.bankAt(x, y, 0) : null;
    const area = bank?.scoop(x, 9, Math.min(46, speed * 0.02)) ?? 0;
    if (bank && area > 6) {
      this.spray(x, bank.surfaceY(x) - 2, area, 3, () => [
        clamp(vx, -900, 900) * random(0.15, 0.4),
        -random(60, 200),
      ]);
    }
  }

  /** Kardan adamların bakacağı nokta. */
  lookAt(x: number, y: number): void {
    this.gaze = { x, y, until: this.time + 3 };
  }

  /* ----------------------------------------------------------- eylemler */

  /** Barı silkeler: kar kabarır, örtü kenarlardan akar, üstündekiler zıplar. */
  shake(power = 1): void {
    this.barVelocity -= 430 * power;
    this.ledge.agitation = Math.max(this.ledge.agitation, power);
    const { x, width } = this.ledge;
    const count = Math.round((width / 13) * power);
    for (let i = 0; i < count; i++) {
      const px = x + random(0.02, 0.98) * width;
      const depth = this.ledge.depthAt(px);
      const area = this.ledge.scoop(px, 12, depth * 7 * power);
      if (area < 10) continue;
      const front = Math.random() < 0.55 * power; // önden dökülen kar bara geri konmaz
      this.spray(
        px,
        this.ledge.surfaceY(px) - 2,
        area,
        2,
        () => [random(-170, 170) * power, -random(150, 520) * Math.sqrt(power)],
        front,
      );
    }
    for (const ball of this.balls) {
      if (ball.bank !== this.ledge || ball.held) continue;
      ball.vy -= random(200, 330) * power;
      ball.vx += random(-110, 110) * power;
    }
  }

  /** Tuşa basıldıkça bar titrer, yazılan yerin üstündeki kar tozar. */
  tremor(x: number): void {
    this.barVelocity -= 28;
    this.ledge.agitation = Math.max(this.ledge.agitation, 0.12);
    const area = this.ledge.scoop(x, 7, 12);
    if (area > 5) {
      this.spray(x, this.ledge.surfaceY(x) - 1, area, 2, () => [random(-45, 45), -random(70, 150)]);
    }
  }

  /** Kardan adamlar kollarını sallar. */
  cheer(): void {
    for (const man of this.snowmen) man.cheer = 1;
  }

  melt(): void {
    this.meltLeft = 3.6;
    this.builds = [];
    for (const ball of this.balls) ball.scripted = false;
  }

  /** Ekranın kenarından bir kar topu atar: varsa kardan adama, yoksa bara. */
  throwSnowball(): void {
    const target = this.snowmen.length
      ? this.snowmen[Math.floor(Math.random() * this.snowmen.length)].balls.at(-1)!
      : null;
    const tx = target ? target.x : this.bar.x + random(0.2, 0.8) * this.bar.width;
    const ty = target ? target.y : this.ledge.surfaceY(tx);
    const fromLeft = tx > this.width / 2 ? Math.random() < 0.75 : Math.random() < 0.25;
    const r = random(10, 14);
    const x = fromLeft ? -r * 2 : this.width + r * 2;
    const y = Math.min(this.height * 0.8, this.bar.y + random(0, 140));
    const flight = random(0.62, 0.8);

    const ball = this.addBall(x, y, r);
    ball.vx = (tx - x) / flight + random(-14, 14);
    ball.vy = (ty - y) / flight - (GRAVITY * flight) / 2;
    ball.spin = fromLeft ? 9 : -9;
    ball.entering = true;
    ball.fragile = true;
  }

  /**
   * Üç topu bardaki kardan yuvarlayıp üst üste koyar. Toplar gerçek fizikle duran
   * birer top olarak teslim edilir. Barda yer yoksa `false` döner.
   */
  buildSnowman(): boolean {
    const big = clamp(this.bar.width * 0.043, 17, 31) * random(0.94, 1.05);
    const spot = this.findSpot(big);
    if (!spot || this.melting) return false;

    const { x, left, right } = spot;
    const radii = [big, big * 0.77, big * 0.6];
    const hop = big * 2.2 + 24;
    const long = x - left > right - x ? -1 : 1;
    const short = (long < 0 ? right - x : x - left) > hop + big ? -long : long;
    const path = (side: number) =>
      x + side * clamp((side < 0 ? x - left : right - x) - big, hop, 210);

    this.builds.push({
      x,
      clock: 0,
      parts: [
        {
          r: radii[0],
          from: path(long),
          stop: x,
          start: 0,
          rolled: 1.05,
          landed: 1.95,
          ball: null,
        },
        {
          r: radii[1],
          from: path(short),
          stop: x + short * (radii[0] + radii[1] + 8),
          start: 0.7,
          rolled: 1.55,
          landed: 1.95,
          ball: null,
        },
        {
          r: radii[2],
          from: path(long),
          stop: x + long * (radii[0] + radii[2] + 10),
          start: 1.45,
          rolled: 2.3,
          landed: 2.76,
          ball: null,
        },
      ],
    });
    return true;
  }

  /* ------------------------------------------------------------- zaman */

  /** Dünyayı `dt` saniye ilerletir. Kıpırdayan bir şey kalmadıysa `false` döner. */
  step(dt: number): boolean {
    this.clock = Math.min(this.clock + dt, STEP * 8);
    while (this.clock >= STEP) {
      this.tick(STEP);
      this.clock -= STEP;
    }
    this.moveFlakes(dt);
    return this.busy();
  }

  private tick(h: number): void {
    this.time += h;

    const gust = Math.sin(this.time * 0.37) + 0.6 * Math.sin(this.time * 0.91 + 1.7);
    this.windSpeed = this.wind * 270 * (1 + 0.22 * gust) + gust * 9;

    this.moveBar(h);
    this.settleBanks(h);
    if (this.meltLeft > 0) this.meltTick(h);
    this.runBuilds(h);

    for (const ball of this.balls) if (!ball.scripted && !ball.gone) this.moveBall(ball, h);
    this.bindSnowmen(h);
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) this.collide(this.balls[i], this.balls[j]);
    }
    if (this.hold) this.findDropSpot(this.hold.ball);

    this.moveGrains(h);
    this.moveProps(h);
    if (this.balls.some((ball) => ball.gone)) this.balls = this.balls.filter((b) => !b.gone);
  }

  private busy(): boolean {
    return (
      this.flakes.length > 0 ||
      this.snowfall > 0 ||
      this.meltLeft > 0 ||
      this.flowing ||
      this.hold !== null ||
      this.builds.length > 0 ||
      this.grains.length > 0 ||
      this.props.length > 0 ||
      this.snowmen.length > 0 ||
      this.barOffset !== 0 ||
      this.balls.some((ball) => Math.hypot(ball.vx, ball.vy) > 3)
    );
  }

  /** Bar bir yayın üstünde durur; `shake` ve `tremor` ona hız verir. */
  private moveBar(h: number): void {
    const stiffness = 34;
    this.barVelocity +=
      (-stiffness * stiffness * this.barOffset - 0.42 * stiffness * this.barVelocity) * h;
    this.barOffset += this.barVelocity * h;
    if (Math.abs(this.barOffset) < 0.03 && Math.abs(this.barVelocity) < 1) {
      this.barOffset = 0;
      this.barVelocity = 0;
    }
    this.ledge.y = this.bar.y + this.barOffset;
  }

  private settleBanks(h: number): void {
    // Dar ekranda aynı derinlik barı boğar; örtü bar genişliğiyle orantılı incelir.
    this.ledge.limit = this.maxDepth * clamp(this.bar.width / 640, 0.6, 1);
    this.floor.limit = this.floorDepth;
    if (this.snowfall > 0 && !this.melting) {
      const rate = this.snowfall * 1.5 * h;
      this.ledge.grow(rate);
      if (this.hasFloor) this.floor.grow(rate * 0.6);
    }
    const ledge = this.ledge.settle();
    const floor = this.hasFloor && this.floor.settle();
    this.flowing = ledge || floor;

    const { x, width } = this.ledge;
    this.spillLeft = this.pour(this.spillLeft + this.ledge.spillLeft, x + 3, -1);
    this.spillRight = this.pour(this.spillRight + this.ledge.spillRight, x + width - 3, 1);
    this.ledge.agitation *= Math.exp(-h * 2.4);
  }

  /** Kenardan taşan kar bir avuç olunca aşağı dökülür; kalan bir sonraki adıma devreder. */
  private pour(area: number, x: number, side: number): number {
    if (area < 16) return area;
    this.spray(
      x,
      this.ledge.y + this.bar.radius * 0.5,
      area,
      1,
      () => [side * random(0, 60), random(0, 60)],
    );
    return 0;
  }

  private meltTick(h: number): void {
    this.meltLeft -= h;
    this.ledge.melt(20 * h);
    this.floor.melt(13 * h);

    if (Math.random() < h * 70) {
      const x = this.bar.x + random(0.03, 0.97) * this.bar.width;
      if (this.ledge.depthAt(x) > 1.5) {
        this.addGrain({
          x,
          y: this.bar.y + 7,
          vx: 0,
          vy: random(10, 60),
          r: random(1.2, 2.1),
          area: 0,
          drip: true,
          front: true,
        });
      }
    }

    for (const ball of this.balls) ball.r -= (ball.r * 0.42 + 3) * h;
    for (const man of [...this.snowmen]) {
      if (man.balls.at(-1)!.r < man.size * 0.6) this.disband(man);
    }
    for (const ball of this.balls) if (ball.r < 6) this.discard(ball);
    if (this.meltLeft <= 0) {
      this.meltLeft = 0;
      this.onEvent('melted');
    }
  }

  /* ------------------------------------------------------------- toplar */

  private addBall(x: number, y: number, r: number): Ball {
    const ball: Ball = {
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      angle: random(0, Math.PI * 2),
      spin: 0,
      seed: random(0, 1000),
      held: false,
      scripted: false,
      entering: false,
      fragile: false,
      bank: null,
      man: null,
      gone: false,
    };
    this.balls.push(ball);
    if (this.balls.length > MAX_BALLS) {
      const oldest = this.balls.find((b) => !b.man && !b.held && !b.scripted && b !== ball);
      if (oldest) this.burst(oldest, 0, -1);
    }
    return ball;
  }

  private moveBall(ball: Ball, h: number): void {
    if (ball.held && this.hold) {
      let ty = this.hold.y + this.hold.dy;
      for (const bank of this.banks()) {
        // Kara değen top yüzeye yapışır ve sürüklendikçe yuvarlanır. İmleç belirgin
        // biçimde yukarı kalkınca top da havalanır.
        const limit = this.support(ball, bank);
        const lift = ball.bank === bank && !ball.man ? 16 + ball.r * 0.6 : 0;
        if (ball.y - limit < ball.r + 14 && ty > limit - lift) ty = limit + 2;
      }
      const pull = 34 - ball.r * 0.28; // büyük top ağır gelir
      ball.vx += ((this.hold.x + this.hold.dx - ball.x) * pull * pull - 2 * pull * ball.vx) * h;
      ball.vy += ((ty - ball.y) * pull * pull - 2 * pull * ball.vy) * h;
      ball.vx = clamp(ball.vx, -2600, 2600);
      ball.vy = clamp(ball.vy, -2600, 2600);
    } else {
      ball.vy += GRAVITY * h;
      ball.vx += (this.windSpeed * 0.12 - ball.vx * 0.1) * h;
    }

    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.angle += ball.spin * h;
    ball.bank = null;

    this.touchBank(ball, this.ledge, this.barVelocity, h);
    if (this.hasFloor && !ball.gone) this.touchBank(ball, this.floor, 0, h);
    if (!ball.gone) this.touchBar(ball);
    if (!ball.gone) this.touchWalls(ball);
    if (ball.y > this.height + ball.r * 3) this.discard(ball);
  }

  private banks(): SnowBank[] {
    return this.hasFloor ? [this.ledge, this.floor] : [this.ledge];
  }

  /** Topun merkezi bu yüzeyde en fazla nereye inebilir? Top kara biraz gömülür. */
  private support(ball: Ball, bank: SnowBank): number {
    let limit = Infinity;
    for (let k = -4; k <= 4; k++) {
      const dx = (k / 4) * ball.r * 0.86;
      const surface = bank.surfaceY(ball.x + dx);
      if (surface === Infinity) continue;
      const sink = Math.min(bank.depthAt(ball.x + dx) * 0.5, 2 + ball.r * 0.2);
      limit = Math.min(limit, surface + sink - Math.sqrt(ball.r ** 2 - dx * dx));
    }
    return limit;
  }

  private touchBank(ball: Ball, bank: SnowBank, bankVelocity: number, h: number): void {
    const sunk = ball.y - this.support(ball, bank);
    if (!(sunk > 0) || sunk > ball.r + 14) return;

    const slope = bank.slope(ball.x, Math.max(5, ball.r * 0.6));
    const length = Math.hypot(slope, 1);
    const nx = slope / length;
    const ny = -1 / length;
    const vy = ball.vy - bankVelocity;
    const impact = -(ball.vx * nx + vy * ny);

    if (impact > this.toughness(ball) && !ball.held && !ball.man) {
      const crater = bank.scoop(ball.x, ball.r * 1.2, areaOf(ball.r) * 0.3);
      this.burst(ball, nx, ny, crater);
      return;
    }

    ball.y -= Math.min(sunk, 9);
    ball.bank = bank;
    if (impact > 0) {
      const bounce = impact > 150 && !ball.held ? 1.16 : 1;
      ball.vx += nx * impact * bounce;
      ball.vy += ny * impact * bounce;
      if (impact > 220 && !ball.held) {
        const area = bank.scoop(ball.x, ball.r * 1.3, Math.min(90, impact * 0.12));
        this.spray(ball.x, ball.y + ball.r * 0.8, area, 6, () => [
          random(-1, 1) * (60 + impact * 0.22),
          -random(20, 60 + impact * 0.18),
        ]);
      }
    }

    // Yüzey boyunca: yuvarlanma, sürtünme ve kar toplama.
    const tx = -ny;
    const ty = nx;
    const along = ball.vx * tx + (ball.vy - bankVelocity) * ty;
    const depth = bank.depthAt(ball.x);
    let kept = along;
    if (!ball.held) {
      kept *= Math.exp(-(ball.man ? 11 : 1.3 + depth * 0.03) * h);
      const [grip, hold] = ball.man ? [40, 0.8] : [14, 0.24];
      if (Math.abs(kept) < grip && Math.abs(slope) < hold) kept = 0;
    }
    ball.vx += (kept - along) * tx;
    ball.vy += (kept - along) * ty;
    ball.spin = ball.man ? 0 : ball.spin + (kept / ball.r - ball.spin) * Math.min(1, 22 * h);

    const travelled = Math.abs(kept) * h;
    if (!ball.man && travelled > 0.01 && depth > 0.5) {
      const layer = depth * (ball.held ? 0.5 : 0.13);
      this.fatten(ball, bank.scoop(ball.x, Math.max(7, ball.r * 0.62), travelled * layer));
    }
  }

  /** Barın gövdesine yandan ya da alttan çarpan topu dışarı iter. */
  private touchBar(ball: Ball): void {
    const { x, width, height, radius } = this.bar;
    const y = this.ledge.y;
    const cx = clamp(ball.x, x + radius, x + width - radius);
    const cy = clamp(ball.y, y + radius, y + height - radius);
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const distance = Math.hypot(dx, dy);
    const depth = ball.r + radius - distance;
    if (depth <= 0) return;

    const nx = distance > 0.01 ? dx / distance : 0;
    const ny = distance > 0.01 ? dy / distance : -1;
    const impact = -(ball.vx * nx + (ball.vy - this.barVelocity) * ny);
    if (impact > this.toughness(ball) * 0.8 && !ball.held && !ball.man) {
      this.burst(ball, nx, ny);
      return;
    }
    ball.x += nx * Math.min(depth, 12);
    ball.y += ny * Math.min(depth, 12);
    if (impact > 0) {
      ball.vx += nx * impact * 1.2;
      ball.vy += ny * impact * 1.2;
    }
  }

  private touchWalls(ball: Ball): void {
    const outside = ball.x < ball.r ? 1 : ball.x > this.width - ball.r ? -1 : 0;
    if (ball.entering) {
      if (!outside) ball.entering = false;
      return;
    }
    if (!outside) return;
    const impact = -ball.vx * outside;
    ball.x = outside > 0 ? ball.r : this.width - ball.r;
    if (impact <= 0) return;
    if (impact > this.toughness(ball) * 0.8 && !ball.held && !ball.man) {
      this.burst(ball, outside, 0);
    } else {
      ball.vx = impact * 0.3 * outside;
    }
  }

  /** Topun dağılmadan dayanabildiği çarpma hızı (px/s). Büyük top daha kırılgandır. */
  private toughness(ball: Ball): number {
    return (1300 - ball.r * 9) * (ball.fragile ? 0.5 : 1);
  }

  private fatten(ball: Ball, area: number): void {
    ball.r = Math.sqrt(ball.r ** 2 + (area * PACK) / Math.PI);
    if (ball.r <= this.maxBall) return;

    // Çok büyüdü: karının yarısı olduğu yere çöker, kalanı saçılır.
    const half = areaOf(ball.r) / 2;
    (ball.bank ?? this.ledge).deposit(ball.x, half, ball.r * 0.7);
    this.burst(ball, 0, -1, -half);
    this.onEvent('collapsed');
  }

  private collide(a: Ball, b: Ball): void {
    if (a.gone || b.gone || a.scripted || b.scripted || (a.man && a.man === b.man)) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const reach = a.r + b.r;
    if (dx * dx + dy * dy >= reach * reach) return;

    // Tutulan top oturabileceği bir topun üstündeyse itmez; bırakınca oturur.
    if (a.held && this.fits(b, a)) return;
    if (b.held && this.fits(a, b)) return;

    const distance = Math.hypot(dx, dy) || 1;
    const nx = dx / distance;
    const ny = dy / distance;
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;

    if (approach < 700 && !a.held && !b.held && !a.fragile && !b.fragile) {
      const [top, low] = a.y < b.y ? [a, b] : [b, a];
      if ((low.bank || low.man) && this.fits(low, top)) {
        this.join(low, top);
        return;
      }
    }

    const wa = a.held ? 0 : 1 / a.r ** 2;
    const wb = b.held ? 0 : 1 / b.r ** 2;
    if (wa + wb === 0) return;
    const push = ((reach - distance) * 0.7) / (wa + wb);
    a.x -= nx * push * wa;
    a.y -= ny * push * wa;
    b.x += nx * push * wb;
    b.y += ny * push * wb;
    if (approach <= 0) return;

    const impulse = (approach * 1.12) / (wa + wb);
    a.vx -= nx * impulse * wa;
    a.vy -= ny * impulse * wa;
    b.vx += nx * impulse * wb;
    b.vy += ny * impulse * wb;
    this.startle(a, impulse * wa);
    this.startle(b, impulse * wb);

    const weak = a.r < b.r ? a : b;
    if (approach > (weak.fragile ? 380 : 720) && !weak.man && !weak.held) {
      const away = weak === a ? -1 : 1;
      this.burst(weak, nx * away, ny * away);
    }
  }

  /**
   * Topu çarptığı yüzeyin normaline (`nx`, `ny`) göre saçar. Parçalar kondukları yere
   * topun karını geri verir; `extra` buna eklenen ya da bundan düşülen kardır (px²).
   */
  private burst(ball: Ball, nx: number, ny: number, extra = 0): void {
    ball.gone = true;
    if (this.hold?.ball === ball) {
      this.hold = null;
      this.dropSpot = null;
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    const into = ball.vx * nx + ball.vy * ny;
    const vx = (ball.vx - 1.5 * into * nx) * 0.36;
    const vy = (ball.vy - 1.5 * into * ny) * 0.36;
    const count = clamp(Math.round(ball.r * 0.95), 9, 36);
    const area = Math.max(0, areaOf(ball.r) + extra) / count;
    for (let i = 0; i < count; i++) {
      const angle = random(0, Math.PI * 2);
      const kick = random(20, 90 + speed * 0.24);
      const chunk = i < count * 0.35;
      this.addGrain({
        x: ball.x + Math.cos(angle) * ball.r * random(0, 0.8),
        y: ball.y + Math.sin(angle) * ball.r * random(0, 0.8),
        vx: vx + Math.cos(angle) * kick,
        vy: vy + Math.sin(angle) * kick - random(0, 110),
        r: chunk ? random(2, Math.max(3, ball.r * 0.24)) : random(0.9, 2.3),
        area,
        drip: false,
        front: false,
      });
    }
  }

  private discard(ball: Ball): void {
    if (this.hold?.ball === ball) this.hold = null;
    if (ball.man) this.disband(ball.man);
    ball.gone = true;
  }

  private ballAt(x: number, y: number, reach: number): Ball | null {
    let best: Ball | null = null;
    let bestGap = Infinity;
    for (const ball of this.balls) {
      const gap = Math.hypot(ball.x - x, ball.y - y) - ball.r;
      if (gap <= reach + 3 && gap < bestGap && !ball.entering) {
        best = ball;
        bestGap = gap;
      }
    }
    return best;
  }

  private bankAt(x: number, y: number, reach: number): SnowBank | null {
    for (const bank of this.banks()) {
      const depth = bank.depthAt(x);
      if (depth < 3) continue;
      const surface = bank.surfaceY(x);
      if (y >= surface - 4 - reach && y <= surface + depth + 6) return bank;
    }
    return null;
  }

  /* ------------------------------------------------------- kardan adam */

  /** `top`, verilen noktadayken `low` topunun üstüne oturabilir mi? */
  private fits(low: Ball, top: Ball, x = top.x, y = top.y): boolean {
    if (low === top || low.gone || low.held || this.melting) return false;
    if (low.scripted || top.scripted) return false;
    if (low.man && low.man.balls.at(-1) !== low) return false;
    if (top.man && top.man.balls[0] !== top) return false;
    const count = (low.man?.balls.length ?? 1) + (top.man?.balls.length ?? 1);
    if (count > 3 || low.r < 9 || top.r < 6 || top.r > low.r * 1.12) return false;
    return Math.abs(x - low.x) < low.r * 0.85 && low.y - y > low.r * 0.4;
  }

  /** Tutulan topun oturabileceği en yakın top; biraz uzaktan da yakalar. */
  private seatFor(top: Ball): Ball | null {
    let best: Ball | null = null;
    let bestGap = top.r * 0.9 + 14;
    for (const low of this.balls) {
      if (!low.bank && !low.man) continue;
      if (low.man && low.man === top.man) continue;
      const seat = low.y - (low.r + top.r) * STACK_GAP;
      const gap = Math.hypot(top.x - low.x, top.y - seat);
      if (gap < bestGap && this.fits(low, top, low.x, seat)) {
        best = low;
        bestGap = gap;
      }
    }
    return best;
  }

  private findDropSpot(ball: Ball): void {
    const low = this.seatFor(ball);
    this.dropSpot = low ? { x: low.x, y: low.y - (low.r + ball.r) * STACK_GAP, r: ball.r } : null;
  }

  private join(low: Ball, top: Ball, quiet = false): void {
    const man = low.man ?? this.addSnowman([low]);
    const added = top.man ? top.man.balls : [top];
    if (top.man) this.snowmen = this.snowmen.filter((other) => other !== top.man);
    for (const ball of added) {
      ball.man = man;
      ball.spin = 0;
      ball.fragile = false;
      man.balls.push(ball);
    }
    man.size = man.balls.at(-1)!.r;
    man.age = quiet ? -9 : 0; // `quiet`: üçüncü top yolda, giyinmek için onu bekle
    man.hatAt = man.balls.length > 2 ? this.time + 0.8 : Infinity;
    man.scarf = [];
    if (!quiet) this.onEvent('snowman');
  }

  private addSnowman(balls: Ball[]): Snowman {
    const side = Math.random() < 0.5 ? -1 : 1;
    const man: Snowman = {
      balls,
      size: balls.at(-1)!.r,
      age: 0,
      hatAt: Infinity,
      lookX: 0,
      lookY: 0,
      blink: 2,
      cheer: 0,
      side,
      knot: side,
      scarf: [],
    };
    for (const ball of balls) ball.man = man;
    this.snowmen.push(man);
    return man;
  }

  /** Topları yayla bir arada tutar; çok açılan eklem kopar. */
  private bindSnowmen(h: number): void {
    for (const man of [...this.snowmen]) {
      man.age += h;
      man.cheer = Math.max(0, man.cheer - h / 1.9);
      man.blink -= h;
      if (man.blink < -0.12) man.blink = random(1.6, 4.6);

      const [base] = man.balls;
      let ux = base.bank ? base.bank.slope(base.x, base.r) * 0.3 : 0;
      let uy = -1;
      for (let k = 1; k < man.balls.length; k++) {
        const low = man.balls[k - 1];
        const ball = man.balls[k];
        const gap = (low.r + ball.r) * STACK_GAP;
        const dx = low.x + ux * gap - ball.x;
        const dy = low.y + uy * gap - ball.y;
        if (!ball.held) {
          // Eklem yayı yerçekimini de taşır, yoksa üstteki top yavaş yavaş çökerdi.
          const damping = 2 * JOINT_DAMPING * JOINT;
          ball.vx += (dx * JOINT * JOINT - (ball.vx - low.vx) * damping) * h;
          ball.vy += (dy * JOINT * JOINT - (ball.vy - low.vy) * damping - GRAVITY) * h;
        }
        const slack = ball.r * 0.62 + 6 + (man.age < 0.4 ? ball.r + 14 : 0);
        if (Math.hypot(dx, dy) > slack) {
          this.split(man, k);
          break;
        }
        const length = Math.hypot(ball.x - low.x, ball.y - low.y) || 1;
        ux = (ball.x - low.x) / length;
        uy = (ball.y - low.y) / length;
      }
      if (man.balls.length > 1) this.animate(man, h);
    }
  }

  private animate(man: Snowman, h: number): void {
    const head = man.balls.at(-1)!;
    const below = man.balls.at(-2)!;

    const watching = this.time < this.gaze.until;
    const aimX = watching ? clamp((this.gaze.x - head.x) / 130, -1, 1) : man.side * 0.5;
    const aimY = watching ? clamp((this.gaze.y - head.y) / 170, -1, 1) : 0.1;
    man.lookX += (aimX - man.lookX) * Math.min(1, 8 * h);
    man.lookY += (aimY - man.lookY) * Math.min(1, 8 * h);

    // Atkının ucu: rüzgârda savrulan küçük bir halat.
    const length = Math.hypot(head.x - below.x, head.y - below.y) || 1;
    const ux = (head.x - below.x) / length;
    const uy = (head.y - below.y) / length;
    const lee = Math.abs(this.windSpeed) > 45 ? Math.sign(this.windSpeed) : man.side;
    man.knot += (lee - man.knot) * Math.min(1, 2.5 * h);
    const rootX = head.x - ux * head.r * 0.8 - uy * man.knot * head.r * 0.52;
    const rootY = head.y - uy * head.r * 0.8 + ux * man.knot * head.r * 0.52;
    if (man.scarf.length === 0) {
      man.scarf = Array.from({ length: 5 }, (_, i) => {
        const y = rootY + i * head.r * 0.36;
        return { x: rootX, y, ox: rootX, oy: y };
      });
    }
    const rope = man.scarf;
    rope[0].x = rootX;
    rope[0].y = rootY;
    const flutter = this.windSpeed * 6 + Math.sin(this.time * 9) * Math.abs(this.windSpeed) * 1.6;
    for (let i = 1; i < rope.length; i++) {
      const point = rope[i];
      const vx = (point.x - point.ox) * 0.975;
      const vy = (point.y - point.oy) * 0.975;
      point.ox = point.x;
      point.oy = point.y;
      point.x += vx + flutter * h * h;
      point.y += vy + 950 * h * h;
    }
    const link = head.r * 0.36;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < rope.length; i++) {
        const a = rope[i - 1];
        const b = rope[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const fix = (Math.hypot(dx, dy) || 1) / link;
        b.x = a.x + dx / fix;
        b.y = a.y + dy / fix;
      }
    }
  }

  /** Başına gelen darbe bereyi düşürür, bere bir süre sonra geri gelir. */
  private startle(ball: Ball, kick: number): void {
    const man = ball.man;
    if (!man || kick < 90 || man.balls.at(-1) !== ball || this.time < man.hatAt + 0.3) return;
    man.hatAt = this.time + 3.5;
    this.addProp('hat', ball.x, ball.y - ball.r, man.size, ball.vx * 0.6, -random(180, 300));
  }

  /** Kardan adamı `k`. topun altından ayırır. */
  private split(man: Snowman, k: number): void {
    this.undress(man);
    const upper = man.balls.splice(k);
    for (const ball of upper) ball.man = null;
    if (upper.length > 1) this.addSnowman(upper).age = -1.2;
    if (man.balls.length > 1) {
      // Kalan iki top biraz sonra kendine yeni bir yüz bulur.
      man.age = -1.2;
      man.hatAt = Infinity;
      man.size = man.balls.at(-1)!.r;
      man.scarf = [];
    } else {
      this.disband(man);
    }
    this.onEvent('toppled');
  }

  private disband(man: Snowman): void {
    if (man.balls.length > 1) this.undress(man);
    for (const ball of man.balls) ball.man = null;
    this.snowmen = this.snowmen.filter((other) => other !== man);
  }

  private undress(man: Snowman): void {
    if (man.age < 0.6 || man.balls.length < 2) return;
    const { x, y, vx, vy } = man.balls.at(-1)!;
    const r = man.size;
    if (this.time > man.hatAt) this.addProp('hat', x, y - r, r, vx * 0.5, vy - 190);
    this.addProp('carrot', x + man.lookX * r, y, r, vx * 0.4 + man.lookX * 90, vy * 0.4 - 80);
    this.addProp('scarf', x, y + r * 0.8, r, vx * 0.3, vy * 0.3 - 50);
    for (const side of [-1, 1]) {
      this.addProp('twig', x + side * r * 1.4, y + r * 1.4, r, vx * 0.4 + side * 80, -120);
    }
  }

  private addProp(
    kind: PropKind,
    x: number,
    y: number,
    size: number,
    vx: number,
    vy: number,
  ): void {
    const spin = kind === 'scarf' ? 0 : random(-7, 7);
    this.props.push({ kind, x, y, vx, vy, angle: random(-0.3, 0.3), spin, size, life: 5 });
  }

  /* ------------------------------------------------- kendi kendine yapım */

  private findSpot(big: number): { x: number; left: number; right: number } | null {
    const inset = this.bar.width * 0.05;
    const edges = [
      { from: -Infinity, to: this.bar.x + inset },
      ...this.balls
        .filter((ball) => ball.y < this.bar.y + this.bar.height && ball.y > this.bar.y - 260)
        .map((ball) => ({ from: ball.x - ball.r - 6, to: ball.x + ball.r + 6 })),
      ...this.builds.map((build) => ({ from: build.x - big * 1.3, to: build.x + big * 1.3 })),
      { from: this.bar.x + this.bar.width - inset, to: Infinity },
    ].sort((a, b) => a.from - b.from);

    let best = { left: 0, right: 0 };
    let reach = -Infinity;
    for (const edge of edges) {
      if (edge.from - reach > best.right - best.left) best = { left: reach, right: edge.from };
      reach = Math.max(reach, edge.to);
    }
    const room = best.right - best.left;
    if (room < big * 5 + 24) return null;
    const lean = room > big * 9 ? (Math.random() < 0.5 ? 0.28 : 0.72) : 0.5;
    return { ...best, x: best.left + room * lean };
  }

  private runBuilds(h: number): void {
    for (const build of this.builds) {
      build.clock += h;
      build.parts.forEach((part, index) => this.runPart(build, part, index, h));
    }
    this.builds = this.builds.filter((build) => build.clock < build.parts[2].landed);
  }

  private runPart(build: Build, part: BuildPart, index: number, h: number): void {
    const { clock } = build;
    if (clock < part.start) return;
    if (!part.ball) {
      part.ball = this.addBall(part.from, this.ledge.surfaceY(part.from) - 3, 4);
      part.ball.scripted = true;
      part.ball.bank = this.ledge;
    }
    const ball = part.ball;
    if (ball.gone || !ball.scripted) return;

    if (clock < part.rolled) {
      const p = (clock - part.start) / (part.rolled - part.start);
      const eased = index === 0 ? 1 - (1 - p) ** 2 : p * p * (3 - 2 * p);
      const x = part.from + (part.stop - part.from) * eased;
      const r = 4 + (part.r - 4) * eased ** 0.75;
      // Barı çıplak bırakacak kadar kazımaz; eksik kalan kar gökten gelmiş sayılır.
      const layer = Math.abs(x - ball.x) * this.ledge.depthAt(x) * 0.5;
      this.ledge.scoop(x, Math.max(9, r * 0.7), Math.min(layer, areaOf(r) - areaOf(ball.r)));
      ball.angle += (x - ball.x) / r;
      ball.r = r;
      ball.x = x;
      ball.y = this.support(ball, this.ledge);
      return;
    }

    if (index === 0) {
      ball.y = this.support(ball, this.ledge); // ikinci top konana dek yerinde bekler
      return;
    }

    // Zıpla ve bir öncekinin üstüne kon.
    const low = build.parts[index - 1].ball!;
    const seated = !low.gone && !low.held && Math.abs(low.x - build.x) < build.parts[0].r * 0.7;
    const p = Math.min(1, (clock - part.rolled) / (part.landed - part.rolled));
    const y0 = this.ledge.surfaceY(part.stop) - part.r;
    const y1 = seated ? low.y - (low.r + part.r) * STACK_GAP : y0;
    const x1 = seated ? low.x : build.x;
    const x = part.stop + (x1 - part.stop) * p;
    ball.angle += (x - ball.x) / part.r;
    ball.x = x;
    ball.y = y0 + (y1 - y0) * p - (26 + index * 12) * 4 * p * (1 - p);
    if (p < 1) return;

    ball.scripted = false;
    low.scripted = false;
    ball.vx = Math.sign(x1 - part.stop) * 70;
    ball.vy = 230;
    if (seated && (!low.man || low.man.balls.at(-1) === low)) this.join(low, ball, index === 1);
    else this.dressNow(low);
  }

  /** Yapım sürerken toplardan biri alınırsa kalanı da serbest bırakılır. */
  private cancelBuildOf(ball: Ball): void {
    this.builds = this.builds.filter((build) => {
      if (!build.parts.some((part) => part.ball === ball)) return true;
      for (const part of build.parts) {
        if (!part.ball) continue;
        part.ball.scripted = false;
        this.dressNow(part.ball);
      }
      return false;
    });
  }

  /** Yapımı yarım kalan kardan adam üçüncü topu beklemeden giyinir. */
  private dressNow(ball: Ball): void {
    if (ball.man && ball.man.age < 0) ball.man.age = 0;
  }

  /* ------------------------------------------------- taneler ve eşyalar */

  private moveFlakes(dt: number): void {
    const { flakes } = this;
    const room = clamp((this.width * this.height) / 2200, 200, 620);
    const target = this.melting ? 0 : Math.round(this.snowfall ** 1.3 * room);
    // Açılışta gökyüzü dolu başlar; yağış sonradan artarsa yeni taneler yukarıdan gelir.
    const [top, bottom] = this.time < 0.5 ? [0, this.height] : [-this.height * 0.7, 0];
    while (flakes.length < target) flakes.push(this.newFlake(random(top, bottom)));

    const storm = 1 + Math.max(0, this.snowfall - 0.6) * 2;
    for (let i = flakes.length - 1; i >= 0; i--) {
      const flake = flakes[i];
      const sway = Math.sin(this.time * (0.7 + flake.depth) + flake.phase) * (9 + 11 * flake.depth);
      const ease = Math.min(1, dt * (1.1 + flake.depth));
      flake.vx += (this.windSpeed * (0.35 + 0.65 * flake.depth) + sway - flake.vx) * ease;
      flake.vy += ((26 + 92 * flake.depth) * storm - flake.vy) * ease;
      flake.x += flake.vx * dt;
      flake.y += flake.vy * dt;
      if (flake.x < -12) flake.x += this.width + 24;
      if (flake.x > this.width + 12) flake.x -= this.width + 24;

      if (!this.lands(flake, dt)) continue;
      if (flakes.length > target) flakes.splice(i, 1);
      else flakes[i] = this.newFlake(random(-50, -6));
    }
  }

  private newFlake(y: number): Flake {
    const depth = Math.random() ** 1.4;
    return {
      x: random(-10, this.width + 10),
      y,
      vx: this.windSpeed * 0.5,
      vy: 26 + 92 * depth,
      r: 0.9 + depth * 3.4,
      depth,
      phase: random(0, Math.PI * 2),
    };
  }

  /** Yakın taneler bara konar, uzaktakiler arkasından geçer. */
  private lands(flake: Flake, dt: number): boolean {
    if (flake.depth > 0.3) {
      const surface = this.ledge.surfaceY(flake.x);
      if (flake.y >= surface && flake.y < surface + 10 + flake.vy * dt) {
        this.ledge.catchFlake(flake.x, flake.r);
        return true;
      }
    }
    if (this.hasFloor && flake.y >= this.floor.surfaceY(flake.x)) {
      this.floor.catchFlake(flake.x, flake.r);
      return true;
    }
    return flake.y > this.height + 12;
  }

  private addGrain(grain: Grain): void {
    if (this.grains.length < MAX_GRAINS) this.grains.push(grain);
  }

  private spray(
    x: number,
    y: number,
    area: number,
    count: number,
    launch: () => [vx: number, vy: number],
    front = false,
  ): void {
    for (let i = 0; i < count; i++) {
      const [vx, vy] = launch();
      this.addGrain({
        x: x + random(-4, 4),
        y: y + random(-2, 2),
        vx,
        vy,
        r: random(0.9, 2.4),
        area: area / count,
        drip: false,
        front,
      });
    }
  }

  private moveGrains(h: number): void {
    let alive = 0;
    for (const grain of this.grains) {
      grain.vy += GRAVITY * (grain.drip ? 0.5 : 0.75) * h;
      if (!grain.drip) grain.vx += (this.windSpeed * 0.5 - grain.vx) * 0.9 * h;
      grain.x += grain.vx * h;
      grain.y += grain.vy * h;
      if (!this.settled(grain)) this.grains[alive++] = grain;
    }
    this.grains.length = alive;
  }

  private settled(grain: Grain): boolean {
    if (!grain.front && grain.vy > 0) {
      const surface = this.ledge.surfaceY(grain.x);
      if (grain.y >= surface && grain.y < Math.max(surface + 24, this.ledge.y + 10)) {
        this.ledge.deposit(grain.x, grain.area, 5 + Math.sqrt(grain.area) * 0.6);
        return true;
      }
    }
    if (this.hasFloor && grain.y >= this.floor.surfaceY(grain.x)) {
      // Barın uçlarından hep aynı yere dökülen kar saatler içinde dağ olmasın.
      const room = clamp(2 - this.floor.depthAt(grain.x) / this.floor.limit, 0, 1);
      this.floor.deposit(grain.x, grain.area * room, 7 + Math.sqrt(grain.area) * 0.7);
      return true;
    }
    return grain.y > this.height + 20 || grain.x < -80 || grain.x > this.width + 80;
  }

  private moveProps(h: number): void {
    for (const prop of this.props) {
      prop.life -= h;
      prop.vy += GRAVITY * 0.8 * h;
      prop.x += prop.vx * h;
      prop.y += prop.vy * h;
      prop.angle += prop.spin * h;
      const lift = prop.size * (prop.kind === 'hat' ? 0.3 : 0.14);
      for (const bank of this.banks()) {
        const sunk = prop.y + lift - bank.surfaceY(prop.x);
        if (!(sunk > 0) || sunk > 30 || prop.vy < 0) continue;
        prop.y -= sunk;
        prop.vy *= -0.28;
        prop.vx *= 0.6;
        prop.spin *= 0.5;
        if (Math.abs(prop.vy) < 40) prop.vy = 0;
      }
    }
    this.props = this.props.filter((prop) => prop.life > 0 && prop.y < this.height + 60);
  }
}
