import React from 'react';
import {
  Bike,
  Bluetooth,
  Calendar,
  Download,
  Gauge,
  Handshake,
  Save,
  Sliders,
  Trophy,
  Upload,
  Wrench,
} from 'lucide-react';
import { CareerState, ScreenView } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { formatTierLabel } from '../utils/format';

interface HeaderBarProps {
  career: CareerState;
  activeView: ScreenView;
  bleConnectedName: string | null;
  onNavigate: (view: ScreenView) => void;
  onOpenTrainer: () => void;
  onExportSave: () => void;
  onImportSave: (file: File) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  career,
  activeView,
  bleConnectedName,
  onNavigate,
  onOpenTrainer,
  onExportSave,
  onImportSave,
}) => {
  const team = getTeamById(career.teamId);
  const wkg = (career.calibration.ftp / career.calibration.weightKg).toFixed(2);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const navItems: Array<{ id: ScreenView; label: string; icon: React.ReactNode }> = [
    { id: 'hub', label: 'Calendar', icon: <Calendar className="w-4 h-4" /> },
    { id: 'contracts', label: 'Contracts', icon: <Handshake className="w-4 h-4" /> },
    { id: 'garage', label: 'Garage & Skills', icon: <Wrench className="w-4 h-4" /> },
    { id: 'calibration', label: 'CP Test', icon: <Gauge className="w-4 h-4" /> },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b1019]/95 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand + Team Badge */}
        <button
          onClick={() => onNavigate('hub')}
          className="flex items-center gap-3 text-left group shrink-0"
        >
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-yellow-400 to-amber-500 text-slate-950 flex items-center justify-center shadow-lg shadow-yellow-500/20">
            <Bike className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display text-xl font-extrabold leading-none tracking-wide text-white group-hover:text-yellow-400 transition-colors">
              PELOTON <span className="text-yellow-400">CAREER</span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: team.kit.primary }}
              />
              <span className="font-medium text-slate-300">{team.shortName}</span>
              <span>·</span>
              <span>{formatTierLabel(team.tier)}</span>
            </div>
          </div>
        </button>

        {/* Center Navigation */}
        <nav className="hidden lg:flex items-center gap-1 bg-slate-900/70 p-1 rounded-xl border border-slate-800 shrink-0">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs lg:text-sm font-medium whitespace-nowrap transition-all ${
                  active
                    ? 'bg-yellow-400 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Stats + Trainer + Save Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden 2xl:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800/90 text-xs tabular-nums whitespace-nowrap">
            <div>
              <span className="text-slate-500 mr-1">FTP</span>
              <span className="font-semibold text-white">{career.calibration.ftp} W</span>
              <span className="text-slate-400 ml-1">({wkg})</span>
            </div>
            <div className="w-px h-4 bg-slate-700" />
            <div>
              <span className="text-slate-500 mr-1">6s</span>
              <span className="font-semibold text-emerald-400">{career.calibration.power6s} W</span>
            </div>
            <div className="w-px h-4 bg-slate-700" />
            <div className="flex items-center gap-1 text-yellow-400 font-semibold">
              <Trophy className="w-3.5 h-3.5" />
              {career.reputation}
            </div>
            <div className="text-sky-400 font-semibold">{career.skillPoints} SP</div>
            <div className="text-emerald-400 font-semibold">€{career.cash.toLocaleString()}</div>
          </div>

          <button
            onClick={onOpenTrainer}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              bleConnectedName
                ? 'bg-sky-500/15 border-sky-400/50 text-sky-300 hover:bg-sky-500/25'
                : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-yellow-400/50'
            }`}
            title="Smart Trainer & Simulator Settings"
          >
            {bleConnectedName ? (
              <>
                <Bluetooth className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{bleConnectedName}</span>
              </>
            ) : (
              <>
                <Sliders className="w-3.5 h-3.5 text-yellow-400" />
                <span className="hidden sm:inline">Trainer / Sim</span>
              </>
            )}
          </button>

          <button
            onClick={onExportSave}
            className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            title="Export Career Save (JSON)"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            title="Import Career Save (JSON)"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportSave(f);
              e.target.value = '';
            }}
          />
          <span className="hidden lg:inline-flex items-center gap-1 text-[10px] text-slate-500" title="Auto-saved locally">
            <Save className="w-3 h-3" /> Local
          </span>
        </div>
      </div>

      {/* Mobile Nav */}
      <div className="flex lg:hidden border-t border-slate-800/80 px-2 py-1.5 gap-1 overflow-x-auto">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                active ? 'bg-yellow-400 text-slate-950' : 'text-slate-300 bg-slate-900/60'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
