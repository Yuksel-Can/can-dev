import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  numberAttribute,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SnowPainter, SnowPalette } from './engine/snow-painter';
import type { SnowEvent } from './engine/snow-types';
import { SnowWorld } from './engine/snow-world';

const HINT =
  'Karı tutup sürükle, kar topun büyüsün. Küçük topu büyüğün üstüne bırak, kardan adam olsun.';

const NEWS: Record<SnowEvent, string> = {
  snowman: 'Kardan adam hazır.',
  toppled: 'Kardan adam dağıldı. Topları yeniden üst üste koyabilirsin.',
  collapsed: 'Kar topu fazla büyüdü, kendi ağırlığıyla dağıldı.',
  melted: 'Kar eridi.',
};

/**
 * Üstünde kar biriken prompt bar.
 *
 * Kar yağışı, birikme, çığ, kar topu ve kardan adam tek bir tuvalde çizilir. Tuval sayfanın
 * üstünde durur ama yalnızca imleç kara ya da topa değdiğinde tıklama alır; bunun dışında
 * altındaki sayfa her zamanki gibi kullanılır.
 */
@Component({
  selector: 'app-snow-prompt-bar',
  templateUrl: './snow-prompt-bar.html',
  styleUrl: './snow-prompt-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-theme]': 'theme()' },
})
export class SnowPromptBar {
  /* ---- Prompt */
  readonly value = model('');
  readonly placeholder = input('Bugün ne yazalım?');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly theme = input<'dark' | 'light'>('light');
  readonly messageSent = output<string>();
  readonly targetSelector = input<string | null>(null);

  /* ---- Kar */
  /** Yağış şiddeti, 0–1. *//*0.55 ten 0.15 e cekildi */
  readonly snowfall = model(0.15);
  /** Rüzgâr: −1 sola, 1 sağa. */ 
  readonly wind = model(0.12);
  /** Yağışla birikebilecek en çok kar (px). */ /* 34 ten 15 e cekildi */
  readonly maxDepth = input(15, { transform: numberAttribute });
  /** Açılışta hazır bulunan kar (px). */ /* 12 den 8 e cekildi */
  readonly initialDepth = input(8, { transform: numberAttribute });
  /** Sayfanın altında da kar tutsun mu? */
  readonly floor = input(true, { transform: booleanAttribute });
  /** Barın altındaki düğmeler ve sürgüler görünsün mü? */
  readonly controls = input(true, { transform: booleanAttribute });
  readonly snowmanBuilt = output<void>();

  protected readonly status = signal(HINT);
  protected readonly canSend = computed(() => !this.disabled() && this.value().trim().length > 0);
  protected readonly snowfallName = computed(() => {
    const amount = this.snowfall();
    if (amount <= 0) return 'durdu';
    if (amount < 0.35) return 'serpiştiriyor';
    return amount < 0.8 ? 'lapa lapa' : 'tipi';
  });
  protected readonly windName = computed(() => {
    const speed = this.wind();
    if (Math.abs(speed) < 0.06) return 'yok';
    const name = speed < 0 ? 'poyraz' : 'karayel';
    return Math.abs(speed) < 0.4 ? `hafif ${name}` : name;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  //private readonly barRef = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly fieldRef = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  private readonly world = new SnowWorld();
  private painter: SnowPainter | null = null;
  private readonly teardown = new AbortController();
  private statusTimer: ReturnType<typeof setTimeout> | undefined;

  private frame = 0;
  private lastFrame = 0;
  private idleFrames = 0;
  private pixelRatio = 1;
  private barRadius = 0;
  private origin = { x: 0, y: 0 };
  private pointer = { x: 0, y: 0, vx: 0, vy: 0, at: 0 };

  constructor() {
    this.world.onEvent = (event) => this.announce(event);

    effect(() => {
      this.world.snowfall = this.snowfall();
      this.world.wind = this.wind();
      this.world.maxDepth = this.maxDepth();
      this.world.hasFloor = this.floor();
      this.wake();
    });

    // Tema değişince renkler, yazı değişince alanın boyu DOM güncellendikten sonra okunur.
    afterRenderEffect(() => {
      this.theme();
      this.painter?.use(this.readPalette());
      this.wake();
    });
    afterRenderEffect(() => {
      this.value();
      this.fitField();
    });

    afterNextRender(() => this.start());
    inject(DestroyRef).onDestroy(() => {
      this.teardown.abort();
      cancelAnimationFrame(this.frame);
      clearTimeout(this.statusTimer);
    });
  }

  /* ------------------------------------------------------ dışa açık eylemler */

  /** Bardaki kardan bir kardan adam yuvarlar. */
  buildSnowman(): void {
    this.say(
      this.world.buildSnowman()
        ? 'Kardan adam yuvarlanıyor.'
        : 'Barda yer kalmadı. Birini devir ya da karı erit.',
    );
    this.wake();
  }

  /** Ekranın kenarından bir kar topu atar. */
  throwSnowball(): void {
    this.world.throwSnowball();
    this.wake();
  }

  /** Barı silkeler. */
  shake(): void {
    this.world.shake(1);
    this.wake();
  }

  /** Bütün karı eritir; yağış sürüyorsa bar yeniden kar tutar. */
  melt(): void {
    this.world.melt();
    this.say('Kar eriyor.');
    this.wake();
  }

  /* ------------------------------------------------------------- prompt */

  protected type(): void {
    const field = this.fieldRef().nativeElement;
    this.value.set(field.value);
    if (!this.painter) return;
    const x = this.caretX(field);
    this.world.tremor(x);
    this.world.lookAt(x, this.world.bar.y + 30);
    this.wake();
  }

  protected enter(event: Event): void {
    const { shiftKey, isComposing } = event as KeyboardEvent;
    if (shiftKey || isComposing) return;
    event.preventDefault();
    this.send();
  }

  protected send(): void {
    if (!this.canSend()) return;
    this.messageSent.emit(this.value().trim());
    this.value.set('');
    this.fieldRef().nativeElement.focus();
    this.world.shake(0.5);
    this.world.cheer();
    this.wake();
  }

  /* ------------------------------------------------------------ kurulum */

  private start(): void {
    const canvas = this.canvasRef().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // Tuval yoksa kar olmaz ama prompt bar çalışır.
    this.painter = new SnowPainter(ctx, this.readPalette());

    // Hareketi azalt tercihi açıksa kar kendiliğinden yağmaz; sürgüyle yine açılabilir.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.snowfall.set(0);

    this.zone.runOutsideAngular(() => {
      const { signal } = this.teardown;
      const wake = () => this.wake();
      const observer = new ResizeObserver(() => {
        this.fitCanvas();
        this.wake();
      });
      observer.observe(canvas);
      observer.observe(this.getTargetElement());
      signal.addEventListener('abort', () => observer.disconnect());

      window.addEventListener('scroll', wake, { signal, passive: true, capture: true });
      window.addEventListener('pointermove', (e) => this.pointerMove(e), { signal, passive: true });
      window.addEventListener('pointerdown', (e) => this.pointerDown(e), { signal, capture: true });
      window.addEventListener('pointerup', (e) => this.pointerUp(e), { signal });
      window.addEventListener('pointercancel', (e) => this.pointerUp(e), { signal });
      // Kar tutulurken sayfa kaymasın, yazı seçilmesin, metin alanı odağını yitirmesin.
      const keepStill = (event: Event) => {
        if (this.world.holding && event.cancelable) event.preventDefault();
      };
      window.addEventListener('touchstart', keepStill, { signal, capture: true, passive: false });
      window.addEventListener('mousedown', keepStill, { signal, capture: true });

      this.fitCanvas();
      this.wake();
    });
  }

  private fitCanvas(): void {
    const canvas = this.canvasRef().nativeElement;
    const { clientWidth, clientHeight } = canvas;
    const target = this.getTargetElement();
    // HomeRoadmap radius'ı hostta değil, iç kart div'inde tanımlıyor.
    // Fiziğe hostun 0px değerini değil, görünen kartın radius'ını ver.
    const visibleCard = target.querySelector<HTMLElement>(':scope > div') ?? target;
    this.barRadius = parseFloat(getComputedStyle(visibleCard).borderTopLeftRadius) || 0;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(clientWidth * this.pixelRatio);
    const height = Math.round(clientHeight * this.pixelRatio);
    if (canvas.width === width && canvas.height === height) return;

    // Boyutu değişen tuval silinir; boş kare görünmesin diye hemen yeniden çizilir.
    canvas.width = width;
    canvas.height = height;
    this.world.resize(clientWidth, clientHeight);
    this.painter?.paint(this.world, this.pixelRatio);
  }

  private fitField(): void {
    const field = this.fieldRef().nativeElement;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }

  private readPalette(): SnowPalette {
    const css = getComputedStyle(this.host);
    const read = (name: string) => css.getPropertyValue(`--snow-${name}`).trim();
    return {
      flake: read('flake'),
      light: read('light'),
      body: read('body'),
      shade: read('shade'),
      shadow: read('shadow'),
      edge: read('edge'),
      drip: read('drip'),
      knit: read('knit'),
      motif: read('motif'),
      coal: read('coal'),
      carrot: read('carrot'),
      twig: read('twig'),
    };
  }

  /* ------------------------------------------------------------- döngü */

  /** Uyuyan döngüyü başlatır. Sahne durulunca döngü kendiliğinden uyur. */
  private wake(): void {
    this.idleFrames = 0;
    if (this.frame || !this.painter) return;
    this.lastFrame = performance.now();
    this.zone.runOutsideAngular(() => {
      this.frame = requestAnimationFrame((now) => this.tick(now));
    });
  }

  private tick(now: number): void {
    const dt = Math.min(0.05, Math.max(0, now - this.lastFrame) / 1000);
    this.lastFrame = now;

    this.locateBar();
    const active = this.world.step(dt);
    const { barOffset } = this.world;
    this.getTargetElement().style.transform = barOffset ? `translateY(${barOffset}px)` : '';
    this.painter?.paint(this.world, this.pixelRatio);

    this.idleFrames = active ? 0 : this.idleFrames + 1;
    this.frame = this.idleFrames < 20 ? requestAnimationFrame((next) => this.tick(next)) : 0;
  }
  private getTargetElement(): HTMLElement {
    const selector = this.targetSelector();

    if (!selector) {
      return this.getTargetElement();
    }

    const target = document.querySelector<HTMLElement>(selector);

    if (!target) {
      throw new Error(`Kar hedefi bulunamadı: ${selector}`);
    }

    return target;
  }
  /** Barın yerini her karede ölçer: yazı uzar, sayfa kayar, kar hep barın üstünde kalır. */
  private locateBar(): void {

    const canvas = this.canvasRef().nativeElement.getBoundingClientRect();
    const bar = this.getTargetElement().getBoundingClientRect();
    this.origin = { x: canvas.left, y: canvas.top };
    this.world.placeBar(
      {
        x: bar.left - canvas.left,
        y: bar.top - canvas.top - this.world.barOffset,
        width: bar.width,
        height: bar.height,
        radius: this.barRadius,
      },
      this.initialDepth(),
    );
  }

  /* ------------------------------------------------------------- imleç */

  private pointerMove(event: PointerEvent): void {
    if (!event.isPrimary) return;
    const x = event.clientX - this.origin.x;
    const y = event.clientY - this.origin.y;
    const last = this.pointer;
    const elapsed = event.timeStamp - last.at;
    // Hız son iki ölçümün ortalamasıdır (px/s); duraklayan imleç sıfırdan başlar.
    const speed = (now: number, before: number, lastSpeed: number) =>
      elapsed > 90 ? 0 : (lastSpeed + ((now - before) * 1000) / Math.max(elapsed, 4)) / 2;
    this.pointer = {
      x,
      y,
      vx: speed(x, last.x, last.vx),
      vy: speed(y, last.y, last.vy),
      at: event.timeStamp,
    };

    if (this.world.holding) {
      this.setGrip('grabbing');
      this.world.drag(x, y, this.pointer.vx, this.pointer.vy);
    } else {
      const hovering = event.pointerType !== 'touch' && event.buttons === 0;
      this.setGrip(hovering && this.world.hitTest(x, y) ? 'grab' : null);
      this.world.stir(x, y, this.pointer.vx, this.pointer.vy);
      this.world.lookAt(x, y);
    }
    this.wake();
  }

  private pointerDown(event: PointerEvent): void {
    if (!this.painter || !event.isPrimary || event.button !== 0) return;
    const x = event.clientX - this.origin.x;
    const y = event.clientY - this.origin.y;
    const reach = event.pointerType === 'touch' ? 14 : 2;
    if (!this.world.hitTest(x, y, reach)) return;

    // Karın üstünü başka bir pencere örtüyorsa tıklama ona aittir.
    const canvas = this.canvasRef().nativeElement;
    this.setGrip('grabbing');
    const uncovered = document.elementFromPoint(event.clientX, event.clientY) === canvas;
    if (!uncovered || !this.world.grab(x, y, reach)) {
      this.setGrip(null);
      return;
    }
    event.stopPropagation();
    canvas.setPointerCapture(event.pointerId);
    this.pointer = { x, y, vx: 0, vy: 0, at: event.timeStamp };
    this.wake();
  }

  private pointerUp(event: PointerEvent): void {
    if (!event.isPrimary) return;
    this.world.release();
    this.setGrip(null);
    this.wake();
  }

  /** Tuval yalnızca tutulacak bir şey varken tıklama alır. */
  private setGrip(cursor: 'grab' | 'grabbing' | null): void {
    const { style } = this.canvasRef().nativeElement;
    style.pointerEvents = cursor ? 'auto' : 'none';
    style.cursor =
      cursor === 'grab'
        ? "url('/assets/img/icon/grab-grabbing/grab-cursor-16.png') 8 2, grab"
        : cursor === 'grabbing'
          ? "url('/assets/img/icon/grab-grabbing/grabbing-cursor-16.png') 8 2, grabbing"
          : '';
  }

  /** Yazı imlecinin yaklaşık yatay yeri; kar tam yazılan yerin üstünden tozar. */
  private caretX(field: HTMLTextAreaElement): number {
    const css = getComputedStyle(field);
    const ctx = this.canvasRef().nativeElement.getContext('2d')!;
    ctx.font = css.font;
    const line = field.value.slice(0, field.selectionStart).split('\n').at(-1) ?? '';
    const left = parseFloat(css.paddingLeft);
    const room = field.clientWidth - left - parseFloat(css.paddingRight);
    const start = field.getBoundingClientRect().left - this.origin.x + left;
    return start + (ctx.measureText(line).width % Math.max(1, room));
  }

  /* ------------------------------------------------------------ durum yazısı */

  private announce(event: SnowEvent): void {
    this.say(NEWS[event]);
    if (event === 'snowman') this.snowmanBuilt.emit();
  }

  private say(text: string): void {
    this.status.set(text);
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => this.status.set(HINT), 5000);
  }
}
