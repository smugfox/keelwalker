import { useEffect, useRef } from 'react';
import type { Stats } from '../stats';

const describe = (s: Readonly<Stats>): string =>
  [
    `fps        ${s.fps.toFixed(0)}`,
    `sim step   ${s.simMs.toFixed(2)} ms (max ${s.simMaxMs.toFixed(2)})`,
    `draw calls ${s.drawCalls}`,
    `triangles  ${s.triangles.toLocaleString('en-US')}`,
    `memory     ${s.memoryMb === null ? 'not reported' : `${s.memoryMb.toFixed(0)} MB`}`,
    `resolution ${s.pixelRatio.toFixed(2)}x (${s.drawWidth}×${s.drawHeight})`,
  ].join('\n');

/** Writes through a ref a few times a second. React renders it once. */
export const DebugOverlay = ({ stats }: { stats: Readonly<Stats> }) => {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const write = (): void => {
      if (ref.current) ref.current.textContent = describe(stats);
    };
    write();
    const timer = setInterval(write, 250);
    return () => clearInterval(timer);
  }, [stats]);
  return <pre ref={ref} className="debug" data-testid="debug" />;
};
