import React from 'react';
import { ArrowRight, X } from 'lucide-react';

export const GuideModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onOpenFullGuide?: () => void;
}> = ({ open, onClose, onOpenFullGuide }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#24344d] bg-[#0f172a] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1d2b40] pb-3">
          <h2 className="text-base font-semibold text-slate-100">Quick Reference Guide</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#1e2c42] hover:text-white"
            aria-label="Close guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-300">
          <div>
            <h3 className="font-semibold text-slate-100">1. Material Flow &amp; Conservation</h3>
            <p className="mt-1 text-slate-400">
              Inbound shipments arrive at west dock doors → robots deliver storage racks to inbound stations for stowing → racks return to storage → orders release to east pick stations → workers pick SKUs into order totes → full totes load onto tote racks → robots carry tote racks to outbound docks → trucks depart on schedule. Every unit exists in exactly one bucket at all times, verified every tick.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">2. Live Floor Navigation &amp; Traffic Rules</h3>
            <p className="mt-1 text-slate-400">
              Drag to pan and scroll to zoom across the 160 × 100 floor. Click any robot, rack, or station to highlight its route or queue. Use Rack Finder (left), Station Monitor, and Manual Control (including Arrow-key driving). Robots obey a strict checkerboard one-way lane graph with space-time reservations, exit admission at intersections, and single-file station queues.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">3. Analysis, Safety &amp; Exports</h3>
            <p className="mt-1 text-slate-400">
              Use <strong className="text-slate-200">Delay Analyzer</strong> for the 7-part trip delay breakdown, <strong className="text-slate-200">Safety</strong> for restricted zones, station lockouts (LOTO), and faulty robot stops, <strong className="text-slate-200">Rack Loading</strong> for 4 × 4 manual stow and rules, and <strong className="text-slate-200">Data Export</strong> for 7 Tableau-ready CSV tables with SQL queries.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">4. Strategy Lab &amp; Safe JS Sandbox</h3>
            <p className="mt-1 text-slate-400">
              Customize all 6 decision points using built-in rules, the weighted factor builder, or JavaScript functions inside an isolated Web Worker sandbox with a hard timeout. Run paired 10-seed experiments comparing FIFO, Earliest Cut-Off, and Highest Priority on identical demand.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-100">5. Diagnostics (30 Checks)</h3>
            <p className="mt-1 text-slate-400">
              Automated checks run inside a separate test worker covering inventory balance, zero collisions, determinism, safety lockouts, CSV/SQL reconciliation, strategy divergence, 1,000-robot stress, and the deadlock-rate regression guard.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1d2b40] pt-3">
          {onOpenFullGuide ? (
            <button
              onClick={() => {
                onClose();
                onOpenFullGuide();
              }}
              className="inline-flex items-center gap-1 rounded border border-[#2a3b56] bg-[#131e30] px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-[#1c2b44]"
            >
              Open Full How-To Guide <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span />
          )}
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
