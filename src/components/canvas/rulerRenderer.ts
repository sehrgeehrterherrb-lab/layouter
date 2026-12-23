import type Konva from 'konva';
import type { RulerAutoResult } from '../../utils/rulerGeometry';
import { formatSmartMm } from '../../utils/units';
import type { RulerMeasureState } from './types';

/**
 * Zeichnet das PowerToys-Lineal (Auto-Abstände + Punkt-zu-Punkt-Messung)
 * imperativ im Zero-Render Konva-Shape sceneFunc.
 */
export function drawPowerToysRuler(
  ctx: Konva.Context,
  scale: number,
  auto: RulerAutoResult | null,
  measure: RulerMeasureState | null,
): void {
  if (!auto && !measure) return;

  const invS = 1 / scale;
  const fontSize = 11.5 * invS;
  const fontSpec = `bold ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;

  const drawPill = (
    cx: number,
    cy: number,
    text: string,
    bg: string,
    border = 'rgba(255,255,255,0.9)',
  ) => {
    ctx.save();
    ctx.font = fontSpec;
    const textW = ctx.measureText(text).width;
    const padX = 6 * invS;
    const pillW = textW + padX * 2;
    const pillH = 18 * invS;
    const r = 4 * invS;
    const x = cx - pillW / 2;
    const y = cy - pillH / 2;

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + pillW - r, y);
    ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
    ctx.lineTo(x + pillW, y + pillH - r);
    ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
    ctx.lineTo(x + r, y + pillH);
    ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2 * invS;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5 * invS);
    ctx.restore();
    return pillW;
  };

  // 1) PowerToys Auto-Abstand (beim Drüberfahren)
  if (auto) {
    const tick = 6 * invS;

    // Hervorhebung des gehoverten Objekts im Objekt-Abstands-Modus
    if (auto.mode === 'object' && auto.hoveredBox) {
      const b = auto.hoveredBox;
      ctx.save();
      ctx.fillStyle = 'rgba(225, 29, 72, 0.08)';
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 1.6 * invS;
      ctx.setLineDash([5 * invS, 3 * invS]);
      ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.restore();
    }

    for (const line of auto.lines) {
      ctx.save();
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = (line.bothBounded ? 1.8 : 1.4) * invS;
      if (!line.bothBounded) {
        ctx.globalAlpha = 0.8;
        ctx.setLineDash([5 * invS, 4 * invS]);
      }
      ctx.beginPath();
      ctx.moveTo(line.x1, line.y1);
      ctx.lineTo(line.x2, line.y2);
      ctx.stroke();

      // End-Markierungen (Ticks) direkt an den getroffenen Kanten
      ctx.setLineDash([]);
      ctx.lineWidth = 1.8 * invS;
      ctx.beginPath();
      if (line.orientation === 'h') {
        const leftIsEdge =
          line.bothBounded || Math.abs(line.x1 - auto.cursorX) > 2;
        const rightIsEdge =
          line.bothBounded || Math.abs(line.x2 - auto.cursorX) > 2;
        if (leftIsEdge) {
          ctx.moveTo(line.x1, line.y1 - tick);
          ctx.lineTo(line.x1, line.y1 + tick);
        }
        if (rightIsEdge) {
          ctx.moveTo(line.x2, line.y2 - tick);
          ctx.lineTo(line.x2, line.y2 + tick);
        }
      } else {
        const topIsEdge =
          line.bothBounded || Math.abs(line.y1 - auto.cursorY) > 2;
        const bottomIsEdge =
          line.bothBounded || Math.abs(line.y2 - auto.cursorY) > 2;
        if (topIsEdge) {
          ctx.moveTo(line.x1 - tick, line.y1);
          ctx.lineTo(line.x1 + tick, line.y1);
        }
        if (bottomIsEdge) {
          ctx.moveTo(line.x2 - tick, line.y2);
          ctx.lineTo(line.x2 + tick, line.y2);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Maß-Badge sauber versetzt (keine Überlappung zwischen H & V am Fadenkreuz)
      const label =
        line.bothBounded && auto.mode === 'space'
          ? `${line.orientation === 'h' ? '↔' : '↕'} ${formatSmartMm(line.distanceMm)}`
          : formatSmartMm(line.distanceMm);

      const midX = (line.x1 + line.x2) / 2;
      const midY = (line.y1 + line.y2) / 2;

      if (line.orientation === 'h') {
        drawPill(midX, midY - 13 * invS, label, '#be123c');
      } else {
        ctx.save();
        ctx.font = fontSpec;
        const estW = ctx.measureText(label).width + 12 * invS;
        ctx.restore();
        drawPill(midX + estW / 2 + 8 * invS, midY, label, '#be123c');
      }
    }

    // Kleiner Mittelpunkt-Punkt am Cursor im Freiraum-Modus
    if (auto.mode === 'space') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(auto.cursorX, auto.cursorY, 3.5 * invS, 0, Math.PI * 2);
      ctx.fillStyle = '#e11d48';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4 * invS;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2) Punkt-zu-Punkt-Messung (live beim Ziehen oder angepinnt nach Loslassen)
  if (measure) {
    const dx = measure.x2 - measure.x1;
    const dy = measure.y2 - measure.y1;
    const dist = Math.hypot(dx, dy);
    const mainColor = measure.dragging ? '#e11d48' : '#4f46e5';
    const pillBg = measure.dragging ? '#be123c' : '#312e81';

    if (dist >= 1) {
      const isDiagonal = Math.abs(dx) >= 20 && Math.abs(dy) >= 20;

      // ΔX / ΔY Katheten-Hilfslinien bei schrägen Messungen
      if (isDiagonal) {
        ctx.save();
        ctx.strokeStyle = mainColor;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.2 * invS;
        ctx.setLineDash([4 * invS, 4 * invS]);
        ctx.beginPath();
        ctx.moveTo(measure.x1, measure.y1);
        ctx.lineTo(measure.x2, measure.y1);
        ctx.lineTo(measure.x2, measure.y2);
        ctx.stroke();
        ctx.restore();
      }

      // Haupt-Messlinie
      ctx.save();
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.2 * invS;
      ctx.beginPath();
      ctx.moveTo(measure.x1, measure.y1);
      ctx.lineTo(measure.x2, measure.y2);
      ctx.stroke();

      // Senkrechte End-Ticks
      const nx = -dy / dist;
      const ny = dx / dist;
      const tickLen = 7 * invS;
      ctx.lineWidth = 2 * invS;
      ctx.beginPath();
      ctx.moveTo(measure.x1 - nx * tickLen, measure.y1 - ny * tickLen);
      ctx.lineTo(measure.x1 + nx * tickLen, measure.y1 + ny * tickLen);
      ctx.moveTo(measure.x2 - nx * tickLen, measure.y2 - ny * tickLen);
      ctx.lineTo(measure.x2 + nx * tickLen, measure.y2 + ny * tickLen);
      ctx.stroke();
      ctx.restore();

      // Badge mit Länge (+ ΔX, ΔY & Winkel bei Diagonalen)
      const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
      const normDeg = angleDeg > 90 ? 180 - angleDeg : angleDeg;
      const roundedDeg = Math.round(normDeg * 10) / 10;
      const degStr =
        Math.abs(roundedDeg - Math.round(roundedDeg)) < 0.05
          ? `${Math.round(roundedDeg)}°`
          : `${roundedDeg.toFixed(1).replace('.', ',')}°`;

      const mainLabel = isDiagonal
        ? `${formatSmartMm(dist)}  (ΔX ${formatSmartMm(Math.abs(dx))} · ΔY ${formatSmartMm(Math.abs(dy))} · ${degStr})`
        : formatSmartMm(dist);

      const mx = (measure.x1 + measure.x2) / 2;
      const my = (measure.y1 + measure.y2) / 2;
      const offDir = ny < 0 ? 1 : -1;
      drawPill(
        mx + nx * offDir * 16 * invS,
        my + ny * offDir * 16 * invS,
        mainLabel,
        pillBg,
      );
    }

    // Start- & Endpunkt-Marker (grün bei Objekt-Fang)
    const pts: [number, number, boolean][] = [
      [measure.x1, measure.y1, measure.snappedStart],
      [measure.x2, measure.y2, measure.snappedEnd],
    ];
    for (const [px, py, snapped] of pts) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, (snapped ? 5.5 : 4) * invS, 0, Math.PI * 2);
      ctx.fillStyle = snapped ? '#10b981' : mainColor;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6 * invS;
      ctx.stroke();
      ctx.restore();
    }
  }
}
