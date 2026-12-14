import { useEffect, useRef, useState } from 'react';
import { getWingoNumberInfo } from './wingoEngine';
import { soundEngine } from './soundEngine';

export interface SpinCommand {
  id: number;
  targetNumber: number;
  durationMs: number;
}

interface WingoWheelProps {
  spinCommand: SpinCommand | null;
  onSpinComplete?: (landedNumber: number, wheelCenter: { x: number; y: number }) => void;
  statusLabel: string;
  highlightedNumber: number | null;
  predictedHintNumber: number | null;
  ambientIdle?: boolean;
  sizeClass?: string;
}

const SEGMENTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const SEG_ANGLE = 36; // 360 / 10

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  // 0 deg = 12 o'clock (-90 deg in standard math)
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedge(cx: number, cy: number, rOuter: number, rInner: number, startDeg: number, endDeg: number): string {
  const outerStart = polarToCartesian(cx, cy, rOuter, startDeg);
  const outerEnd = polarToCartesian(cx, cy, rOuter, endDeg);
  const innerEnd = polarToCartesian(cx, cy, rInner, endDeg);
  const innerStart = polarToCartesian(cx, cy, rInner, startDeg);

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function segmentUnderPointer(rotationDeg: number): number {
  const normalized = (((-rotationDeg) % 360) + 360) % 360;
  return Math.floor((normalized + SEG_ANGLE / 2) / SEG_ANGLE) % 10;
}

export function WingoWheel({
  spinCommand,
  onSpinComplete,
  statusLabel,
  highlightedNumber,
  predictedHintNumber,
  ambientIdle = false,
  sizeClass = 'w-[280px] h-[280px] sm:w-[340px] sm:h-[340px] lg:w-[376px] lg:h-[376px]',
}: WingoWheelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wheelGroupRef = useRef<SVGGElement | null>(null);
  const flapperRef = useRef<SVGPathElement | null>(null);
  const onCompleteRef = useRef(onSpinComplete);
  onCompleteRef.current = onSpinComplete;

  const currentAngleRef = useRef<number>(0);
  const lastProcessedSpinIdRef = useRef<number>(0);
  const [liveCenterNum, setLiveCenterNum] = useState<number | null>(highlightedNumber);
  const [isSpinning, setIsSpinning] = useState(false);

  // Sync displayed number when idle and highlightedNumber changes externally
  useEffect(() => {
    if (!isSpinning) {
      setLiveCenterNum(highlightedNumber);
    }
  }, [highlightedNumber, isSpinning]);

  // Ambient slow rotation on Title Screen
  useEffect(() => {
    if (!ambientIdle) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let rafId = 0;
    let lastTime = 0;
    const tick = (now: number) => {
      const rawDt = lastTime ? (now - lastTime) / 1000 : 0.016;
      const dt = Math.min(rawDt, 0.05);
      lastTime = now;

      currentAngleRef.current = (currentAngleRef.current + 10 * dt) % 360;
      if (wheelGroupRef.current) {
        wheelGroupRef.current.style.transform = `rotate(${currentAngleRef.current.toFixed(2)}deg)`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ambientIdle]);

  // Precision spin physics loop with synchronized brass peg ticks & flapper recoil
  useEffect(() => {
    if (!spinCommand || spinCommand.id === lastProcessedSpinIdRef.current) return;
    lastProcessedSpinIdRef.current = spinCommand.id;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startAngle = currentAngleRef.current;
    // Target angle where segment `targetNumber` aligns dead center at 12 o'clock (0 deg)
    const desiredMod = (360 - spinCommand.targetNumber * SEG_ANGLE) % 360;
    // Small realistic offset inside the +/-18 deg wedge so landings look organic
    const organicOffset = (Math.random() - 0.5) * 16;
    const currentMod = ((startAngle % 360) + 360) % 360;
    let deltaToTarget = (desiredMod + organicOffset - currentMod + 360) % 360;
    if (deltaToTarget < 120) deltaToTarget += 360;

    // 5 full revolutions + exact landing offset
    const totalDelta = 5 * 360 + deltaToTarget;
    const endAngle = startAngle + totalDelta;
    const duration = reducedMotion ? 260 : spinCommand.durationMs;

    setIsSpinning(true);

    let rafId = 0;
    let startTime = 0;
    let prevPegIndex = Math.floor((startAngle + SEG_ANGLE / 2) / SEG_ANGLE);
    let flapperAngle = 0;
    let lastFrameTime = 0;

    const finish = () => {
      currentAngleRef.current = endAngle;
      if (wheelGroupRef.current) {
        wheelGroupRef.current.style.transform = `rotate(${endAngle.toFixed(2)}deg)`;
      }
      if (flapperRef.current) {
        flapperRef.current.style.transform = 'rotate(0deg)';
      }
      setLiveCenterNum(spinCommand.targetNumber);
      setIsSpinning(false);

      const rect = containerRef.current?.getBoundingClientRect();
      const center = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 };

      onCompleteRef.current?.(spinCommand.targetNumber, center);
    };

    const animate = (now: number) => {
      if (!startTime) {
        startTime = now;
        lastFrameTime = now;
      }
      const rawDt = (now - lastFrameTime) / 1000;
      const dt = Math.min(rawDt, 0.05);
      lastFrameTime = now;

      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Quintic ease-out for authentic heavy brass casino wheel deceleration
      const eased = 1 - Math.pow(1 - t, 4.2);
      const angle = startAngle + totalDelta * eased;

      // Normalized angular speed (derivative of ease curve)
      const speedRatio = Math.pow(1 - t, 3.2);

      currentAngleRef.current = angle;
      if (wheelGroupRef.current) {
        wheelGroupRef.current.style.transform = `rotate(${angle.toFixed(2)}deg)`;
      }

      // Detect brass peg crossing every 36 deg
      const pegIndex = Math.floor((angle + SEG_ANGLE / 2) / SEG_ANGLE);
      if (pegIndex !== prevPegIndex) {
        prevPegIndex = pegIndex;
        if (!reducedMotion) {
          soundEngine.playPegTick(speedRatio);
          flapperAngle = -24 * (0.45 + 0.55 * speedRatio);
        }
        setLiveCenterNum(segmentUnderPointer(angle));
      }

      // Spring-damp the brass flapper back to vertical
      if (flapperRef.current) {
        flapperAngle *= Math.pow(0.0005, dt);
        if (Math.abs(flapperAngle) < 0.2) flapperAngle = 0;
        flapperRef.current.style.transform = `rotate(${flapperAngle.toFixed(1)}deg)`;
      }

      if (t < 1) {
        rafId = requestAnimationFrame(animate);
      } else {
        finish();
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [spinCommand]);

  const centerInfo = liveCenterNum !== null ? getWingoNumberInfo(liveCenterNum) : null;

  return (
    <div
      ref={containerRef}
      className={`relative select-none flex items-center justify-center ${sizeClass}`}
    >
      {/* Subtle warm radial brass halo behind wheel */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(229,185,75,0.22) 0%, rgba(229,185,75,0.06) 55%, transparent 74%)',
        }}
      />

      <svg
        viewBox="0 0 400 400"
        className="h-full w-full overflow-visible drop-shadow-[0_18px_36px_rgba(0,0,0,0.68)]"
        role="img"
        aria-label={
          liveCenterNum !== null
            ? `Wingo lottery wheel showing number ${liveCenterNum}`
            : 'Wingo 10-segment lottery wheel'
        }
      >
        <defs>
          <linearGradient id="brassRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8e3a1" />
            <stop offset="32%" stopColor="#d4a63a" />
            <stop offset="68%" stopColor="#8f6718" />
            <stop offset="100%" stopColor="#f3d689" />
          </linearGradient>

          <linearGradient id="brassDark" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#423110" />
            <stop offset="100%" stopColor="#1b1407" />
          </linearGradient>

          <radialGradient id="hubBg" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#1b2b26" />
            <stop offset="75%" stopColor="#0b1512" />
            <stop offset="100%" stopColor="#060c0a" />
          </radialGradient>

          <radialGradient id="enamelGreen" cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor="#14b882" />
            <stop offset="100%" stopColor="#065f46" />
          </radialGradient>

          <radialGradient id="enamelRed" cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#881337" />
          </radialGradient>

          <radialGradient id="enamelViolet" cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#581c87" />
          </radialGradient>
        </defs>

        {/* Stationary Outer Brass Bezel */}
        <circle cx="200" cy="200" r="192" fill="url(#brassDark)" stroke="url(#brassRim)" strokeWidth="6" />
        <circle cx="200" cy="200" r="181" fill="none" stroke="rgba(248,227,161,0.35)" strokeWidth="1" />

        {/* Rotating 10-Segment Enamel Rotor */}
        <g
          ref={wheelGroupRef}
          style={{
            transformOrigin: '200px 200px',
            willChange: 'transform',
          }}
        >
          {SEGMENTS.map((num) => {
            const centerDeg = num * SEG_ANGLE;
            const startDeg = centerDeg - SEG_ANGLE / 2;
            const endDeg = centerDeg + SEG_ANGLE / 2;
            const info = getWingoNumberInfo(num);
            const isSplit = num === 0 || num === 5;
            const isHighlighted = !isSpinning && highlightedNumber === num;
            const isPredictedHint = !isSpinning && predictedHintNumber === num && highlightedNumber !== num;

            const fillUrl =
              info.primaryColor === 'GREEN'
                ? 'url(#enamelGreen)'
                : info.primaryColor === 'RED'
                  ? 'url(#enamelRed)'
                  : 'url(#enamelViolet)';

            const textPos = polarToCartesian(200, 200, 134, centerDeg);
            const subPos = polarToCartesian(200, 200, 102, centerDeg);

            return (
              <g key={num}>
                {isSplit ? (
                  <>
                    {/* Left half violet, right half red (0) or green (5) */}
                    <path
                      d={describeWedge(200, 200, 177, 74, startDeg, centerDeg)}
                      fill="url(#enamelViolet)"
                      stroke="rgba(248,227,161,0.55)"
                      strokeWidth="1.2"
                    />
                    <path
                      d={describeWedge(200, 200, 177, 74, centerDeg, endDeg)}
                      fill={num === 0 ? 'url(#enamelRed)' : 'url(#enamelGreen)'}
                      stroke="rgba(248,227,161,0.55)"
                      strokeWidth="1.2"
                    />
                  </>
                ) : (
                  <path
                    d={describeWedge(200, 200, 177, 74, startDeg, endDeg)}
                    fill={fillUrl}
                    stroke="rgba(248,227,161,0.55)"
                    strokeWidth="1.2"
                  />
                )}

                {/* Highlight glow overlay for landed winner or AI hint */}
                {isHighlighted && (
                  <path
                    d={describeWedge(200, 200, 177, 74, startDeg, endDeg)}
                    fill="rgba(255, 241, 184, 0.24)"
                    stroke="#ffe58f"
                    strokeWidth="3"
                  />
                )}
                {isPredictedHint && (
                  <path
                    d={describeWedge(200, 200, 177, 74, startDeg, endDeg)}
                    fill="rgba(229, 185, 75, 0.14)"
                    stroke="#e5b94b"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                )}

                {/* Segment Number */}
                <text
                  x={textPos.x}
                  y={textPos.y}
                  fill="#fffdf5"
                  fontSize="28"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${centerDeg}, ${textPos.x}, ${textPos.y})`}
                  style={{ textShadow: '0 2px 4px rgba(0,0,0,0.65)' }}
                >
                  {num}
                </text>

                {/* Subtle B/S indicator inside each wedge */}
                <text
                  x={subPos.x}
                  y={subPos.y}
                  fill="rgba(255, 248, 225, 0.78)"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="var(--font-sans)"
                  letterSpacing="0.08em"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${centerDeg}, ${subPos.x}, ${subPos.y})`}
                >
                  {num >= 5 ? 'BIG' : 'SML'}
                </text>
              </g>
            );
          })}

          {/* Inner decorative gold ring */}
          <circle cx="200" cy="200" r="82" fill="none" stroke="rgba(248,227,161,0.45)" strokeWidth="1.5" />

          {/* 10 Brass Perimeter Pegs at segment boundaries */}
          {SEGMENTS.map((num) => {
            const pegDeg = num * SEG_ANGLE - SEG_ANGLE / 2;
            const pos = polarToCartesian(200, 200, 175, pegDeg);
            return (
              <g key={`peg-${num}`}>
                <circle cx={pos.x} cy={pos.y} r="5.2" fill="#2c2008" />
                <circle cx={pos.x} cy={pos.y} r="3.6" fill="url(#brassRim)" />
              </g>
            );
          })}
        </g>

        {/* Stationary Center Brass & Obsidian Medallion Hub */}
        <circle cx="200" cy="200" r="74" fill="url(#hubBg)" stroke="url(#brassRim)" strokeWidth="5" />
        <circle cx="200" cy="200" r="65" fill="none" stroke="rgba(248,227,161,0.22)" strokeWidth="1" />

        {/* Subtle color accent arc inside hub when result is active */}
        {centerInfo && (
          <circle
            cx="200"
            cy="200"
            r="61"
            fill="none"
            stroke={centerInfo.hex}
            strokeOpacity="0.65"
            strokeWidth="2.5"
          />
        )}

        <text
          x="200"
          y="192"
          fill={centerInfo ? '#fff7d6' : '#e5b94b'}
          fontSize="48"
          fontWeight="700"
          fontFamily="var(--font-mono)"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {liveCenterNum !== null ? liveCenterNum : '?'}
        </text>
        <text
          x="200"
          y="232"
          fill="#cbb882"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="var(--font-sans)"
          letterSpacing="0.14em"
          textAnchor="middle"
        >
          {statusLabel}
        </text>

        {/* Sculpted Top Brass Pointer Flapper with Pivot */}
        <g transform="translate(200, 10)">
          <path
            ref={flapperRef}
            d="M -12 -6 L 12 -6 L 3 28 Q 0 33 -3 28 Z"
            fill="url(#brassRim)"
            stroke="#3a2909"
            strokeWidth="1.5"
            style={{
              transformOrigin: '0px 0px',
              willChange: 'transform',
            }}
          />
          <circle cx="0" cy="-2" r="7" fill="#2a1e07" stroke="#f8e3a1" strokeWidth="2" />
          <circle cx="0" cy="-2" r="2.5" fill="#fff5cc" />
        </g>
      </svg>
    </div>
  );
}
