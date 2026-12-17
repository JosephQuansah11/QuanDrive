import React from 'react';
import { ArrowRight, Clock, CloudRain, Compass, Lock, Trophy, X } from 'lucide-react';
import { MAP_DEFINITIONS, WEATHER_PHYSICS } from '../sim/constants';
import { DifficultyId, SavedProgress } from '../types/sim';

interface MapSelectorModalProps {
  currentMapId: DifficultyId;
  progress: SavedProgress;
  onSelectMap: (id: DifficultyId) => void;
  onClose: () => void;
}

const ORDERED_MAPS: DifficultyId[] = ['practice', 'easy', 'intercity', 'medium', 'hard'];

export const MapSelectorModal: React.FC<MapSelectorModalProps> = ({
  currentMapId,
  progress,
  onSelectMap,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/80 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Training & Driving Challenges
            </h2>
            <p className="text-sm text-zinc-400">
              Master clutch control in Practice Proving Grounds, then complete timed objectives to advance.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800"
            aria-label="Close Map Selector"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-4 overflow-y-auto p-6 md:grid-cols-2">
          {ORDERED_MAPS.map((id) => {
            const def = MAP_DEFINITIONS[id];
            const isUnlocked = progress.unlockedMaps.includes(id);
            const isCurrent = currentMapId === id;
            const best = progress.bestTimes[id];

            return (
              <div
                key={id}
                className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                  isCurrent
                    ? 'border-amber-500 bg-zinc-900/90'
                    : isUnlocked
                      ? 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                      : 'border-zinc-800/60 bg-zinc-950/60 opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    <span className="font-semibold text-zinc-200">
                      {def.difficultyLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      {best !== undefined && (
                        <span className="flex items-center gap-1 font-mono-num text-emerald-400">
                          <Trophy className="h-3.5 w-3.5" />
                          Best {best.toFixed(1)}s
                        </span>
                      )}
                      {def.timeLimitSec > 0 ? (
                        <span className="flex items-center gap-1 font-mono-num">
                          <Clock className="h-3.5 w-3.5" />
                          {def.timeLimitSec}s
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-sky-400">
                          <Compass className="h-3.5 w-3.5" />
                          Untimed
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-1.5 font-display text-xl font-bold text-white">
                    {def.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {def.subtitle}
                  </p>

                  <div className="mt-3 flex items-center gap-3 text-xs text-zinc-300">
                    <span className="flex items-center gap-1">
                      <CloudRain className="h-3.5 w-3.5 text-sky-400" />
                      {WEATHER_PHYSICS[def.initialWeather].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{def.trafficCount} Traffic Vehicles</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {def.tasks.length > 0 ? `${def.tasks.length} Tasks` : '5 Guided Drills'}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800/80">
                  {isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => onSelectMap(id)}
                      className={`flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${
                        isCurrent
                          ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                          : 'bg-zinc-100 text-zinc-950 hover:bg-white'
                      }`}
                    >
                      {isCurrent ? 'Restart This Stage' : 'Drive This Stage'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <div className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 py-2 text-xs font-medium text-zinc-500">
                      <Lock className="h-3.5 w-3.5" />
                      Complete Previous Stage to Unlock
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
