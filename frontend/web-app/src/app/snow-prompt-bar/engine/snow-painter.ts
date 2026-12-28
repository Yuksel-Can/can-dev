import { SnowBank, clamp, hash } from './snow-bank';
import type { Ball, Prop, Snowman } from './snow-types';
import type { SnowWorld } from './snow-world';

/** Renkler bileşenin CSS değişkenlerinden gelir (`snow-prompt-bar.scss`). */
export interface SnowPalette {
  /** Yağan taneler. Beyaz sayfada görünsün diye açık temada mavimsidir. */
  flake: string;
  /** Karın ışık alan yüzü. */
  light: string;
  /** Karın gövdesi. */
  body: string;
  /** Karın gölgede kalan yüzü. */
  shade: string;
  /** Karın barın üstüne düşürdüğü gölge. */
  shadow: string;
  /** Beyaz zeminde karı belli eden ince kenar; koyu zeminde saydamdır. */
  edge: string;
  drip: string;
  knit: string;
  motif: string;
  coal: string;
  carrot: string;
  twig: string;
}

const TAU = Math.PI * 2;

/** Yerine oturmadan önce azıcık taşan belirme eğrisi (0 → 1). */
function pop(age: number, delay: number): number {
  const t = clamp((age - delay) / 0.34, 0, 1) - 1;
  return 1 + 2.7 * t ** 3 + 1.7 * t ** 2;
}

/** `SnowWorld`'ün o anki halini tuvale çizer. Fiziğe dokunmaz, yalnızca okur. */
export class SnowPainter {
  private palette!: SnowPalette;
  private sharpFlake!: HTMLCanvasElement;
  private softFlake!: HTMLCanvasElement;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    palette: SnowPalette,
  ) {
    this.use(palette);
  }

  use(palette: SnowPalette): void {
    this.palette = palette;
    this.sharpFlake = flakeSprite(palette.flake, 0.55);
    this.softFlake = flakeSprite(palette.flake, 0.12);
  }

  paint(world: SnowWorld, scale: number): void {
    const { ctx } = this;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, world.width, world.height);

    const banks = world.hasFloor ? [world.floor, world.ledge] : [world.ledge];

    this.flakes(world, 0, 0.45);
    this.lipShadow(world.ledge);
    for (const bank of banks) this.bank(bank, 0);

    for (const ball of world.balls) if (!ball.man) this.ball(ball);
    for (const man of world.snowmen) this.snowman(man, world.time);
    for (const prop of world.props) this.prop(prop);
    if (world.dropSpot) this.dropSpot(world.dropSpot);

    // Karın ön yüzü bir kez daha, biraz aşağıdan: toplar karın üstünde değil içinde durur.
    if (world.balls.length > 0) for (const bank of banks) this.bank(bank, 2.5);
    this.grains(world);
    this.flakes(world, 0.45, 1.01);
  }

  /* ---------------------------------------------------------- yağan kar */

  private flakes(world: SnowWorld, from: number, to: number): void {
    const { ctx } = this;
    const { x, width, height } = world.bar;
    const y = world.ledge.y;
    for (const flake of world.flakes) {
      if (flake.depth < from || flake.depth >= to) continue;
      // Barın içinden geçen taneler gizlenir, yazı okunur kalır.
      const inside = flake.x > x && flake.x < x + width && flake.y > y && flake.y < y + height;
      if (inside) continue;
      const near = flake.depth > 0.8;
      const size = flake.r * (near ? 3.1 : 2.5);
      ctx.globalAlpha = near ? 0.72 : 0.35 + flake.depth * 0.6;
      ctx.drawImage(
        near ? this.softFlake : this.sharpFlake,
        flake.x - size / 2,
        flake.y - size / 2,
        size,
        size,
      );
    }
    ctx.globalAlpha = 1;
  }

  private grains(world: SnowWorld): void {
    const { palette } = this;
    for (const { x, y, r, drip } of world.grains) {
      if (drip) {
        this.dot(palette.drip, x, y, r * 0.75, r * 1.7);
        continue;
      }
      this.dot(palette.edge, x, y, r + 0.6);
      this.dot(palette.body, x, y, r);
      if (r > 2.6) this.dot(palette.light, x - r * 0.2, y - r * 0.25, r * 0.7);
    }
  }

  private dot(color: string, x: number, y: number, rx: number, ry = rx): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  }

  /* ---------------------------------------------------------- kar örtüsü */

  private bank(bank: SnowBank, lower: number): void {
    const { ctx, palette } = this;
    for (const [from, to] of bank.runs()) {
      const shape = new Path2D();
      this.traceTop(shape, bank, from, to, lower);
      this.traceLip(shape, bank, from, to, 0);
      shape.closePath();
      if (lower === 0) {
        ctx.strokeStyle = palette.edge;
        ctx.lineWidth = 2;
        ctx.stroke(shape);
      }
      ctx.fillStyle = this.fill(bank, from, to);
      ctx.fill(shape);

      // Kenar boyunca üst üste binen saydam çizgiler: altta gölge, üstte ışık yumuşakça dağılır.
      ctx.save();
      ctx.clip(shape);
      const lip = new Path2D();
      this.traceLip(lip, bank, from, to, 0, true);
      this.soften(lip, palette.shade, [9, 6, 3], 0.32);
      const crest = new Path2D();
      this.traceTop(crest, bank, from, to, lower);
      this.soften(crest, palette.light, [16, 12, 8, 4], 0.45);
      ctx.restore();
    }
  }

  private soften(path: Path2D, color: string, widths: number[], alpha: number): void {
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    for (const width of widths) {
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
    ctx.globalAlpha = 1;
  }

  /** Sarkan karın barın yüzüne düşürdüğü yumuşak gölge. */
  private lipShadow(bank: SnowBank): void {
    const { ctx } = this;
    ctx.fillStyle = this.palette.shadow;
    for (const [from, to] of bank.runs()) {
      for (const offset of [1.5, 3, 4.5, 6, 7.5, 9]) {
        const shape = new Path2D();
        this.traceTop(shape, bank, from, to, Infinity);
        this.traceLip(shape, bank, from, to, offset);
        shape.closePath();
        ctx.fill(shape);
      }
    }
  }

  private fill(bank: SnowBank, from: number, to: number): CanvasGradient {
    let deepest = 0;
    for (let i = from; i <= to; i++) deepest = Math.max(deepest, bank.heights[i]);
    const gradient = this.ctx.createLinearGradient(0, bank.y - deepest, 0, bank.y + 10);
    gradient.addColorStop(0, this.palette.light);
    gradient.addColorStop(0.45, this.palette.body);
    gradient.addColorStop(1, this.palette.shade);
    return gradient;
  }

  /** Karın üst çizgisi; `lower` kadar aşağıdan geçirilebilir. */
  private traceTop(path: Path2D, bank: SnowBank, from: number, to: number, lower: number): void {
    const { heights: h, drops, cell } = bank;
    const px = (i: number) => bank.x + (i + 0.5) * cell;
    const py = (i: number) => {
      const depth = (h[Math.max(from, i - 1)] + 2 * h[i] + h[Math.min(to, i + 1)]) / 4;
      return bank.y + drops[i] - depth + Math.min(depth * 0.5, lower);
    };
    path.moveTo(px(from) - cell * 0.5, bank.y + drops[from]);
    for (let i = from; i < to; i++) {
      path.quadraticCurveTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2);
    }
    path.quadraticCurveTo(px(to), py(to), px(to) + cell * 0.5, bank.y + drops[to]);
  }

  /** Karın barın önüne sarkan alt dudağı, sağdan sola. */
  private traceLip(
    path: Path2D,
    bank: SnowBank,
    from: number,
    to: number,
    offset: number,
    start = false,
  ): void {
    const { heights, drops, fringe, cell } = bank;
    for (let i = to; i >= from; i--) {
      const hang = Math.min(heights[i] * 0.45, 12) * fringe[i];
      const x = bank.x + (i + 0.5) * cell;
      const y = bank.y + drops[i] + hang + offset * Math.min(1, heights[i] / 5);
      if (start && i === to) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }

  /* -------------------------------------------------------------- toplar */

  private ball(ball: Ball): void {
    const { ctx, palette } = this;
    const { r } = ball;
    ctx.save();
    ctx.translate(ball.x, ball.y);

    const light = ctx.createRadialGradient(
      -r * 0.36,
      -r * 0.42,
      r * 0.08,
      -r * 0.1,
      -r * 0.1,
      r * 1.12,
    );
    light.addColorStop(0, palette.light);
    light.addColorStop(0.5, palette.light);
    light.addColorStop(0.78, palette.body);
    light.addColorStop(1, palette.shade);
    ctx.fillStyle = light;
    ctx.fill(this.lump(ball));

    // Yüzeydeki ezikler topla birlikte döner; yuvarlandığı buradan anlaşılır.
    if (r > 6) {
      ctx.rotate(ball.angle);
      ctx.fillStyle = palette.shade;
      for (let k = 0; k < 6; k++) {
        const angle = hash(ball.seed, k) * TAU;
        const reach = Math.sqrt(hash(ball.seed, k + 20)) * r * 0.76;
        const size = r * (0.04 + 0.04 * hash(ball.seed, k + 40));
        ctx.globalAlpha = 0.16 + 0.18 * hash(ball.seed, k + 60);
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(angle) * reach,
          Math.sin(angle) * reach,
          size * 1.7,
          size,
          angle + 1.2,
          0,
          TAU,
        );
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Elle sıkılmış gibi hafif yamuk daire. */
  private lump(ball: Ball): Path2D {
    const path = new Path2D();
    const points = 14;
    const at = (k: number) => {
      const angle = (k / points) * TAU + ball.angle;
      const reach = ball.r * (1 + (hash(ball.seed, (k % points) + 80) - 0.5) * 0.055);
      return [Math.cos(angle) * reach, Math.sin(angle) * reach];
    };
    const [x0, y0] = at(0);
    const [x1, y1] = at(1);
    path.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
    for (let k = 1; k <= points; k++) {
      const [ax, ay] = at(k);
      const [bx, by] = at(k + 1);
      path.quadraticCurveTo(ax * 1.012, ay * 1.012, (ax + bx) / 2, (ay + by) / 2);
    }
    path.closePath();
    return path;
  }

  private dropSpot(spot: { x: number; y: number; r: number }): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = this.palette.light;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, spot.r + 3, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  /* --------------------------------------------------------- kardan adam */

  private snowman(man: Snowman, time: number): void {
    const { ctx, palette } = this;
    const { balls, size } = man;
    const head = balls.at(-1)!;
    const trunk = balls.at(-2) ?? head;
    const lean = Math.atan2(head.x - trunk.x, trunk.y - head.y);

    this.arms(man, trunk, lean, time);
    balls.forEach((ball, k) => {
      if (k > 0) {
        // Üstteki topun alttakine düşürdüğü gölge.
        const low = balls[k - 1];
        ctx.fillStyle = palette.shade;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        const y = (ball.y + ball.r + (low.y - low.r)) / 2 + ball.r * 0.14;
        ctx.ellipse((ball.x + low.x) / 2, y, ball.r * 0.78, ball.r * 0.26, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      this.ball(ball);
    });

    if (balls.length > 2) this.buttons(man);

    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(lean);
    ctx.scale(size, size);
    this.face(man);
    ctx.restore();

    this.scarf(man, head, lean);

    if (time > man.hatAt) {
      const grown = pop(time, man.hatAt);
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(lean + man.lookX * 0.05);
      ctx.translate(man.lookX * size * 0.07, -head.r + size);
      ctx.scale(size * grown, size * grown);
      this.hat(clamp((trunk.x - head.x) / size + man.lookX * -0.05, -0.3, 0.3));
      ctx.restore();
    }
  }

  private face(man: Snowman): void {
    const { ctx, palette } = this;
    const { lookX, lookY, age } = man;
    const cx = lookX * 0.32;
    const cy = lookY * 0.14 + 0.07;

    const eyes = pop(age, 0.08);
    if (eyes > 0) {
      ctx.fillStyle = palette.coal;
      const spread = 0.34 - Math.abs(lookX) * 0.07;
      const open = man.blink < 0 ? 0.16 : 1;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + side * spread, cy - 0.1, 0.1 * eyes, 0.125 * eyes * open, 0, 0, TAU);
        ctx.fill();
      }
      if (open === 1) {
        ctx.fillStyle = palette.light;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + side * spread - 0.03, cy - 0.15, 0.03 * eyes, 0, TAU);
          ctx.fill();
        }
      }
    }

    const mouth = pop(age, 0.3);
    if (mouth > 0) {
      ctx.fillStyle = palette.coal;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.arc(cx + k * 0.14, cy + 0.5 - k * k * 0.035, 0.042 * mouth, 0, TAU);
        ctx.fill();
      }
    }

    const nose = pop(age, 0.2);
    if (nose > 0) {
      ctx.save();
      ctx.translate(cx + lookX * 0.1, cy + 0.16);
      this.carrot(lookX, nose);
      ctx.restore();
    }
  }

  /** Havuç, bakılan yöne uzar; tam karşıya bakarken kısalır. */
  private carrot(look: number, grown: number): void {
    const { ctx, palette } = this;
    const side = look < 0 ? -1 : 1;
    const length = (0.3 + Math.abs(look) * 0.62) * grown;
    ctx.fillStyle = palette.carrot;
    ctx.beginPath();
    ctx.moveTo(0, -0.13 * grown);
    ctx.quadraticCurveTo(side * length * 0.7, -0.1 * grown, side * length, 0.07 * grown);
    ctx.quadraticCurveTo(side * length * 0.5, 0.14 * grown, 0, 0.13 * grown);
    ctx.arc(0, 0, 0.13 * grown, Math.PI / 2, -Math.PI / 2, side > 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 30, 0, 0.35)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    for (const at of [0.25, 0.5]) {
      ctx.moveTo(side * length * at, -0.09 * grown);
      ctx.lineTo(side * length * (at + 0.04), 0.01 * grown);
    }
    ctx.stroke();
  }

  private hat(sway: number): void {
    const { ctx, palette } = this;
    // Kubbe
    ctx.fillStyle = palette.knit;
    ctx.beginPath();
    ctx.moveTo(-0.9, -0.5);
    ctx.bezierCurveTo(-0.98, -1.2, -0.5, -1.6, 0, -1.6);
    ctx.bezierCurveTo(0.5, -1.6, 0.98, -1.2, 0.9, -0.5);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = palette.motif;
    ctx.lineWidth = 0.085;
    ctx.lineJoin = 'round';
    this.zigzag(-0.95, 0.95, -0.98, 0.1, 9);
    ctx.stroke();
    const shade = ctx.createLinearGradient(-0.2, 0, 0.95, 0);
    shade.addColorStop(0, 'rgba(20, 0, 20, 0)');
    shade.addColorStop(1, 'rgba(20, 0, 20, 0.3)');
    ctx.fillStyle = shade;
    ctx.fillRect(-1, -1.7, 2, 1.3);
    ctx.restore();

    // Kıvrık kenar
    ctx.fillStyle = palette.knit;
    ctx.beginPath();
    ctx.moveTo(-0.98, -0.7);
    ctx.quadraticCurveTo(0, -0.54, 0.98, -0.7);
    ctx.quadraticCurveTo(1.08, -0.52, 0.99, -0.36);
    ctx.quadraticCurveTo(0, -0.18, -0.99, -0.36);
    ctx.quadraticCurveTo(-1.08, -0.52, -0.98, -0.7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 0, 20, 0.22)';
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    for (let k = -5; k <= 5; k++) {
      const x = k * 0.17;
      const dip = 0.16 * (1 - (x / 0.98) ** 2);
      ctx.moveTo(x, -0.68 + dip);
      ctx.lineTo(x, -0.38 + dip);
    }
    ctx.stroke();

    // Ponpon
    ctx.fillStyle = palette.motif;
    ctx.beginPath();
    ctx.arc(sway, -1.74, 0.18, 0, TAU);
    for (let k = 0; k < 9; k++) {
      const angle = (k / 9) * TAU;
      const x = sway + Math.cos(angle) * 0.17;
      const y = -1.74 + Math.sin(angle) * 0.17;
      ctx.moveTo(x + 0.13, y);
      ctx.arc(x, y, 0.13, 0, TAU);
    }
    ctx.fill();
  }

  private scarf(man: Snowman, head: Ball, lean: number): void {
    const { ctx, palette } = this;
    const { size, scarf } = man;
    const grown = pop(man.age, 0.42);
    if (grown <= 0 || scarf.length === 0) return;

    // Sarkan uç
    ctx.save();
    ctx.globalAlpha = clamp(grown, 0, 1);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    const tail = new Path2D();
    tail.moveTo(scarf[0].x, scarf[0].y);
    for (let i = 1; i < scarf.length - 1; i++) {
      const mx = (scarf[i].x + scarf[i + 1].x) / 2;
      const my = (scarf[i].y + scarf[i + 1].y) / 2;
      tail.quadraticCurveTo(scarf[i].x, scarf[i].y, mx, my);
    }
    const end = scarf[scarf.length - 1];
    const before = scarf[scarf.length - 2];
    tail.lineTo(end.x, end.y);
    ctx.strokeStyle = palette.knit;
    ctx.lineWidth = size * 0.4;
    ctx.stroke(tail);

    const angle = Math.atan2(end.y - before.y, end.x - before.x);
    ctx.translate(end.x, end.y);
    ctx.rotate(angle - Math.PI / 2);
    ctx.scale(size, size);
    ctx.strokeStyle = palette.motif;
    ctx.lineWidth = 0.07;
    this.zigzag(-0.2, 0.2, -0.2, 0.06, 4);
    ctx.stroke();
    ctx.strokeStyle = palette.knit;
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    for (let k = -2; k <= 2; k++) {
      ctx.moveTo(k * 0.085, -0.02);
      ctx.lineTo(k * 0.1, 0.17);
    }
    ctx.stroke();
    ctx.restore();

    // Boyna dolanan parça
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(lean);
    ctx.translate(0, head.r - size);
    ctx.scale(size * grown, size * (0.5 + 0.5 * grown));
    ctx.lineCap = 'round';
    ctx.strokeStyle = palette.knit;
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(-0.74, 0.68);
    ctx.quadraticCurveTo(0, 1.14, 0.74, 0.68);
    ctx.stroke();
    ctx.strokeStyle = palette.motif;
    ctx.lineWidth = 0.065;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const x = -0.78 + (k / 12) * 1.56;
      const y = 0.68 + 0.225 * (1 - (x / 0.78) ** 2) + (k % 2 ? 0.055 : -0.055);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private arms(man: Snowman, trunk: Ball, lean: number, time: number): void {
    const grown = pop(man.age, 0.55);
    if (grown <= 0) return;
    const { ctx } = this;
    for (const side of [-1, 1]) {
      const wave =
        man.cheer > 0 ? Math.sin(time * 15 + side) * 0.3 * Math.min(1, man.cheer * 3) : 0;
      const lift = 0.34 + Math.min(1, man.cheer * 3) * 0.55 + wave;
      ctx.save();
      ctx.translate(trunk.x, trunk.y);
      ctx.rotate(lean);
      ctx.translate(side * trunk.r * 0.82, -trunk.r * 0.22);
      ctx.scale(side * man.size, man.size);
      ctx.rotate(-lift);
      this.twig(grown);
      ctx.restore();
    }
  }

  private twig(grown: number): void {
    const { ctx } = this;
    ctx.strokeStyle = this.palette.twig;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(0.6 * grown, 0.08, 1.35 * grown, -0.05);
    ctx.stroke();
    ctx.lineWidth = 0.085;
    ctx.beginPath();
    ctx.moveTo(0.88 * grown, 0.03);
    ctx.lineTo(1.2 * grown, -0.32 * grown);
    ctx.moveTo(1.02 * grown, 0.01);
    ctx.lineTo(1.36 * grown, 0.22 * grown);
    ctx.stroke();
  }

  private buttons(man: Snowman): void {
    const grown = pop(man.age, 0.68);
    if (grown <= 0) return;
    const { ctx } = this;
    const [base, middle] = man.balls;
    ctx.fillStyle = this.palette.coal;
    for (const [ball, at] of [
      [middle, 0.02],
      [middle, 0.5],
      [base, -0.28],
    ] as const) {
      ctx.beginPath();
      ctx.arc(
        ball.x + man.lookX * ball.r * 0.1,
        ball.y + ball.r * at,
        man.size * 0.1 * grown,
        0,
        TAU,
      );
      ctx.fill();
    }
  }

  /** Kardan adam dağılınca yerde kalan eşya. */
  private prop(prop: Prop): void {
    const { ctx, palette } = this;
    ctx.save();
    ctx.globalAlpha = clamp(prop.life / 0.8, 0, 1);
    ctx.translate(prop.x, prop.y);
    ctx.rotate(prop.angle);
    ctx.scale(prop.size, prop.size);
    if (prop.kind === 'hat') {
      ctx.translate(0, 0.9);
      this.hat(0);
    } else if (prop.kind === 'carrot') {
      ctx.translate(-0.4, 0);
      this.carrot(1, 1);
    } else if (prop.kind === 'twig') {
      ctx.translate(-0.7, 0);
      this.twig(1);
    } else {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = palette.knit;
      ctx.lineWidth = 0.38;
      ctx.beginPath();
      ctx.moveTo(-1, -0.05);
      ctx.bezierCurveTo(-0.5, -0.5, 0, 0.3, 0.4, -0.05);
      ctx.quadraticCurveTo(0.7, -0.3, 1.05, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  private zigzag(from: number, to: number, y: number, amplitude: number, teeth: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (let k = 0; k <= teeth * 2; k++) {
      const x = from + ((to - from) * k) / (teeth * 2);
      ctx.lineTo(x, y + (k % 2 ? amplitude : -amplitude));
    }
  }
}

/** Yumuşak kenarlı kar tanesi. `core` büyüdükçe tane netleşir. */
function flakeSprite(color: string, core: number): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const ctx = sprite.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 32, 32);
  // Renk değil saydamlık solar; yoksa tanenin çevresinde gri bir hale kalır.
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(16, 16, 16 * core, 16, 16, 16);
  fade.addColorStop(0, '#000');
  fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 32, 32);
  return sprite;
}
