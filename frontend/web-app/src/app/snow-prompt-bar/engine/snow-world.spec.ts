import type { Ball, SnowEvent } from './snow-types';
import { SnowWorld } from './snow-world';

const FRAME = 1 / 60;
const BAR = { x: 280, y: 400, width: 720, height: 64, radius: 26 };

/** Testler hep aynı sonucu versin diye `Math.random` yerine tohumlu üreteç. */
function seedRandom(seed: number): () => number {
  let state = seed;
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
  vi.spyOn(Math, 'random').mockImplementation(next);
  return next;
}

function createWorld(depth = 20): { world: SnowWorld; events: SnowEvent[] } {
  const world = new SnowWorld();
  const events: SnowEvent[] = [];
  world.snowfall = 0;
  world.onEvent = (event) => events.push(event);
  world.resize(1280, 800);
  world.placeBar(BAR, depth);
  return { world, events };
}

function run(world: SnowWorld, seconds: number): void {
  for (let t = 0; t < seconds; t += FRAME) world.step(FRAME);
}

function dragTo(world: SnowWorld, from: number[], to: number[], seconds: number): void {
  const steps = Math.round(seconds / FRAME);
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    world.drag(x, y, (to[0] - from[0]) / seconds, (to[1] - from[1]) / seconds);
    world.step(FRAME);
  }
}

/** Sahnedeki bütün kar (px²): örtüler, toplar ve havadaki parçalar. */
function totalSnow(world: SnowWorld): number {
  const balls = world.balls.reduce((sum, ball) => sum + (Math.PI * ball.r ** 2) / 0.8, 0);
  const grains = world.grains.reduce((sum, grain) => sum + grain.area, 0);
  return world.ledge.area() + world.floor.area() + balls + grains;
}

describe('SnowWorld', () => {
  beforeEach(() => void seedRandom(7));
  afterEach(() => vi.restoreAllMocks());

  it('yağan karı barda biriktirir ama sınırı aşmaz', () => {
    const { world } = createWorld(0);
    world.snowfall = 0.6;
    run(world, 20);
    const early = world.ledge.area() / BAR.width;
    run(world, 160);
    const late = world.ledge.area() / BAR.width;

    expect(early).toBeGreaterThan(5);
    expect(late).toBeGreaterThan(early);
    expect(Math.max(...world.ledge.heights)).toBeLessThan(world.maxDepth * 1.25);
  });

  it('yuvarlanan topu bardaki karla büyütür, karı yoktan var etmez', () => {
    const { world } = createWorld();
    run(world, 1);
    const before = totalSnow(world);
    const y = world.ledge.surfaceY(380);

    expect(world.grab(380, y + 4)).toBe(true);
    const start = world.balls[0].r;
    dragTo(world, [380, y], [800, y], 1.5);
    world.release();
    run(world, 2);

    expect(world.balls[0].r).toBeGreaterThan(start * 2);
    expect(totalSnow(world)).toBeGreaterThan(before * 0.97);
    expect(totalSnow(world)).toBeLessThan(before * 1.03);
  });

  it('küçük top büyüğün üstüne bırakılınca kardan adam yapar', () => {
    const { world, events } = createWorld(26);
    const y = world.ledge.surfaceY(350);
    world.grab(350, y + 4);
    dragTo(world, [350, y], [620, y], 1.2);
    world.drag(620, y, 0, 0);
    run(world, 0.3);
    world.release();
    run(world, 0.5);

    world.grab(900, world.ledge.surfaceY(900) + 4);
    dragTo(world, [900, y], [800, y], 0.6);
    const [big] = world.balls;
    dragTo(world, [800, y], [800, y - 140], 0.4);
    dragTo(world, [800, y - 140], [big.x, big.y - big.r - 16], 0.8);
    run(world, 0.3);
    expect(world.dropSpot).not.toBeNull();
    world.release();
    run(world, 1.5);

    expect(events).toEqual(['snowman']);
    expect(world.snowmen[0].balls).toHaveLength(2);
  });

  it('düğmeyle yapılan kardan adam üç toptur ve ayakta kalır', () => {
    const { world, events } = createWorld();
    expect(world.buildSnowman()).toBe(true);
    run(world, 12);

    expect(events).toEqual(['snowman']);
    expect(world.snowmen).toHaveLength(1);
    expect(world.snowmen[0].balls).toHaveLength(3);
  });

  it('kafası çekilince dağılır, kalan iki top ayakta durur', () => {
    const { world, events } = createWorld();
    world.buildSnowman();
    run(world, 5);
    const head = world.snowmen[0].balls[2];
    world.grab(head.x, head.y);
    dragTo(world, [head.x, head.y], [head.x + 160, head.y - 60], 0.4);

    expect(events.at(-1)).toBe('toppled');
    expect(world.snowmen[0].balls).toHaveLength(2);
    expect(head.man).toBeNull();
    expect(world.props.map((prop) => prop.kind)).toContain('hat');
  });

  it('yapım sürerken bir top alınırsa kalanlar bekletilmez', () => {
    const { world } = createWorld();
    world.buildSnowman();
    run(world, 2.2); // ilk iki top üst üste, üçüncüsü yolda
    const third = world.balls[2];
    world.grab(third.x, third.y);
    run(world, 0.1);

    expect(world.snowmen[0].balls).toHaveLength(2);
    expect(world.snowmen[0].age).toBeGreaterThanOrEqual(0);
    expect(world.balls.every((ball) => !ball.scripted)).toBe(true);
  });

  it('fazla büyüyen topu dağıtır', () => {
    const { world, events } = createWorld();
    world.ledge.heights.fill(60);
    const y = world.ledge.surfaceY(320);
    world.grab(320, y + 4);
    for (let lap = 0; lap < 8 && world.holding; lap++) {
      const [from, to] = lap % 2 ? [950, 330] : [330, 950];
      dragTo(world, [from, y], [to, y], 1);
    }

    expect(events).toContain('collapsed');
    expect(world.holding).toBe(false);
  });

  it('eritince ne top ne kardan adam kalır, sonra durulur', () => {
    const { world, events } = createWorld();
    world.buildSnowman();
    run(world, 5);
    world.melt();
    run(world, 12);

    expect(events.at(-1)).toBe('melted');
    expect(world.balls).toHaveLength(0);
    expect(world.snowmen).toHaveLength(0);
    expect(world.ledge.area() / BAR.width).toBeLessThan(1);
    expect(world.step(FRAME)).toBe(false);
  });

  it('bar uzayınca kardan adamı da yükseltir', () => {
    const { world } = createWorld();
    world.buildSnowman();
    run(world, 5);
    const before = world.snowmen[0].balls[0].y;
    world.placeBar({ ...BAR, y: BAR.y - 48, height: BAR.height + 48 });
    run(world, 2);

    expect(world.snowmen[0].balls).toHaveLength(3);
    expect(world.snowmen[0].balls[0].y).toBeCloseTo(before - 48, -1);
  });

  it('rastgele oynanınca bozulmaz', () => {
    for (const seed of [11, 222, 3333, 44444]) {
      const next = seedRandom(seed);
      const { world } = createWorld();
      world.snowfall = 0.7;
      const pick = (min: number, max: number) => min + next() * (max - min);

      for (let i = 0; i < 260; i++) {
        const action = Math.floor(pick(0, 11));
        if (action === 0) world.buildSnowman();
        if (action === 1) world.throwSnowball();
        if (action === 2) world.shake(pick(0.3, 1));
        if (action === 3 && next() < 0.2) world.melt();
        if (action === 4) world.wind = pick(-1, 1);
        if (action === 5) world.hasFloor = next() < 0.8;
        if (action === 6) world.placeBar({ ...BAR, y: pick(300, 460), height: pick(56, 200) });
        if (action > 6) {
          const target: Ball | undefined = world.balls[Math.floor(next() * world.balls.length)];
          const x = target && next() < 0.6 ? target.x : pick(290, 990);
          const y = target && x === target.x ? target.y : world.ledge.surfaceY(x) + 3;
          if (world.grab(x, y, 4)) {
            dragTo(world, [x, y], [pick(0, 1280), pick(100, 790)], pick(0.1, 0.8));
            if (next() < 0.9) world.release();
          }
        }
        run(world, pick(0.05, 0.6));
        world.release();

        const numbers = [
          ...world.balls.flatMap((b) => [b.x, b.y, b.vx, b.vy, b.r]),
          ...world.snowmen.flatMap((m) => m.scarf.flatMap((p) => [p.x, p.y])),
          world.ledge.area(),
          world.floor.area(),
        ];
        expect(numbers.every(Number.isFinite)).toBe(true);
        expect(Math.min(...world.ledge.heights)).toBeGreaterThanOrEqual(0);
        for (const man of world.snowmen) {
          expect(man.balls.length === 2 || man.balls.length === 3).toBe(true);
          expect(man.balls.every((b) => b.man === man && world.balls.includes(b))).toBe(true);
        }
        expect(world.balls.filter((b) => b.man && !world.snowmen.includes(b.man))).toEqual([]);
      }
    }
  });
});
