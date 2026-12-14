import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';

export interface ParticleBurstHandle {
  burst: (x: number, y: number, colors: string[], count?: number) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'rect' | 'circle';
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export const ParticleCanvas = forwardRef<ParticleBurstHandle>(function ParticleCanvas(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<Ring[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  useImperativeHandle(ref, () => ({
    burst(x: number, y: number, colors: string[], count = 36) {
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }

      const palette = colors.length > 0 ? colors : ['#e5b94b', '#fff1b8', '#10b981'];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 120 + Math.random() * 290;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 70,
          size: 4 + Math.random() * 5,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.55,
          color: palette[i % palette.length],
          shape: i % 3 === 0 ? 'circle' : 'rect',
        });
      }

      ringsRef.current.push({
        x,
        y,
        radius: 28,
        maxRadius: 195,
        life: 0,
        maxLife: 0.48,
        color: palette[0],
      });
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const rawDt = lastTimeRef.current ? (now - lastTimeRef.current) / 1000 : 0.016;
      const dt = Math.min(rawDt, 0.05);
      lastTimeRef.current = now;

      const particles = particlesRef.current;
      const rings = ringsRef.current;

      if (particles.length > 0 || rings.length > 0) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

        for (let i = rings.length - 1; i >= 0; i--) {
          const r = rings[i];
          r.life += dt;
          if (r.life >= r.maxLife) {
            rings.splice(i, 1);
            continue;
          }
          const t = r.life / r.maxLife;
          const ease = 1 - Math.pow(1 - t, 3);
          const curRadius = r.radius + (r.maxRadius - r.radius) * ease;
          ctx.save();
          ctx.beginPath();
          ctx.arc(r.x, r.y, curRadius, 0, Math.PI * 2);
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = (1 - t) * 0.65;
          ctx.lineWidth = 3 * (1 - t) + 1;
          ctx.stroke();
          ctx.restore();
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            particles.splice(i, 1);
            continue;
          }
          p.vy += 420 * dt;
          p.vx *= 0.985;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rotation += p.vRot * dt;

          const alpha = Math.max(0, 1 - p.life / p.maxLife);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
          }
          ctx.restore();
        }

        if (particles.length === 0 && rings.length === 0) {
          ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40"
    />
  );
});
