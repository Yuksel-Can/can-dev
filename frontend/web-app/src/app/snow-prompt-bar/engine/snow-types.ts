import type { SnowBank } from './snow-bank';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

/** Yağan tek bir kar tanesi. `depth` 0 = uzak, 1 = yakın. */
export interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  depth: number;
  phase: number;
}

/** Kopan kar parçası ya da eriyen karın damlası. */
export interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Yüzeye düştüğünde geri bıraktığı kar (px²). */
  area: number;
  drip: boolean;
  /** Barın üstüne konmaz, önünden aşağı dökülür. */
  front: boolean;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  spin: number;
  seed: number;
  /** İmleçle tutuluyor. */
  held: boolean;
  /** `buildSnowman` yönetiyor; fizik karışmaz. */
  scripted: boolean;
  /** Ekranın dışından atıldı, henüz içeri girmedi. */
  entering: boolean;
  /** Atılan kar topu, çarpınca kolay dağılır. */
  fragile: boolean;
  /** Üstünde durduğu kar örtüsü. */
  bank: SnowBank | null;
  man: Snowman | null;
  gone: boolean;
}

export interface Snowman {
  /** Alttan üste. İki top yüz ve atkı kazanır, üçüncüyle bere ve düğmeler gelir. */
  balls: Ball[];
  /** Eşyaların boyu: baş topunun giyindiği andaki yarıçapı. */
  size: number;
  /** Giyinmeye başlayalı geçen süre; eksi değer henüz giyinmediğini söyler. */
  age: number;
  /** Berenin başa geçeceği an. Bere düşünce ileri alınır, zamanı gelince geri belirir. */
  hatAt: number;
  lookX: number;
  lookY: number;
  /** Eksiye düştüğünde gözler kapalıdır. */
  blink: number;
  /** 1'den 0'a inerken kollarını sallar. */
  cheer: number;
  /** Boşken baktığı yön. */
  side: 1 | -1;
  /** Atkı düğümünün boyundaki yeri (−1–1); rüzgârın götürdüğü yana kayar. */
  knot: number;
  scarf: { x: number; y: number; ox: number; oy: number }[];
}

export type PropKind = 'hat' | 'carrot' | 'twig' | 'scarf';

/** Kardan adam dağılınca yere düşen eşya. */
export interface Prop {
  kind: PropKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** Ait olduğu kardan adamın `size` değeri. */
  size: number;
  life: number;
}

export type SnowEvent = 'snowman' | 'toppled' | 'collapsed' | 'melted';
