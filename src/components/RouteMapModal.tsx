import React, { useEffect, useMemo, useState } from 'react';
import { Check, MapPin } from 'lucide-react';
import { ABILITY_META } from '../data/equipmentAndSkills';
import { LAND, MAP_HEIGHT, MAP_WIDTH, toMap } from '../data/routeMapLand';
import { TRAINING_ROUTES } from '../data/trainingRoutes';
import { routeBestOf } from '../engine/routeBest';
import { isRouteDone, routeInfo, RouteInfo, routesDone, routeWorkout } from '../engine/trainingRoutes';
import { CareerState, WorkoutDefinition } from '../types/game';
import { formatTime } from '../utils/format';
import { cx, Modal, ProgressLine } from './ui';

type RouteFilter = 'all' | 'todo' | 'climbs' | 'flat';

const FILTER_LABELS: ReadonlyArray<{ id: RouteFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'todo', label: 'To ride' },
  { id: 'climbs', label: 'Climbs' },
  { id: 'flat', label: 'Flat' },
];

/** How far from a pin a press still counts, in screen pixels. */
const PIN_REACH_PX = 26;

/** The pin closest to a point, or null when none is within reach. */
export function nearestPin(pins: ReadonlyArray<{ id: string; x: number; y: number }>, at: { x: number; y: number }, reach: number): string | null {
  let best: string | null = null;
  let bestD = reach;
  for (const pin of pins) {
    const d = Math.hypot(pin.x - at.x, pin.y - at.y);
    if (d <= bestD) {
      bestD = d;
      best = pin.id;
    }
  }
  return best;
}

const isClimbRoute = (info: RouteInfo) => info.climbM >= 180 || info.route.skill === 'climbingEfficiency';

const pointsText = (n: number) => `${n} skill point${n === 1 ? '' : 's'}`;

const Profile: React.FC<{ info: RouteInfo }> = ({ info: { profile } }) => {
  const elevs = profile.map((p) => p.elevM);
  const low = Math.min(...elevs);
  const span = Math.max(60, Math.max(...elevs) - low);
  const total = profile[profile.length - 1].distM;
  const line = profile.map((p) => `${((p.distM / total) * 300).toFixed(1)} ${(58 - ((p.elevM - low) / span) * 50).toFixed(1)}`).join('L');
  return (
    <svg viewBox="0 0 300 62" preserveAspectRatio="none" className="w-full h-16 block" aria-hidden>
      <path d={`M${line}L300 62L0 62Z`} className="fill-raised" />
      <path d={`M${line}`} fill="none" className="stroke-maillot" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

/** Every training route on a map of Europe. Each gives skill points once a season for riding it to the end. */
export const RouteMapModal: React.FC<{
  career: CareerState;
  onClose: () => void;
  onRide: (workout: WorkoutDefinition) => void;
}> = ({ career, onClose, onRide }) => {
  const routes = useMemo(() => TRAINING_ROUTES.map((r) => routeInfo(r, career.distanceScale)), [career.distanceScale]);
  const [filter, setFilter] = useState<RouteFilter>('all');
  const [pickedId, setPickedId] = useState(() => (TRAINING_ROUTES.find((r) => !isRouteDone(career, r.id)) ?? TRAINING_ROUTES[0]).id);

  const filterCounts = useMemo<Record<RouteFilter, number>>(() => ({
    all: routes.length,
    todo: routes.filter((r) => !isRouteDone(career, r.route.id)).length,
    climbs: routes.filter(isClimbRoute).length,
    flat: routes.filter((r) => !isClimbRoute(r)).length,
  }), [routes, career]);

  const visibleRoutes = useMemo(() => {
    if (filter === 'todo') return routes.filter((r) => !isRouteDone(career, r.route.id));
    if (filter === 'climbs') return routes.filter(isClimbRoute);
    if (filter === 'flat') return routes.filter((r) => !isClimbRoute(r));
    return routes;
  }, [routes, filter, career]);

  useEffect(() => {
    if (visibleRoutes.length > 0 && !visibleRoutes.some((r) => r.route.id === pickedId)) {
      setPickedId(visibleRoutes[0].route.id);
    }
  }, [visibleRoutes, pickedId]);

  useEffect(() => {
    if (visibleRoutes.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const idx = visibleRoutes.findIndex((r) => r.route.id === pickedId);
      if (idx < 0) return;
      const next = e.key === 'ArrowRight'
        ? (idx + 1) % visibleRoutes.length
        : (idx - 1 + visibleRoutes.length) % visibleRoutes.length;
      setPickedId(visibleRoutes[next].route.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visibleRoutes, pickedId]);

  const picked = visibleRoutes.find((r) => r.route.id === pickedId) ?? routes.find((r) => r.route.id === pickedId) ?? routes[0];
  const doneCount = routesDone(career);
  const best = routeBestOf(career, picked.route.id);
  const isPickedDone = isRouteDone(career, picked.route.id);
  const pickedPos = toMap(picked.route.lat, picked.route.lon);
  const isLabelLeft = pickedPos.x > MAP_WIDTH * 0.55;

  /** Neighbouring pins overlap on a small screen, so a press takes the one closest to the finger. */
  const pickNearest = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = { x: ((e.clientX - box.left) / box.width) * MAP_WIDTH, y: ((e.clientY - box.top) / box.height) * MAP_HEIGHT };
    const reach = PIN_REACH_PX * (MAP_WIDTH / box.width);
    const near = nearestPin(visibleRoutes.map((r) => ({ id: r.route.id, ...toMap(r.route.lat, r.route.lon) })), at, reach);
    if (near) setPickedId(near);
  };

  return (
    <Modal onClose={onClose} onBikeFront={() => onRide(routeWorkout(picked))} title="Route map" icon={<MapPin className="w-5 h-5" aria-hidden />} ariaLabel="Route map" maxWidth="xl">
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_21rem] gap-5">
        <div className="relative mx-auto h-fit aspect-[850/1025] w-[min(100%,34.8vh)] md:w-[min(100%,54.7vh)]">
          <svg
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            onClick={pickNearest}
            className="block w-full h-full rounded-lg bg-chrome border border-rule/60 cursor-pointer"
            role="group"
            aria-label="Map of the routes"
          >
            {LAND.map((c) => (
              <path key={c.country} d={c.d} className={cx('stroke-rule', c.isHost ? 'fill-raised' : 'fill-panel')} strokeWidth={1.2} strokeLinejoin="round" />
            ))}
            {visibleRoutes.map(({ route }) => {
              const { x, y } = toMap(route.lat, route.lon);
              const isPicked = route.id === picked.route.id;
              const isDone = isRouteDone(career, route.id);
              return (
                <g
                  key={route.id}
                  transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isPicked}
                  aria-label={`${route.name}${isDone ? ', done this season' : ''}`}
                  className="cursor-pointer"
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    setPickedId(route.id);
                  }}
                >
                  <circle r={14} className={cx('stroke-chrome', isDone ? 'fill-good' : 'fill-maillot')} strokeWidth={3} />
                  {isDone && <path d="M-5.5 0.5L-1.5 4.5L6 -4.5" fill="none" className="stroke-chrome" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />}
                </g>
              );
            })}
            <circle cx={pickedPos.x} cy={pickedPos.y} r={21} fill="none" className="stroke-hi pointer-events-none" strokeWidth={4} />
          </svg>
          {/* Text outside the drawing keeps its size however small the map gets */}
          <span
            aria-hidden
            className={cx(
              'absolute -translate-y-1/2 pointer-events-none whitespace-nowrap rounded-md bg-chrome border border-maillot px-2 py-0.5 text-[13.5px] font-semibold text-hi',
              isLabelLeft ? '-translate-x-full -ml-4' : 'ml-4'
            )}
            style={{ left: `${(pickedPos.x / MAP_WIDTH) * 100}%`, top: `${(pickedPos.y / MAP_HEIGHT) * 100}%` }}
          >
            {picked.route.name}
          </span>
        </div>

        <div className="flex flex-col gap-3.5 min-w-0">
          <div>
            <div className="flex items-baseline justify-between gap-2 text-meta">
              <span className="font-semibold">Ridden this season</span>
              <span className="font-mono tabular-nums">{doneCount} of {routes.length}</span>
            </div>
            <div className="mt-1.5">
              <ProgressLine pct={(doneCount / routes.length) * 100} done={doneCount === routes.length} label={`${doneCount} of ${routes.length} routes ridden`} />
            </div>
          </div>

          <div role="group" aria-label="Filter routes" className="flex flex-wrap gap-1.5">
            {FILTER_LABELS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.id)}
                  className={cx(
                    'px-2.5 py-1 rounded-md border text-[13px] font-semibold cursor-pointer transition-colors',
                    active ? 'bg-hi text-print border-hi' : 'bg-card border-rule/60 text-mid hover:text-hi hover:border-mid'
                  )}
                >
                  {f.label} <span className="font-mono opacity-75">{filterCounts[f.id]}</span>
                </button>
              );
            })}
          </div>

          <section className="rounded-xl bg-card border border-rule/55 p-4 space-y-3" aria-live="polite">
            <div>
              <h3 className="font-display text-title font-bold leading-tight">{picked.route.name}</h3>
              <p className="text-meta text-mid">{picked.route.place}</p>
            </div>
            <Profile info={picked} />
            <p className="text-meta font-mono tabular-nums">
              {picked.km.toFixed(1)} km · {picked.climbM} m up · about {picked.minutes} min
            </p>
            {best && <p className="text-meta">Your best: <b className="font-mono tabular-nums">{formatTime(best.timeSec)}</b>. Ride against it, or just ride.</p>}
            <p className="text-meta text-mid">{picked.route.text}</p>
            <p className={cx('text-meta font-semibold', isPickedDone ? 'text-good' : 'text-maillot')}>
              {isPickedDone ? (
                <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4" aria-hidden />Done. New points next season</span>
              ) : (
                `${pointsText(picked.points)} at the finish`
              )}
            </p>
            <p className="text-meta text-mid">Trains {ABILITY_META.find((a) => a.key === picked.route.skill)?.shortName}. Money and form as on any Free Ride.</p>
            <button type="button" className="btn btn-primary w-full" onClick={() => onRide(routeWorkout(picked))}>
              Ride this route
            </button>
          </section>

          <ul className="space-y-0.5 max-h-40 overflow-y-auto" aria-label="Filtered routes">
            {visibleRoutes.length === 0 ? (
              <li className="px-2 py-2 text-meta text-mid">Every route is done this season.</li>
            ) : (
              visibleRoutes.map(({ route, points }) => (
                <li key={route.id}>
                  <button
                    type="button"
                    onClick={() => setPickedId(route.id)}
                    className={cx('w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-meta cursor-pointer', route.id === picked.route.id ? 'bg-raised' : 'hover:bg-card')}
                  >
                    <span className="truncate">{route.name}</span>
                    {isRouteDone(career, route.id) ? (
                      <Check className="w-4 h-4 text-good shrink-0" aria-label="Done this season" />
                    ) : (
                      <span className="font-mono text-mid shrink-0">+{points} SP</span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </Modal>
  );
};
