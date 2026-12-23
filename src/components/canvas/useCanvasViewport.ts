import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type Konva from 'konva';
import { useLayoutStore } from '../../store/useLayoutStore';
import { computeAutoContentBoundsMm } from '../../utils/planExport';
import { DEFAULT_SCALE, MAX_SCALE, MIN_SCALE } from './types';

interface UseCanvasViewportParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  stageRef: React.RefObject<Konva.Stage | null>;
  floorPlanImageDataUrl: string | undefined;
  isZoneTool: boolean;
  zoneBrushRadiusCells: number;
  setZoneBrushRadiusCells: (radius: number) => void;
  onWindowBlurExtra: () => void;
}

export function useCanvasViewport({
  containerRef,
  stageRef,
  floorPlanImageDataUrl,
  isZoneTool,
  zoneBrushRadiusCells,
  setZoneBrushRadiusCells,
  onWindowBlurExtra,
}: UseCanvasViewportParams) {
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [stagePos, setStagePos] = useState({ x: 120, y: 120 });

  const [isSpaceDown, setIsSpaceDown] = useState(false);
  const [isAltDown, setIsAltDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; stageX: number; stageY: number } | null>(null);
  const [floorPlanImg, setFloorPlanImg] = useState<HTMLImageElement | null>(null);

  const onBlurRef = useRef(onWindowBlurExtra);
  onBlurRef.current = onWindowBlurExtra;

  // Grundriss-Bild laden
  useEffect(() => {
    if (!floorPlanImageDataUrl) {
      setFloorPlanImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setFloorPlanImg(img);
    img.src = floorPlanImageDataUrl;
  }, [floorPlanImageDataUrl]);

  // Container-Größe beobachten
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setStageSize({
          width: Math.max(200, Math.floor(rect.width)),
          height: Math.max(200, Math.floor(rect.height)),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [containerRef]);

  // Space & Alt Tasten
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (e.code === 'Space' && !inInput) {
        e.preventDefault();
        setIsSpaceDown(true);
      }
      if (e.key === 'Alt') setIsAltDown(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setIsSpaceDown(false);
      if (e.key === 'Alt') setIsAltDown(false);
    };
    const onBlur = () => {
      setIsSpaceDown(false);
      setIsAltDown(false);
      setIsPanning(false);
      onBlurRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const resetView = useCallback(() => {
    const state = useLayoutStore.getState();
    const fp = state.project.floorPlan;
    if (fp.imageWidthPx && fp.imageHeightPx && fp.pxPerMm) {
      const wMm = fp.imageWidthPx / fp.pxPerMm;
      const hMm = fp.imageHeightPx / fp.pxPerMm;
      const fitScale = Math.min(
        (stageSize.width - 80) / wMm,
        (stageSize.height - 80) / hMm,
      );
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitScale));
      setScale(clamped);
      setStagePos({
        x: (stageSize.width - wMm * clamped) / 2 - fp.offsetX * clamped,
        y: (stageSize.height - hMm * clamped) / 2 - fp.offsetY * clamped,
      });
    } else {
      const hasAnyContent =
        state.project.items.length > 0 ||
        (state.project.polygons?.length ?? 0) > 0 ||
        state.project.dimensions.length > 0 ||
        (state.project.annotations?.length ?? 0) > 0 ||
        state.project.zones.definitions.length > 0;
      if (!hasAnyContent) {
        setScale(DEFAULT_SCALE);
        setStagePos({
          x: stageSize.width / 2 - 5000 * DEFAULT_SCALE,
          y: stageSize.height / 2 - 3000 * DEFAULT_SCALE,
        });
        return;
      }
      const bounds = computeAutoContentBoundsMm(state.project, state.resolveTemplate, {
        includeFloorPlan: true,
        includeZones: true,
        includeDimensions: true,
      });
      const fitScale = Math.min(
        (stageSize.width - 80) / Math.max(1000, bounds.width),
        (stageSize.height - 80) / Math.max(1000, bounds.height),
      );
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitScale));
      setScale(clamped);
      setStagePos({
        x: (stageSize.width - bounds.width * clamped) / 2 - bounds.x * clamped,
        y: (stageSize.height - bounds.height * clamped) / 2 - bounds.y * clamped,
      });
    }
  }, [stageSize.height, stageSize.width]);

  const getViewportCenterMm = useCallback(() => {
    return {
      x: Math.round((stageSize.width / 2 - stagePos.x) / scale),
      y: Math.round((stageSize.height / 2 - stagePos.y) / scale),
    };
  }, [scale, stagePos.x, stagePos.y, stageSize.height, stageSize.width]);

  const getPointerWorldMm = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;
    return {
      x: (pointer.x - stagePos.x) / scale,
      y: (pointer.y - stagePos.y) / scale,
    };
  }, [scale, stagePos.x, stagePos.y, stageRef]);

  const handleWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();

      // Shift + Mausrad ändert im Zonen-Modus die Pinselgröße!
      if (isZoneTool && e.evt.shiftKey) {
        const delta = e.evt.deltaY > 0 ? -1 : 1;
        setZoneBrushRadiusCells(zoneBrushRadiusCells + delta);
        return;
      }

      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const scaleBy = 1.12;
      const direction = e.evt.deltaY > 0 ? -1 : 1;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, direction > 0 ? scale * scaleBy : scale / scaleBy),
      );

      const mousePointTo = {
        x: (pointer.x - stagePos.x) / scale,
        y: (pointer.y - stagePos.y) / scale,
      };

      setScale(nextScale);
      setStagePos({
        x: pointer.x - mousePointTo.x * nextScale,
        y: pointer.y - mousePointTo.y * nextScale,
      });
    },
    [isZoneTool, scale, setZoneBrushRadiusCells, stagePos.x, stagePos.y, stageRef, zoneBrushRadiusCells],
  );

  const startPan = useCallback(
    (clientX: number, clientY: number) => {
      setIsPanning(true);
      panStartRef.current = {
        x: clientX,
        y: clientY,
        stageX: stagePos.x,
        stageY: stagePos.y,
      };
    },
    [stagePos.x, stagePos.y],
  );

  const movePan = useCallback(
    (clientX: number, clientY: number): boolean => {
      if (!isPanning || !panStartRef.current) return false;
      const dx = clientX - panStartRef.current.x;
      const dy = clientY - panStartRef.current.y;
      setStagePos({
        x: panStartRef.current.stageX + dx,
        y: panStartRef.current.stageY + dy,
      });
      return true;
    },
    [isPanning],
  );

  const stopPan = useCallback(() => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }
  }, [isPanning]);

  return {
    stageSize,
    scale,
    stagePos,
    isSpaceDown,
    isAltDown,
    isPanning,
    floorPlanImg,
    resetView,
    getViewportCenterMm,
    getPointerWorldMm,
    handleWheel,
    startPan,
    movePan,
    stopPan,
  };
}
