import React from 'react';
import { X } from 'lucide-react';

export const GuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#24344d] bg-[#0f172a] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1d2b40] pb-3">
          <h2 className="text-base font-semibold text-slate-100">Warehouse Flow Simulator Guide</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#1e2c42] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-300">
          <div>
            <h3 className="font-semibold text-slate-100">1. Material Flow &amp; Conservation</h3>
            <p className="mt-1 text-slate-400">
              Inbound shipments arrive at west dock doors → robots deliver storage racks to inbound stations for stowing → racks return to storage → orders release to east pick stations → workers pick SKUs into order totes → full totes load onto tote racks → robots carry tote racks to outbound docks → trucks depart on schedule. Every single unit exists in exactly one bucket at all times, verified every tick.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">2. Live Floor Navigation</h3>
            <p className="mt-1 text-slate-400">
              Drag to pan and scroll to zoom across the 160 × 100 grid floor. Click any robot to see its task, battery, carried rack, and planned A* route. Click any rack to open its 4 × 4 section view, or click a station to inspect its queue and active totes. Empty robots may drive under stored racks; carrying robots use one-way travel lanes.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">3. Rack Loading &amp; Capacity Rules</h3>
            <p className="mt-1 text-slate-400">
              Drag SKUs from the inbound queue directly onto any cell of a 4 × 4 rack grid. Overfilling, mixed SKUs inside one section, and loading loose SKUs onto tote racks are rejected with clear explanations. Use Auto mode to change live stow placement rules.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">4. Strategy Lab &amp; Safe JS Sandbox</h3>
            <p className="mt-1 text-slate-400">
              Customize all 6 decision points using built-in rules, the weighted factor builder, or JavaScript functions. User code runs inside an isolated Web Worker sandbox with a strict timeout; broken code or infinite loops fall back safely to the default strategy. Use Comparison Mode to benchmark 2–4 strategies headlessly on identical seed and demand.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">5. Diagnostics &amp; Self-Recovery</h3>
            <p className="mt-1 text-slate-400">
              A quick self-test runs automatically at startup inside a separate test worker without modifying your live simulation. The Diagnostics tab also proves that inventory-error and collision checks genuinely detect injected faults, runs a 1,000-robot × 10-minute stress test, and exports JSON reports. If the simulation worker crashes, it restarts automatically.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end border-t border-[#1d2b40] pt-3">
          <button
            onClick={onClose}
            className="rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
