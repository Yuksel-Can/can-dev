/** Kar sütunlarının hedeflenen genişliği (px). Küçülürse yüzey incelir, hesap artar. */
const CELL = 3;

/** Kenardaki sütunun dökülmeden tutabildiği kar (px). */
const EDGE_HOLD = 0.2;

/** Karın zamanla oturması: küçük tümsekler her adımda bu oranda yayılır. */
const CREEP = 0.003;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** `seed` ve sıraya bağlı, her çağrıda aynı kalan 0–1 arası sayı. */
export function hash(seed: number, index: number): number {
  const n = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** `u` boyunca yumuşak dalgalanan 0–1 arası gürültü. */
function smoothNoise(seed: number, u: number): number {
  const i = Math.floor(u);
  const t = u - i;
  const a = hash(seed, i);
  return a + (hash(seed, i + 1) - a) * t * t * (3 - 2 * t);
}

/**
 * Bir yüzeyin üstündeki kar örtüsü.
 *
 * Yüzey ince sütunlara bölünür, her sütunda kaç piksel kar olduğu tutulur. Kar yağması,
 * kazınması, çığ düşmesi hep bu sütunlar arasında alan taşımaktır. Bu yüzden kar topuna
 * giren kar örtüden eksilir, dağılan toptan çıkan kar örtüye geri döner.
 */
export class SnowBank {
  x = 0;
  y = 0;
  width = 0;
  cell = CELL;

  /** Her sütundaki kar (px). */
  heights = new Float32Array(0);
  /** Köşe yuvarlaklığı yüzünden yüzeyin o sütunda ne kadar aşağıda kaldığı (px). */
  drops = new Float32Array(0);
  /** Rüzgârın karı nerede daha çok yığdığı (0–1). */
  drifts = new Float32Array(0);
  /** Karın alt kenarının nerede daha çok sarktığı (0–1). */
  fringe = new Float32Array(0);

  /** Yağışla ulaşılabilecek derinlik (px). Dağılan toplar bunu geçici olarak aşabilir. */
  limit = 34;
  /** Sarsıntı (0–1). Sarsılan kar dik duramaz, alçak tarafa akar. */
  agitation = 0;

  /** Son `settle` çağrısında kenarlardan taşan kar alanı (px²). */
  spillLeft = 0;
  spillRight = 0;

  private radius = 0;

  constructor(readonly seed: number) {}

  /** Yüzeyi yerleştirir. Genişlik değişirse var olan kar yeni genişliğe yayılır. */
  place(x: number, y: number, width: number, radius = 0): void {
    this.x = x;
    this.y = y;
    if (width === this.width && radius === this.radius) return;

    const count = Math.max(2, Math.round(width / CELL));
    if (count !== this.heights.length) this.heights = resample(this.heights, count);

    this.width = width;
    this.radius = radius;
    this.cell = width / count;
    this.drops = Float32Array.from({ length: count }, (_, i) => {
      const edge = Math.min(i + 0.5, count - i - 0.5) * this.cell;
      return edge < radius ? radius - Math.sqrt(radius ** 2 - (radius - edge) ** 2) : 0;
    });
    this.drifts = this.pattern(count, 1, 150, 47);
    this.fringe = this.pattern(count, 2, 41, 15);
  }

  covers(px: number): boolean {
    return px >= this.x && px <= this.x + this.width;
  }

  depthAt(px: number): number {
    return this.covers(px) ? this.sample(this.heights, px) : 0;
  }

  /** Karın o noktadaki üst çizgisi. Yüzeyin dışında destek yoktur: `Infinity`. */
  surfaceY(px: number): number {
    return this.covers(px) ? this.lineY(px) : Infinity;
  }

  /** Yüzeyin eğimi; artı değer sağa doğru iniş demektir. */
  slope(px: number, reach: number): number {
    return (this.lineY(px + reach) - this.lineY(px - reach)) / (2 * reach);
  }

  /** Toplam kar alanı (px²). */
  area(): number {
    return this.heights.reduce((sum, h) => sum + h, 0) * this.cell;
  }

  /** Karı `px` çevresine yumuşak bir tepe olarak bırakır. */
  deposit(px: number, area: number, spread: number): void {
    const [from, to] = this.range(px, spread * 2.5);
    let total = 0;
    for (let i = from; i <= to; i++) total += this.bell(i, px, spread);
    if (total <= 0) return;
    const scale = area / (total * this.cell);
    for (let i = from; i <= to; i++) this.heights[i] += this.bell(i, px, spread) * scale;
  }

  /** `px` çevresinden en çok `area` kadar kar alır ve gerçekten aldığını döndürür. */
  scoop(px: number, reach: number, area: number): number {
    const [from, to] = this.range(px, reach);
    let total = 0;
    for (let i = from; i <= to; i++) total += this.bite(i, px, reach);
    if (total <= 0) return 0;

    let taken = 0;
    const scale = area / (total * this.cell);
    for (let i = from; i <= to; i++) {
      const part = Math.min(this.heights[i], this.bite(i, px, reach) * scale);
      this.heights[i] -= part;
      taken += part;
    }
    return taken * this.cell;
  }

  /** Konan tek bir taneyi ekler; örtü sınırına yaklaştıkça taneler daha az yer tutar. */
  catchFlake(px: number, size: number): void {
    const cap = this.limit * (0.4 + 0.6 * this.sample(this.drifts, px));
    const room = 1 - this.depthAt(px) / cap;
    if (room > 0) this.deposit(px, size ** 2 * 3.5 * room, 9);
  }

  /**
   * Yağan karı yüzeyin tamamına ekler. Örtü `cap` derinliğine yaklaştıkça yavaşlar.
   * Dalgalı üst sınır, karın cetvelle çizilmiş gibi değil savrulmuş gibi durmasını sağlar.
   */
  grow(amount: number, cap = this.limit): void {
    const { heights, drifts } = this;
    for (let i = 0; i < heights.length; i++) {
      const room = 1 - heights[i] / (cap * (0.4 + 0.6 * drifts[i]));
      heights[i] += amount * (0.55 + 0.9 * drifts[i]) * (room > 0 ? room : room * 0.2);
    }
  }

  melt(amount: number): void {
    const { heights, fringe } = this;
    for (let i = 0; i < heights.length; i++) {
      heights[i] = Math.max(0, heights[i] - amount * (0.6 + 0.8 * fringe[i]));
    }
  }

  /**
   * Dik duran karı akıtır (çığ). İnce kar yüzeye yapışıp dik durabilir, kalın kar daha
   * yatık yayılır; kenarlardaki yastık gibi yuvarlak biçim bu kuraldan çıkar.
   * Hareket olduysa `true` döner.
   */
  settle(): boolean {
    const { heights: h, drops: d, cell } = this;
    const last = h.length - 1;
    const hold = 1 - 0.85 * this.agitation;
    let moved = 0;

    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < last; k++) {
        const i = pass === 0 ? k : last - 1 - k;
        const diff = h[i] - d[i] - (h[i + 1] - d[i + 1]);
        const limit = cell * (0.5 + 2.2 * Math.exp(-Math.min(h[i], h[i + 1]) / 9)) * hold;
        const creep = (h[i] - h[i + 1]) * CREEP;
        h[i] -= creep;
        h[i + 1] += creep;
        if (diff > limit) {
          const flow = Math.min(h[i], (diff - limit) * 0.25);
          h[i] -= flow;
          h[i + 1] += flow;
          moved += flow;
        } else if (diff < -limit) {
          const flow = Math.min(h[i + 1], (-diff - limit) * 0.25);
          h[i + 1] -= flow;
          h[i] += flow;
          moved += flow;
        }
      }
    }

    const left = Math.max(0, h[0] - EDGE_HOLD * hold) * 0.25;
    const right = Math.max(0, h[last] - EDGE_HOLD * hold) * 0.25;
    h[0] -= left;
    h[last] -= right;
    this.spillLeft = left * cell;
    this.spillRight = right * cell;

    return moved + left + right > 0.05;
  }

  /** Üstünde kar bulunan kesintisiz sütun aralıkları; çizerken çıplak yerler atlanır. */
  runs(): [from: number, to: number][] {
    const found: [number, number][] = [];
    let start = -1;
    for (let i = 0; i <= this.heights.length; i++) {
      const covered = i < this.heights.length && this.heights[i] > 0.8;
      if (covered && start < 0) start = i;
      if (!covered && start >= 0) {
        if (i - start > 1) found.push([start, i - 1]);
        start = -1;
      }
    }
    return found;
  }

  /** `surfaceY` gibi, ama yüzeyin bittiği yerden sonra dik bir yamaç olarak sürer. */
  private lineY(px: number): number {
    const beyond = Math.max(this.x - px, px - this.x - this.width, 0);
    return this.y + this.sample(this.drops, px) - this.sample(this.heights, px) + beyond * 3;
  }

  /** Büyük ve küçük dalgaların karışımı; `wide` ve `fine` dalga boylarıdır (px). */
  private pattern(count: number, salt: number, wide: number, fine: number) {
    return Float32Array.from({ length: count }, (_, i) => {
      const u = i * this.cell;
      return (
        0.68 * smoothNoise(this.seed + salt, u / wide) +
        0.32 * smoothNoise(this.seed + salt * 7, u / fine)
      );
    });
  }

  private sample(values: Float32Array, px: number): number {
    const f = clamp((px - this.x) / this.cell - 0.5, 0, values.length - 1);
    const i = Math.floor(f);
    const j = Math.min(i + 1, values.length - 1);
    return values[i] + (values[j] - values[i]) * (f - i);
  }

  private range(px: number, reach: number): [number, number] {
    return [
      Math.max(0, Math.floor((px - reach - this.x) / this.cell)),
      Math.min(this.heights.length - 1, Math.floor((px + reach - this.x) / this.cell)),
    ];
  }

  private bell(i: number, px: number, spread: number): number {
    return Math.exp(-0.5 * ((this.x + (i + 0.5) * this.cell - px) / spread) ** 2);
  }

  private bite(i: number, px: number, reach: number): number {
    return Math.max(0, 1 - ((this.x + (i + 0.5) * this.cell - px) / reach) ** 2);
  }
}

function resample(values: Float32Array, count: number) {
  const next = new Float32Array(count);
  if (values.length === 0) return next;
  for (let i = 0; i < count; i++) {
    const f = clamp(((i + 0.5) / count) * values.length - 0.5, 0, values.length - 1);
    const a = Math.floor(f);
    const b = Math.min(a + 1, values.length - 1);
    next[i] = values[a] + (values[b] - values[a]) * (f - a);
  }
  return next;
}
