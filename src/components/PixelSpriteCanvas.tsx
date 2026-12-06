import React, { useEffect, useRef } from 'react';

interface PixelSpriteCanvasProps {
  grid: string[][];
  onionGrid?: string[][];
  size?: number;
  className?: string;
  showChecker?: boolean;
}

const PixelSpriteCanvasInner: React.FC<PixelSpriteCanvasProps> = ({
  grid,
  onionGrid,
  size = 64,
  className = '',
  showChecker = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rows = grid.length || 16;
  const cols = grid[0]?.length || 16;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, cols, rows);

    if (showChecker) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#131823' : '#19202e';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    if (onionGrid) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const c = onionGrid[y]?.[x];
          if (c) {
            ctx.fillStyle = c;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      ctx.restore();
    }

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const color = grid[y]?.[x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }, [grid, onionGrid, rows, cols, showChecker]);

  return (
    <canvas
      ref={canvasRef}
      width={cols}
      height={rows}
      style={{
        width: size,
        height: size,
        imageRendering: 'pixelated',
      }}
      className={className}
    />
  );
};

// Memoised: on the map dozens of sprites re-rendered on every hover / camera move otherwise.
export const PixelSpriteCanvas = React.memo(PixelSpriteCanvasInner);
