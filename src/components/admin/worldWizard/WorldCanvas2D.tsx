import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crosshair, Maximize2, Minus, Plus, X } from 'lucide-react';
import type {
  PolygonPoint2D,
  PortalDefinition,
  WorldMapDefinition,
  WorldZoneDefinition,
  ZoneBossPlacementDefinition,
  ZoneMobSpawnDefinition,
} from '../../../data/worldManifest';
import {
  CHUNK_SIZE_M,
  getMapThemeColors,
  hasPolygonSelfIntersection2D,
  isPointInMap2D,
  isPointInZone2D,
  polygonCentroid,
  snapCoord,
  translatePolygon,
} from './wizardGeometry';

export type WizardToolMode =
  | 'SELECT'
  | 'PAN'
  | 'DRAW_MAP_POLY'
  | 'DRAW_ZONE_POLY'
  | 'PLACE_BOSS'
  | 'PLACE_PORTAL'
  | 'PICK_PORTAL_DEST'
  | 'DRAW_MOB_SPAWN_POLY';

export type SelectedEntity =
  | { type: 'map'; id: string }
  | { type: 'zone'; id: string }
  | { type: 'boss'; id: string }
  | { type: 'portal'; id: string }
  | { type: 'mobSpawn'; id: string }
  | null;

export interface CanvasViewport {
  cx: number;
  cz: number;
  zoom: number; // pixels per meter
}

export interface CanvasLayers {
  grid64: boolean;
  blendHalo: boolean;
  zones: boolean;
  bosses: boolean;
  portals: boolean;
  mobAreas: boolean;
}

interface WorldCanvas2DProps {
  maps: WorldMapDefinition[];
  zones: WorldZoneDefinition[];
  zoneMobSpawns: ZoneMobSpawnDefinition[];
  zoneBossPlacements: ZoneBossPlacementDefinition[];
  portals: PortalDefinition[];
  viewport: CanvasViewport;
  onViewportChange: React.Dispatch<React.SetStateAction<CanvasViewport>>;
  toolMode: WizardToolMode;
  snapStep: number;
  layers: CanvasLayers;
  selected: SelectedEntity;
  onSelect: (sel: SelectedEntity) => void;
  errorEntityIds: Set<string>;
  focusedErrorKey: string | null;
  drawingPoints: PolygonPoint2D[];
  onDrawingPointsChange: React.Dispatch<React.SetStateAction<PolygonPoint2D[]>>;
  onFinishDrawingPolygon: (pts: PolygonPoint2D[]) => void;
  onCancelDrawing: () => void;
  onBeginDragTx: () => void;
  onEndDragTx: () => void;
  onUpdateMapTransient: (mapId: string, updater: (m: WorldMapDefinition) => WorldMapDefinition) => void;
  onUpdateZoneTransient: (zoneId: string, updater: (z: WorldZoneDefinition) => WorldZoneDefinition) => void;
  onUpdateBossTransient: (
    bossId: string,
    updater: (b: ZoneBossPlacementDefinition) => ZoneBossPlacementDefinition
  ) => void;
  onUpdatePortalTransient: (portalId: string, updater: (p: PortalDefinition) => PortalDefinition) => void;
  onUpdateMobSpawnTransient: (
    spawnId: string,
    updater: (s: ZoneMobSpawnDefinition) => ZoneMobSpawnDefinition
  ) => void;
  onCommitVertexChange: () => void;
  onPlaceBossAt: (x: number, z: number, zoneId: string | null) => void;
  onPlacePortalAt: (x: number, z: number, zoneId: string | null) => void;
  onPickPortalDest: (x: number, z: number, mapId: string | null) => void;
  onFitAll: () => void;
}

type DragState =
  | { kind: 'pan'; startClientX: number; startClientY: number; startCx: number; startCz: number }
  | {
      kind: 'map_move';
      id: string;
      startWorld: PolygonPoint2D;
      origX: number;
      origZ: number;
      origPoly: PolygonPoint2D[];
    }
  | {
      kind: 'map_resize';
      id: string;
      axis: 'e' | 's' | 'se';
      origX: number;
      origZ: number;
      origW: number;
      origH: number;
    }
  | { kind: 'map_vertex'; id: string; index: number }
  | {
      kind: 'zone_move';
      id: string;
      startWorld: PolygonPoint2D;
      origX: number;
      origZ: number;
      origPoly: PolygonPoint2D[];
    }
  | { kind: 'zone_radius'; id: string; centerX: number; centerZ: number }
  | { kind: 'zone_vertex'; id: string; index: number }
  | { kind: 'boss_move'; id: string }
  | { kind: 'boss_radius'; id: string; arenaX: number; arenaZ: number }
  | { kind: 'portal_move'; id: string }
  | { kind: 'mob_spawn_vertex'; id: string; index: number }
  | null;

function pointsToSvgStr(pts: PolygonPoint2D[]): string {
  return pts.map((p) => `${p.x},${p.z}`).join(' ');
}

export function WorldCanvas2D({
  maps,
  zones,
  zoneMobSpawns,
  zoneBossPlacements,
  portals,
  viewport,
  onViewportChange,
  toolMode,
  snapStep,
  layers,
  selected,
  onSelect,
  errorEntityIds,
  focusedErrorKey,
  drawingPoints,
  onDrawingPointsChange,
  onFinishDrawingPolygon,
  onCancelDrawing,
  onBeginDragTx,
  onEndDragTx,
  onUpdateMapTransient,
  onUpdateZoneTransient,
  onUpdateBossTransient,
  onUpdatePortalTransient,
  onUpdateMobSpawnTransient,
  onCommitVertexChange,
  onPlaceBossAt,
  onPlacePortalAt,
  onPickPortalDest,
  onFitAll,
}: WorldCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState({ width: 960, height: 640 });
  const [cursorWorld, setCursorWorld] = useState<PolygonPoint2D>({ x: 0, z: 0 });
  const dragRef = useRef<DragState>(null);
  const spaceHeldRef = useRef(false);

  // Resize observer for responsive Desktop/Tablet layout
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 100 && height > 100) {
          setSize({ width: Math.round(width), height: Math.round(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track Spacebar for temporary pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): PolygonPoint2D => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, z: 0 };
      const rect = svg.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = viewport.cx + (sx - size.width / 2) / viewport.zoom;
      const wz = viewport.cz + (sy - size.height / 2) / viewport.zoom;
      return { x: Math.round(wx * 10) / 10, z: Math.round(wz * 10) / 10 };
    },
    [viewport, size]
  );

  // Visible world bounds for 64m chunk grid
  const viewBox = useMemo(() => {
    const w = size.width / viewport.zoom;
    const h = size.height / viewport.zoom;
    const minX = viewport.cx - w / 2;
    const minZ = viewport.cz - h / 2;
    return { minX, minZ, w, h, maxX: minX + w, maxZ: minZ + h };
  }, [size, viewport]);

  const gridLines = useMemo(() => {
    if (!layers.grid64) return { xs: [] as number[], zs: [] as number[] };
    const startX = Math.floor(viewBox.minX / CHUNK_SIZE_M) * CHUNK_SIZE_M;
    const endX = Math.ceil(viewBox.maxX / CHUNK_SIZE_M) * CHUNK_SIZE_M;
    const startZ = Math.floor(viewBox.minZ / CHUNK_SIZE_M) * CHUNK_SIZE_M;
    const endZ = Math.ceil(viewBox.maxZ / CHUNK_SIZE_M) * CHUNK_SIZE_M;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let x = startX; x <= endX && xs.length < 80; x += CHUNK_SIZE_M) xs.push(x);
    for (let z = startZ; z <= endZ && zs.length < 80; z += CHUNK_SIZE_M) zs.push(z);
    return { xs, zs };
  }, [layers.grid64, viewBox]);

  const sortedMaps = useMemo(
    () => [...maps].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [maps]
  );

  const isDrawingMode =
    toolMode === 'DRAW_MAP_POLY' ||
    toolMode === 'DRAW_ZONE_POLY' ||
    toolMode === 'DRAW_MOB_SPAWN_POLY';

  const invScale = 1 / viewport.zoom;
  const handleR = Math.max(2.5, 6 * invScale);
  const strokeThin = Math.max(0.6, 1.4 * invScale);
  const strokeMed = Math.max(1.0, 2.2 * invScale);
  const fontSmall = Math.max(4, 11 * invScale);
  const fontMed = Math.max(5, 13 * invScale);

  const findZoneAt = useCallback(
    (pt: PolygonPoint2D): WorldZoneDefinition | null => {
      for (let i = zones.length - 1; i >= 0; i--) {
        if (isPointInZone2D(pt, zones[i])) return zones[i];
      }
      return null;
    },
    [zones]
  );

  const findMapAt = useCallback(
    (pt: PolygonPoint2D): WorldMapDefinition | null => {
      for (let i = sortedMaps.length - 1; i >= 0; i--) {
        if (isPointInMap2D(pt, sortedMaps[i])) return sortedMaps[i];
      }
      return null;
    },
    [sortedMaps]
  );

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const worldBefore = screenToWorld(e.clientX, e.clientY);
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    onViewportChange((prev) => {
      const nextZoom = Math.max(0.25, Math.min(8, prev.zoom * factor));
      const nextCx = worldBefore.x - (sx - size.width / 2) / nextZoom;
      const nextCz = worldBefore.z - (sy - size.height / 2) / nextZoom;
      return { cx: nextCx, cz: nextCz, zoom: nextZoom };
    });
  };

  const handleBgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const rawPt = screenToWorld(e.clientX, e.clientY);
    const pt = { x: snapCoord(rawPt.x, snapStep), z: snapCoord(rawPt.z, snapStep) };

    if (e.button === 1 || toolMode === 'PAN' || spaceHeldRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCx: viewport.cx,
        startCz: viewport.cz,
      };
      return;
    }

    if (e.button !== 0) return;

    if (isDrawingMode) {
      // Check if clicking near first point to close polygon
      if (drawingPoints.length >= 3) {
        const first = drawingPoints[0];
        const dist = Math.hypot(pt.x - first.x, pt.z - first.z);
        if (dist <= Math.max(6, 14 * invScale)) {
          onFinishDrawingPolygon(drawingPoints);
          return;
        }
      }
      onDrawingPointsChange((prev) => [...prev, pt]);
      return;
    }

    if (toolMode === 'PLACE_BOSS') {
      const hitZone = findZoneAt(pt);
      onPlaceBossAt(pt.x, pt.z, hitZone?.id || null);
      return;
    }

    if (toolMode === 'PLACE_PORTAL') {
      const hitZone = findZoneAt(pt);
      onPlacePortalAt(pt.x, pt.z, hitZone?.id || null);
      return;
    }

    if (toolMode === 'PICK_PORTAL_DEST') {
      const hitMap = findMapAt(pt);
      onPickPortalDest(pt.x, pt.z, hitMap?.id || null);
      return;
    }

    // In SELECT mode clicking empty background starts pan
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCx: viewport.cx,
      startCz: viewport.cz,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rawPt = screenToWorld(e.clientX, e.clientY);
    const snapped = { x: snapCoord(rawPt.x, snapStep), z: snapCoord(rawPt.z, snapStep) };
    setCursorWorld(snapped);

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      const dx = (e.clientX - drag.startClientX) / viewport.zoom;
      const dy = (e.clientY - drag.startClientY) / viewport.zoom;
      onViewportChange((prev) => ({ ...prev, cx: drag.startCx - dx, cz: drag.startCz - dy }));
      return;
    }

    if (drag.kind === 'map_move') {
      const dx = snapCoord(rawPt.x - drag.startWorld.x, snapStep);
      const dz = snapCoord(rawPt.z - drag.startWorld.z, snapStep);
      onUpdateMapTransient(drag.id, (m) => {
        if (m.shape === 'POLYGON' && drag.origPoly.length >= 3) {
          const moved = translatePolygon(drag.origPoly, dx, dz);
          const c = polygonCentroid(moved);
          return { ...m, originX: Math.round(c.x * 10) / 10, originZ: Math.round(c.z * 10) / 10, polygon: moved };
        }
        return { ...m, originX: drag.origX + dx, originZ: drag.origZ + dz };
      });
      return;
    }

    if (drag.kind === 'map_resize') {
      onUpdateMapTransient(drag.id, (m) => {
        let nextW = drag.origW;
        let nextH = drag.origH;
        if (drag.axis === 'e' || drag.axis === 'se') {
          nextW = Math.max(32, Math.round(Math.abs(snapped.x - drag.origX) * 2));
        }
        if (drag.axis === 's' || drag.axis === 'se') {
          nextH = Math.max(32, Math.round(Math.abs(snapped.z - drag.origZ) * 2));
        }
        if (m.shape === 'CIRCLE') {
          const d = Math.max(nextW, nextH);
          nextW = d;
          nextH = d;
        }
        return { ...m, width: nextW, height: nextH };
      });
      return;
    }

    if (drag.kind === 'map_vertex') {
      onUpdateMapTransient(drag.id, (m) => {
        const nextPoly = m.polygon.map((p, i) => (i === drag.index ? snapped : p));
        const c = polygonCentroid(nextPoly);
        return { ...m, originX: Math.round(c.x * 10) / 10, originZ: Math.round(c.z * 10) / 10, polygon: nextPoly };
      });
      return;
    }

    if (drag.kind === 'zone_move') {
      const dx = snapCoord(rawPt.x - drag.startWorld.x, snapStep);
      const dz = snapCoord(rawPt.z - drag.startWorld.z, snapStep);
      onUpdateZoneTransient(drag.id, (z) => {
        if (z.shape === 'POLYGON' && drag.origPoly.length >= 3) {
          const moved = translatePolygon(drag.origPoly, dx, dz);
          const c = polygonCentroid(moved);
          return { ...z, centerX: Math.round(c.x * 10) / 10, centerZ: Math.round(c.z * 10) / 10, polygon: moved };
        }
        return { ...z, centerX: drag.origX + dx, centerZ: drag.origZ + dz };
      });
      return;
    }

    if (drag.kind === 'zone_radius') {
      const r = Math.max(8, Math.round(Math.hypot(snapped.x - drag.centerX, snapped.z - drag.centerZ)));
      onUpdateZoneTransient(drag.id, (z) => ({ ...z, radius: r }));
      return;
    }

    if (drag.kind === 'zone_vertex') {
      onUpdateZoneTransient(drag.id, (z) => {
        const nextPoly = z.polygon.map((p, i) => (i === drag.index ? snapped : p));
        const c = polygonCentroid(nextPoly);
        return { ...z, centerX: Math.round(c.x * 10) / 10, centerZ: Math.round(c.z * 10) / 10, polygon: nextPoly };
      });
      return;
    }

    if (drag.kind === 'boss_move') {
      onUpdateBossTransient(drag.id, (b) => ({ ...b, arenaX: snapped.x, arenaZ: snapped.z }));
      return;
    }

    if (drag.kind === 'boss_radius') {
      const r = Math.max(4, Math.round(Math.hypot(snapped.x - drag.arenaX, snapped.z - drag.arenaZ)));
      onUpdateBossTransient(drag.id, (b) => ({ ...b, arenaRadius: r }));
      return;
    }

    if (drag.kind === 'portal_move') {
      onUpdatePortalTransient(drag.id, (p) => ({ ...p, posX: snapped.x, posZ: snapped.z }));
      return;
    }

    if (drag.kind === 'mob_spawn_vertex') {
      onUpdateMobSpawnTransient(drag.id, (sp) => ({
        ...sp,
        spawnAreaPolygon: sp.spawnAreaPolygon.map((p, i) => (i === drag.index ? snapped : p)),
      }));
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && drag.kind !== 'pan') {
      onEndDragTx();
    }
  };

  const startEntityDrag = (e: React.PointerEvent, state: DragState, selectEntity?: SelectedEntity) => {
    if (isDrawingMode || toolMode === 'PLACE_BOSS' || toolMode === 'PLACE_PORTAL' || toolMode === 'PICK_PORTAL_DEST' || toolMode === 'PAN') {
      return;
    }
    if (e.button !== 0 || spaceHeldRef.current) return;
    e.stopPropagation();
    if (selectEntity) onSelect(selectEntity);
    onBeginDragTx();
    dragRef.current = state;
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const insertMapVertex = (e: React.MouseEvent, mapId: string, afterIdx: number, mid: PolygonPoint2D) => {
    e.stopPropagation();
    onBeginDragTx();
    onUpdateMapTransient(mapId, (m) => {
      const next = [...m.polygon];
      next.splice(afterIdx + 1, 0, mid);
      return { ...m, polygon: next };
    });
    onCommitVertexChange();
  };

  const removeMapVertex = (e: React.MouseEvent, mapId: string, idx: number) => {
    e.stopPropagation();
    onBeginDragTx();
    onUpdateMapTransient(mapId, (m) => {
      if (m.polygon.length <= 3) return m;
      return { ...m, polygon: m.polygon.filter((_, i) => i !== idx) };
    });
    onCommitVertexChange();
  };

  const insertZoneVertex = (e: React.MouseEvent, zoneId: string, afterIdx: number, mid: PolygonPoint2D) => {
    e.stopPropagation();
    onBeginDragTx();
    onUpdateZoneTransient(zoneId, (z) => {
      const next = [...z.polygon];
      next.splice(afterIdx + 1, 0, mid);
      return { ...z, polygon: next };
    });
    onCommitVertexChange();
  };

  const removeZoneVertex = (e: React.MouseEvent, zoneId: string, idx: number) => {
    e.stopPropagation();
    onBeginDragTx();
    onUpdateZoneTransient(zoneId, (z) => {
      if (z.polygon.length <= 3) return z;
      return { ...z, polygon: z.polygon.filter((_, i) => i !== idx) };
    });
    onCommitVertexChange();
  };

  const cursorClass =
    toolMode === 'PAN'
      ? 'cursor-grab active:cursor-grabbing'
      : isDrawingMode || toolMode === 'PLACE_BOSS' || toolMode === 'PLACE_PORTAL' || toolMode === 'PICK_PORTAL_DEST'
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[540px] lg:h-[680px] rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 select-none"
      style={{ touchAction: 'none' }}
    >
      <svg
        ref={svgRef}
        data-testid="world-wizard-canvas"
        width={size.width}
        height={size.height}
        viewBox={`${viewBox.minX} ${viewBox.minZ} ${viewBox.w} ${viewBox.h}`}
        className={`w-full h-full block ${cursorClass}`}
        onWheel={handleWheel}
        onPointerDown={handleBgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => {
          if (isDrawingMode && drawingPoints.length >= 3) {
            onFinishDrawingPolygon(drawingPoints);
          }
        }}
      >
        <defs>
          <marker
            id="portal-arrow-head"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 Z" fill="#c084fc" />
          </marker>
          <marker
            id="portal-arrow-head-err"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 Z" fill="#ef4444" />
          </marker>
        </defs>

        {/* 1. 64x64m Chunk Grid */}
        {layers.grid64 && (
          <g className="pointer-events-none">
            {gridLines.xs.map((x) => (
              <g key={`gx-${x}`}>
                <line
                  x1={x}
                  y1={viewBox.minZ}
                  x2={x}
                  y2={viewBox.maxZ}
                  stroke={x === 0 ? '#57534e' : '#292524'}
                  strokeWidth={x === 0 ? strokeMed : strokeThin}
                />
                {viewport.zoom >= 0.45 && (
                  <text
                    x={x + 3 * invScale}
                    y={viewBox.minZ + 14 * invScale}
                    fill="#57534e"
                    fontSize={fontSmall * 0.85}
                    fontFamily="monospace"
                  >
                    {x}m
                  </text>
                )}
              </g>
            ))}
            {gridLines.zs.map((z) => (
              <g key={`gz-${z}`}>
                <line
                  x1={viewBox.minX}
                  y1={z}
                  x2={viewBox.maxX}
                  y2={z}
                  stroke={z === 0 ? '#57534e' : '#292524'}
                  strokeWidth={z === 0 ? strokeMed : strokeThin}
                />
                {viewport.zoom >= 0.45 && (
                  <text
                    x={viewBox.minX + 4 * invScale}
                    y={z - 3 * invScale}
                    fill="#57534e"
                    fontSize={fontSmall * 0.85}
                    fontFamily="monospace"
                  >
                    {z}m
                  </text>
                )}
              </g>
            ))}
          </g>
        )}

        {/* 2. Maps (sorted by sortOrder) */}
        {sortedMaps.map((m) => {
          const isSel = selected?.type === 'map' && selected.id === m.id;
          const hasErr = errorEntityIds.has(`map:${m.id}`);
          const isFocusedErr = focusedErrorKey === `map:${m.id}`;
          const theme = getMapThemeColors(m);
          const polySelfIntersect = m.shape === 'POLYGON' && hasPolygonSelfIntersection2D(m.polygon);
          const isRed = hasErr || polySelfIntersect;
          const strokeColor = isRed ? '#ef4444' : isSel ? '#fbbf24' : theme.stroke;
          const hw = m.width / 2;
          const hh = m.height / 2;
          const bw = Math.max(0, m.blendWidth || 0);
          const labelPt =
            m.shape === 'POLYGON' && m.polygon.length >= 3
              ? polygonCentroid(m.polygon)
              : { x: m.originX, z: m.originZ };

          return (
            <g
              key={m.id}
              data-entity-type="map"
              data-entity-id={m.id}
              data-validation-error={isRed ? 'true' : 'false'}
              onPointerDown={(e) =>
                startEntityDrag(
                  e,
                  {
                    kind: 'map_move',
                    id: m.id,
                    startWorld: screenToWorld(e.clientX, e.clientY),
                    origX: m.originX,
                    origZ: m.originZ,
                    origPoly: m.polygon.map((p) => ({ ...p })),
                  },
                  { type: 'map', id: m.id }
                )
              }
            >
              {/* Blend Width Outer Halo */}
              {layers.blendHalo && bw > 0 && (
                <>
                  {m.shape === 'CIRCLE' && (
                    <circle
                      cx={m.originX}
                      cy={m.originZ}
                      r={Math.max(hw, hh) + bw}
                      fill={theme.fill}
                      fillOpacity={0.08}
                      stroke={theme.stroke}
                      strokeOpacity={0.45}
                      strokeWidth={strokeThin}
                      strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                      className="pointer-events-none"
                    />
                  )}
                  {m.shape === 'ROUNDED_RECT' && (
                    <rect
                      x={m.originX - hw - bw}
                      y={m.originZ - hh - bw}
                      width={m.width + bw * 2}
                      height={m.height + bw * 2}
                      rx={Math.min(36, Math.min(hw, hh) * 0.25) + bw * 0.5}
                      fill={theme.fill}
                      fillOpacity={0.08}
                      stroke={theme.stroke}
                      strokeOpacity={0.45}
                      strokeWidth={strokeThin}
                      strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                      className="pointer-events-none"
                    />
                  )}
                  {m.shape === 'POLYGON' && m.polygon.length >= 3 && (
                    <polygon
                      points={pointsToSvgStr(m.polygon)}
                      fill="none"
                      stroke={theme.stroke}
                      strokeOpacity={0.22}
                      strokeWidth={bw * 2}
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />
                  )}
                </>
              )}

              {/* Map Body */}
              {m.shape === 'CIRCLE' && (
                <circle
                  cx={m.originX}
                  cy={m.originZ}
                  r={Math.max(hw, hh)}
                  fill={isRed ? '#7f1d1d' : theme.fill}
                  fillOpacity={0.28}
                  stroke={strokeColor}
                  strokeWidth={isSel || isRed ? strokeMed * 1.4 : strokeMed}
                />
              )}
              {m.shape === 'ROUNDED_RECT' && (
                <rect
                  x={m.originX - hw}
                  y={m.originZ - hh}
                  width={m.width}
                  height={m.height}
                  rx={Math.min(28, Math.min(hw, hh) * 0.2)}
                  fill={isRed ? '#7f1d1d' : theme.fill}
                  fillOpacity={0.28}
                  stroke={strokeColor}
                  strokeWidth={isSel || isRed ? strokeMed * 1.4 : strokeMed}
                />
              )}
              {m.shape === 'POLYGON' && m.polygon.length >= 3 && (
                <polygon
                  points={pointsToSvgStr(m.polygon)}
                  fill={isRed ? '#7f1d1d' : theme.fill}
                  fillOpacity={0.28}
                  stroke={strokeColor}
                  strokeWidth={isSel || isRed ? strokeMed * 1.4 : strokeMed}
                  strokeLinejoin="round"
                />
              )}

              {/* Pulsing Focused Error Ring */}
              {isFocusedErr && (
                <circle
                  cx={labelPt.x}
                  cy={labelPt.z}
                  r={Math.max(24, Math.min(hw, hh) * 0.4)}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth={strokeMed * 2}
                  strokeDasharray={`${8 * invScale} ${5 * invScale}`}
                  className="pointer-events-none animate-pulse"
                />
              )}

              {/* Map Label & Badges */}
              <g className="pointer-events-none">
                <text
                  x={labelPt.x}
                  y={labelPt.z - (m.shape === 'POLYGON' ? 0 : hh - 18 * invScale)}
                  textAnchor="middle"
                  fill={isRed ? '#fca5a5' : '#fef3c7'}
                  fontSize={fontMed}
                  fontWeight={700}
                >
                  [{m.sortOrder}] {m.name.vi || m.id} ({m.mapType === 'pvp_arena' ? 'PvP' : 'Open'})
                </text>
                <text
                  x={labelPt.x}
                  y={labelPt.z - (m.shape === 'POLYGON' ? -14 * invScale : hh - 32 * invScale)}
                  textAnchor="middle"
                  fill="#a8a29e"
                  fontSize={fontSmall * 0.85}
                >
                  blend {m.blendWidth}m{theme.bgm ? ` • ♪ ${theme.bgm}` : ''}
                </text>
              </g>
            </g>
          );
        })}

        {/* 3. Zones */}
        {layers.zones &&
          zones.map((z) => {
            const isSel = selected?.type === 'zone' && selected.id === z.id;
            const hasErr = errorEntityIds.has(`zone:${z.id}`);
            const isFocusedErr = focusedErrorKey === `zone:${z.id}`;
            const polySelfIntersect = z.shape === 'POLYGON' && hasPolygonSelfIntersection2D(z.polygon);
            const isRed = hasErr || polySelfIntersect;
            const fillColor = isRed ? '#991b1b' : z.isSafeZone ? '#0ea5e9' : '#10b981';
            const strokeColor = isRed ? '#ef4444' : isSel ? '#fde047' : z.isSafeZone ? '#38bdf8' : '#34d399';
            const labelPt =
              z.shape === 'POLYGON' && z.polygon.length >= 3
                ? polygonCentroid(z.polygon)
                : { x: z.centerX, z: z.centerZ };

            return (
              <g
                key={z.id}
                data-entity-type="zone"
                data-entity-id={z.id}
                data-validation-error={isRed ? 'true' : 'false'}
                onPointerDown={(e) =>
                  startEntityDrag(
                    e,
                    {
                      kind: 'zone_move',
                      id: z.id,
                      startWorld: screenToWorld(e.clientX, e.clientY),
                      origX: z.centerX,
                      origZ: z.centerZ,
                      origPoly: z.polygon.map((p) => ({ ...p })),
                    },
                    { type: 'zone', id: z.id }
                  )
                }
              >
                {/* Fog Reveal Radius Ring when selected */}
                {isSel && z.fogRevealRadius > 0 && (
                  <circle
                    cx={labelPt.x}
                    cy={labelPt.z}
                    r={z.fogRevealRadius}
                    fill="none"
                    stroke="#60a5fa"
                    strokeOpacity={0.5}
                    strokeWidth={strokeThin}
                    strokeDasharray={`${4 * invScale} ${4 * invScale}`}
                    className="pointer-events-none"
                  />
                )}

                {z.shape === 'CIRCLE' && (
                  <circle
                    cx={z.centerX}
                    cy={z.centerZ}
                    r={z.radius}
                    fill={fillColor}
                    fillOpacity={isSel ? 0.25 : 0.14}
                    stroke={strokeColor}
                    strokeWidth={isSel || isRed ? strokeMed * 1.3 : strokeThin * 1.3}
                  />
                )}
                {z.shape === 'RECT' && (
                  <rect
                    x={z.centerX - z.radius}
                    y={z.centerZ - z.radius}
                    width={z.radius * 2}
                    height={z.radius * 2}
                    fill={fillColor}
                    fillOpacity={isSel ? 0.25 : 0.14}
                    stroke={strokeColor}
                    strokeWidth={isSel || isRed ? strokeMed * 1.3 : strokeThin * 1.3}
                  />
                )}
                {z.shape === 'POLYGON' && z.polygon.length >= 3 && (
                  <polygon
                    points={pointsToSvgStr(z.polygon)}
                    fill={fillColor}
                    fillOpacity={isSel ? 0.25 : 0.14}
                    stroke={strokeColor}
                    strokeWidth={isSel || isRed ? strokeMed * 1.3 : strokeThin * 1.3}
                    strokeLinejoin="round"
                  />
                )}

                {isFocusedErr && (
                  <circle
                    cx={labelPt.x}
                    cy={labelPt.z}
                    r={Math.max(18, z.radius * 0.7)}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={strokeMed * 2}
                    strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                    className="pointer-events-none animate-pulse"
                  />
                )}

                {/* Zone label */}
                <g className="pointer-events-none">
                  <text
                    x={labelPt.x}
                    y={labelPt.z}
                    textAnchor="middle"
                    fill={isRed ? '#fecaca' : '#ecfdf5'}
                    fontSize={fontSmall}
                    fontWeight={600}
                  >
                    {z.isSafeZone ? '🛡 ' : ''}
                    {z.name.vi || z.id}
                  </text>
                  <text
                    x={labelPt.x}
                    y={labelPt.z + 12 * invScale}
                    textAnchor="middle"
                    fill="#a7f3d0"
                    fontSize={fontSmall * 0.8}
                  >
                    Lv.{z.recommendedLevelMin}–{z.recommendedLevelMax}
                  </text>
                </g>

                {/* Zone handles */}
                {isSel && (z.shape === 'CIRCLE' || z.shape === 'RECT') && (
                  <circle
                    cx={z.centerX + z.radius}
                    cy={z.centerZ}
                    r={handleR}
                    fill="#fde047"
                    stroke="#1c1917"
                    strokeWidth={strokeThin}
                    className="cursor-ew-resize"
                    onPointerDown={(e) =>
                      startEntityDrag(e, {
                        kind: 'zone_radius',
                        id: z.id,
                        centerX: z.centerX,
                        centerZ: z.centerZ,
                      })
                    }
                  />
                )}

                {isSel && z.shape === 'POLYGON' && z.polygon.length >= 3 && (
                  <>
                    {z.polygon.map((pt, idx) => {
                      const nextPt = z.polygon[(idx + 1) % z.polygon.length];
                      const mid = {
                        x: Math.round(((pt.x + nextPt.x) / 2) * 10) / 10,
                        z: Math.round(((pt.z + nextPt.z) / 2) * 10) / 10,
                      };
                      return (
                        <g key={`zv-${idx}`}>
                          <circle
                            cx={mid.x}
                            cy={mid.z}
                            r={handleR * 0.6}
                            fill="#292524"
                            stroke="#fde047"
                            strokeWidth={strokeThin}
                            className="cursor-pointer opacity-75 hover:opacity-100"
                            onClick={(e) => insertZoneVertex(e, z.id, idx, mid)}
                          />
                          <circle
                            data-vertex-handle={`zone:${z.id}:${idx}`}
                            cx={pt.x}
                            cy={pt.z}
                            r={handleR}
                            fill={isRed ? '#ef4444' : '#fde047'}
                            stroke="#1c1917"
                            strokeWidth={strokeThin}
                            className="cursor-move"
                            onPointerDown={(e) =>
                              startEntityDrag(e, { kind: 'zone_vertex', id: z.id, index: idx })
                            }
                            onDoubleClick={(e) => removeZoneVertex(e, z.id, idx)}
                          />
                        </g>
                      );
                    })}
                  </>
                )}
              </g>
            );
          })}

        {/* 4. Zone Mob Spawn Area Polygons */}
        {layers.mobAreas &&
          zoneMobSpawns
            .filter((sp) => Array.isArray(sp.spawnAreaPolygon) && sp.spawnAreaPolygon.length >= 3)
            .map((sp) => {
              const isSel = selected?.type === 'mobSpawn' && selected.id === sp.id;
              const hasErr =
                errorEntityIds.has(`zoneMobSpawn:${sp.id}`) ||
                hasPolygonSelfIntersection2D(sp.spawnAreaPolygon);
              const c = polygonCentroid(sp.spawnAreaPolygon);
              return (
                <g
                  key={sp.id}
                  data-entity-type="zoneMobSpawn"
                  data-entity-id={sp.id}
                  data-validation-error={hasErr ? 'true' : 'false'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ type: 'mobSpawn', id: sp.id });
                  }}
                >
                  <polygon
                    points={pointsToSvgStr(sp.spawnAreaPolygon)}
                    fill={hasErr ? '#ef4444' : '#fb7185'}
                    fillOpacity={0.18}
                    stroke={hasErr ? '#ef4444' : isSel ? '#fda4af' : '#f43f5e'}
                    strokeWidth={strokeThin * 1.4}
                    strokeDasharray={`${5 * invScale} ${3 * invScale}`}
                  />
                  <text
                    x={c.x}
                    y={c.z}
                    textAnchor="middle"
                    fill="#fecdd3"
                    fontSize={fontSmall * 0.8}
                    className="pointer-events-none"
                  >
                    ☠ {sp.overrideName?.vi || sp.mobId} ×{sp.spawnCount}
                  </text>
                  {isSel &&
                    sp.spawnAreaPolygon.map((pt, idx) => (
                      <circle
                        key={`msv-${idx}`}
                        cx={pt.x}
                        cy={pt.z}
                        r={handleR * 0.85}
                        fill="#fb7185"
                        stroke="#1c1917"
                        strokeWidth={strokeThin}
                        className="cursor-move"
                        onPointerDown={(e) =>
                          startEntityDrag(e, { kind: 'mob_spawn_vertex', id: sp.id, index: idx })
                        }
                      />
                    ))}
                </g>
              );
            })}

        {/* 5. Boss Arenas */}
        {layers.bosses &&
          zoneBossPlacements.map((bp) => {
            const isSel = selected?.type === 'boss' && selected.id === bp.id;
            const hasErr = errorEntityIds.has(`zoneBossPlacement:${bp.id}`);
            const isFocusedErr = focusedErrorKey === `zoneBossPlacement:${bp.id}`;
            const strokeColor = hasErr ? '#ef4444' : isSel ? '#fde047' : '#f97316';

            return (
              <g
                key={bp.id}
                data-entity-type="zoneBossPlacement"
                data-entity-id={bp.id}
                data-validation-error={hasErr ? 'true' : 'false'}
                onPointerDown={(e) =>
                  startEntityDrag(e, { kind: 'boss_move', id: bp.id }, { type: 'boss', id: bp.id })
                }
              >
                <circle
                  cx={bp.arenaX}
                  cy={bp.arenaZ}
                  r={bp.arenaRadius}
                  fill={hasErr ? '#dc2626' : '#ea580c'}
                  fillOpacity={hasErr ? 0.35 : 0.22}
                  stroke={strokeColor}
                  strokeWidth={isSel || hasErr ? strokeMed * 1.5 : strokeMed}
                  strokeDasharray={hasErr ? `${5 * invScale} ${3 * invScale}` : undefined}
                />
                {isFocusedErr && (
                  <circle
                    cx={bp.arenaX}
                    cy={bp.arenaZ}
                    r={bp.arenaRadius + 6 * invScale}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={strokeMed * 2}
                    className="pointer-events-none animate-pulse"
                  />
                )}
                <circle
                  cx={bp.arenaX}
                  cy={bp.arenaZ}
                  r={handleR * 0.9}
                  fill={hasErr ? '#ef4444' : '#f97316'}
                  stroke="#1c1917"
                  strokeWidth={strokeThin}
                />
                <text
                  x={bp.arenaX}
                  y={bp.arenaZ - bp.arenaRadius - 4 * invScale}
                  textAnchor="middle"
                  fill={hasErr ? '#fca5a5' : '#fed7aa'}
                  fontSize={fontSmall}
                  fontWeight={700}
                  className="pointer-events-none"
                >
                  👑 {bp.overrideName?.vi || bp.bossId} (r={bp.arenaRadius}m)
                </text>
                {isSel && (
                  <circle
                    data-radius-handle={`boss:${bp.id}`}
                    cx={bp.arenaX + bp.arenaRadius}
                    cy={bp.arenaZ}
                    r={handleR}
                    fill="#fde047"
                    stroke="#1c1917"
                    strokeWidth={strokeThin}
                    className="cursor-ew-resize"
                    onPointerDown={(e) =>
                      startEntityDrag(e, {
                        kind: 'boss_radius',
                        id: bp.id,
                        arenaX: bp.arenaX,
                        arenaZ: bp.arenaZ,
                      })
                    }
                  />
                )}
              </g>
            );
          })}

        {/* 6. Hybrid Portals & Fixed Destination Arrows */}
        {layers.portals &&
          portals.map((pt) => {
            const isSel = selected?.type === 'portal' && selected.id === pt.id;
            const hasErr = errorEntityIds.has(`portal:${pt.id}`);
            const isFocusedErr = focusedErrorKey === `portal:${pt.id}`;
            const isFixed = pt.teleportMode === 'FIXED_DESTINATION';
            const color = hasErr ? '#ef4444' : isFixed ? '#c084fc' : '#22d3ee';
            const r = Math.max(4, 8 * invScale);

            return (
              <g
                key={pt.id}
                data-entity-type="portal"
                data-entity-id={pt.id}
                data-validation-error={hasErr ? 'true' : 'false'}
              >
                {/* Fixed Destination Arrow */}
                {isFixed && Number.isFinite(pt.destX) && Number.isFinite(pt.destZ) && (
                  <g className="pointer-events-none">
                    <line
                      x1={pt.posX}
                      y1={pt.posZ}
                      x2={pt.destX}
                      y2={pt.destZ}
                      stroke={hasErr ? '#ef4444' : '#c084fc'}
                      strokeWidth={isSel || hasErr ? strokeMed * 1.2 : strokeThin * 1.4}
                      strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                      markerEnd={hasErr ? 'url(#portal-arrow-head-err)' : 'url(#portal-arrow-head)'}
                    />
                    <circle
                      cx={pt.destX}
                      cy={pt.destZ}
                      r={r * 0.75}
                      fill="none"
                      stroke={hasErr ? '#ef4444' : '#e879f9'}
                      strokeWidth={strokeMed}
                    />
                    <text
                      x={pt.destX}
                      y={pt.destZ - r - 3 * invScale}
                      textAnchor="middle"
                      fill={hasErr ? '#fca5a5' : '#f0abfc'}
                      fontSize={fontSmall * 0.85}
                    >
                      ⇢ {pt.destMapId || '⚠ Mất Map'} ({Math.round(pt.destX)}, {Math.round(pt.destZ)})
                    </text>
                  </g>
                )}

                {isFocusedErr && (
                  <circle
                    cx={pt.posX}
                    cy={pt.posZ}
                    r={r * 2.4}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={strokeMed * 2}
                    className="pointer-events-none animate-pulse"
                  />
                )}

                {/* Portal Diamond Marker */}
                <polygon
                  points={`${pt.posX},${pt.posZ - r} ${pt.posX + r},${pt.posZ} ${pt.posX},${pt.posZ + r} ${pt.posX - r},${pt.posZ}`}
                  fill={color}
                  fillOpacity={0.85}
                  stroke={isSel ? '#fde047' : '#0c0a09'}
                  strokeWidth={strokeMed}
                  className="cursor-move"
                  onPointerDown={(e) =>
                    startEntityDrag(
                      e,
                      { kind: 'portal_move', id: pt.id },
                      { type: 'portal', id: pt.id }
                    )
                  }
                />
                <text
                  x={pt.posX}
                  y={pt.posZ + r + 11 * invScale}
                  textAnchor="middle"
                  fill={hasErr ? '#fca5a5' : '#e0f2fe'}
                  fontSize={fontSmall * 0.9}
                  fontWeight={600}
                  className="pointer-events-none"
                >
                  🌀 {pt.name.vi || pt.id}
                </text>
              </g>
            );
          })}

        {/* 7. Active Polygon Drawing Preview */}
        {isDrawingMode && drawingPoints.length > 0 && (
          <g className="pointer-events-none">
            <polyline
              points={pointsToSvgStr([...drawingPoints, cursorWorld])}
              fill="rgba(251, 191, 36, 0.12)"
              stroke="#fbbf24"
              strokeWidth={strokeMed}
              strokeDasharray={`${5 * invScale} ${3 * invScale}`}
            />
            {drawingPoints.map((p, idx) => (
              <circle
                key={`dp-${idx}`}
                cx={p.x}
                cy={p.z}
                r={idx === 0 ? handleR * 1.25 : handleR * 0.9}
                fill={idx === 0 ? '#34d399' : '#fbbf24'}
                stroke="#1c1917"
                strokeWidth={strokeThin}
              />
            ))}
          </g>
        )}

        {/* 8. Top-Most Selection Handles Overlay (always above Zones/Bosses/Portals) */}
        {selected?.type === 'map' &&
          (() => {
            const m = maps.find((x) => x.id === selected.id);
            if (!m) return null;
            const hw = m.width / 2;
            const hh = m.height / 2;
            const isRed =
              errorEntityIds.has(`map:${m.id}`) ||
              (m.shape === 'POLYGON' && hasPolygonSelfIntersection2D(m.polygon));
            return (
              <g data-layer="map-selection-handles">
                {(m.shape === 'CIRCLE' || m.shape === 'ROUNDED_RECT') && (
                  <>
                    <circle
                      cx={m.originX + hw}
                      cy={m.originZ}
                      r={handleR}
                      fill="#fbbf24"
                      stroke="#1c1917"
                      strokeWidth={strokeThin}
                      className="cursor-ew-resize"
                      onPointerDown={(e) =>
                        startEntityDrag(e, {
                          kind: 'map_resize',
                          id: m.id,
                          axis: 'e',
                          origX: m.originX,
                          origZ: m.originZ,
                          origW: m.width,
                          origH: m.height,
                        })
                      }
                    />
                    <circle
                      cx={m.originX}
                      cy={m.originZ + hh}
                      r={handleR}
                      fill="#fbbf24"
                      stroke="#1c1917"
                      strokeWidth={strokeThin}
                      className="cursor-ns-resize"
                      onPointerDown={(e) =>
                        startEntityDrag(e, {
                          kind: 'map_resize',
                          id: m.id,
                          axis: 's',
                          origX: m.originX,
                          origZ: m.originZ,
                          origW: m.width,
                          origH: m.height,
                        })
                      }
                    />
                    <rect
                      x={m.originX + hw - handleR}
                      y={m.originZ + hh - handleR}
                      width={handleR * 2}
                      height={handleR * 2}
                      fill="#f59e0b"
                      stroke="#1c1917"
                      strokeWidth={strokeThin}
                      className="cursor-nwse-resize"
                      onPointerDown={(e) =>
                        startEntityDrag(e, {
                          kind: 'map_resize',
                          id: m.id,
                          axis: 'se',
                          origX: m.originX,
                          origZ: m.originZ,
                          origW: m.width,
                          origH: m.height,
                        })
                      }
                    />
                  </>
                )}
                {m.shape === 'POLYGON' &&
                  m.polygon.length >= 3 &&
                  m.polygon.map((pt, idx) => {
                    const nextPt = m.polygon[(idx + 1) % m.polygon.length];
                    const mid = {
                      x: Math.round(((pt.x + nextPt.x) / 2) * 10) / 10,
                      z: Math.round(((pt.z + nextPt.z) / 2) * 10) / 10,
                    };
                    return (
                      <g key={`mv-top-${idx}`}>
                        <circle
                          cx={mid.x}
                          cy={mid.z}
                          r={handleR * 0.65}
                          fill="#292524"
                          stroke="#fbbf24"
                          strokeWidth={strokeThin}
                          className="cursor-pointer opacity-80 hover:opacity-100"
                          onClick={(e) => insertMapVertex(e, m.id, idx, mid)}
                        />
                        <circle
                          data-vertex-handle={`map:${m.id}:${idx}`}
                          cx={pt.x}
                          cy={pt.z}
                          r={handleR * 1.1}
                          fill={isRed ? '#ef4444' : '#fbbf24'}
                          stroke="#1c1917"
                          strokeWidth={strokeThin}
                          className="cursor-move"
                          onPointerDown={(e) =>
                            startEntityDrag(e, { kind: 'map_vertex', id: m.id, index: idx })
                          }
                          onDoubleClick={(e) => removeMapVertex(e, m.id, idx)}
                        />
                      </g>
                    );
                  })}
              </g>
            );
          })()}
      </svg>

      {/* Top-Left Live Mode Banner */}
      {toolMode !== 'SELECT' && toolMode !== 'PAN' && (
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-stone-900/95 border border-amber-400/60 text-xs text-amber-100 shadow-lg">
          <Crosshair className="w-4 h-4 text-amber-400 animate-pulse" />
          <span className="font-semibold">
            {toolMode === 'DRAW_MAP_POLY' && `Đang vẽ Map đa giác (${drawingPoints.length} đỉnh) — click chấm đỉnh`}
            {toolMode === 'DRAW_ZONE_POLY' && `Đang vẽ Zone đa giác (${drawingPoints.length} đỉnh) — click chấm đỉnh`}
            {toolMode === 'DRAW_MOB_SPAWN_POLY' && `Đang vẽ vùng sinh Quái (${drawingPoints.length} đỉnh)`}
            {toolMode === 'PLACE_BOSS' && 'Click lên Zone trên bản đồ để đặt Đấu Trường Boss'}
            {toolMode === 'PLACE_PORTAL' && 'Click lên Zone trên bản đồ để đặt Cổng dịch chuyển'}
            {toolMode === 'PICK_PORTAL_DEST' && 'Click lên vị trí bất kỳ để chấm tọa độ đích (FIXED_DESTINATION)'}
          </span>
          {isDrawingMode && drawingPoints.length >= 3 && (
            <button
              type="button"
              data-testid="finish-polygon-btn"
              onClick={() => onFinishDrawingPolygon(drawingPoints)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold"
            >
              <Check className="w-3.5 h-3.5" /> Hoàn tất đa giác
            </button>
          )}
          <button
            type="button"
            onClick={onCancelDrawing}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
          >
            <X className="w-3.5 h-3.5" /> Hủy
          </button>
        </div>
      )}

      {/* Bottom-Left Coordinate & Chunk HUD */}
      <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-xl bg-stone-900/90 border border-stone-800 text-[11px] font-mono text-stone-300 flex items-center gap-3">
        <span>
          X: <strong className="text-amber-300">{cursorWorld.x}</strong>m
        </span>
        <span>
          Z: <strong className="text-amber-300">{cursorWorld.z}</strong>m
        </span>
        <span className="text-stone-400">
          Chunk ({Math.floor(cursorWorld.x / CHUNK_SIZE_M)}, {Math.floor(cursorWorld.z / CHUNK_SIZE_M)})
        </span>
        <span className="text-stone-400">{Math.round(viewport.zoom * 100)}%</span>
      </div>

      {/* Bottom-Right Zoom Controls */}
      <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-stone-900/90 border border-stone-800 rounded-xl p-1">
        <button
          type="button"
          title="Thu nhỏ"
          onClick={() =>
            onViewportChange((v) => ({ ...v, zoom: Math.max(0.25, v.zoom / 1.25) }))
          }
          className="p-2 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-white"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Vừa khung toàn bộ bản đồ"
          onClick={onFitAll}
          className="p-2 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-white"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Phóng to"
          onClick={() =>
            onViewportChange((v) => ({ ...v, zoom: Math.min(8, v.zoom * 1.25) }))
          }
          className="p-2 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-white"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
