import { MaterialType } from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  gravity: number;
  color: string;
  shape: 'rect' | 'circle' | 'drop';
}

const POOL_SIZE = 240;

export class ParticlePool {
  private pool: Particle[];
  private cursor: number = 0;

  constructor() {
    this.pool = Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 0.1,
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 1,
      gravity: 9.8,
      color: '#fff',
      shape: 'circle',
    }));
  }

  public clear() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool[i].active = false;
    }
  }

  private spawn(p: Partial<Particle> & { x: number; y: number }) {
    const slot = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % POOL_SIZE;
    slot.active = true;
    slot.x = p.x;
    slot.y = p.y;
    slot.vx = p.vx ?? 0;
    slot.vy = p.vy ?? 0;
    slot.size = p.size ?? 0.1;
    slot.rot = p.rot ?? Math.random() * Math.PI * 2;
    slot.vrot = p.vrot ?? (Math.random() - 0.5) * 10;
    slot.life = 0;
    slot.maxLife = p.maxLife ?? 0.6;
    slot.gravity = p.gravity ?? 9.8;
    slot.color = p.color ?? '#ffffff';
    slot.shape = p.shape ?? 'circle';
  }

  public emitBuildPop(x: number, y: number, color: string) {
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
      const spd = 0.6 + Math.random() * 1.1;
      this.spawn({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.4,
        size: 0.08 + Math.random() * 0.06,
        maxLife: 0.28 + Math.random() * 0.12,
        gravity: 2.2,
        color,
        shape: 'circle',
      });
    }
  }

  public emitBreak(x: number, y: number, material: MaterialType) {
    const colors =
      material === 'wood'
        ? ['#b87a3d', '#8e5a28', '#d9a468']
        : material === 'steel'
          ? ['#ffdf80', '#ff9e42', '#7d93a8']
          : material === 'cable'
            ? ['#e5ecf2', '#9fb3c4', '#ffffff']
            : ['#495460', '#707c8a', '#d9a043'];

    const count = material === 'steel' ? 16 : 12;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      this.spawn({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.4,
        size: material === 'steel' ? 0.08 + Math.random() * 0.06 : 0.14 + Math.random() * 0.12,
        maxLife: 0.45 + Math.random() * 0.35,
        gravity: material === 'steel' ? 12 : 14,
        color: colors[i % colors.length],
        shape: material === 'wood' || material === 'road' ? 'rect' : 'circle',
      });
    }
  }

  public emitSplash(x: number, y: number, intensity: number = 1) {
    const count = Math.round(14 + intensity * 10);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 4.5 * intensity;
      const lift = -(2.4 + Math.random() * 4.2 * intensity);
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.5,
        y,
        vx: spread,
        vy: lift,
        size: 0.09 + Math.random() * 0.12,
        maxLife: 0.5 + Math.random() * 0.38,
        gravity: 11,
        color: i % 3 === 0 ? '#ffffff' : '#9ed7f5',
        shape: 'drop',
      });
    }
  }

  public emitConfetti(x: number, y: number) {
    const palette = ['#e0533c', '#2b7a78', '#f2b705', '#4f86c6', '#3ca370'];
    for (let i = 0; i < 28; i++) {
      const ang = -Math.PI * 0.8 + Math.random() * Math.PI * 0.6;
      const spd = 2.8 + Math.random() * 4.2;
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.8,
        y: y - 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.5,
        size: 0.12 + Math.random() * 0.08,
        maxLife: 1.1 + Math.random() * 0.6,
        gravity: 4.5,
        color: palette[i % palette.length],
        shape: 'rect',
      });
    }
  }

  public update(dt: number) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }

  public draw(ctx: CanvasRenderingContext2D) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size * 0.9, -p.size * 0.35, p.size * 1.8, p.size * 0.7);
      } else if (p.shape === 'drop') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
