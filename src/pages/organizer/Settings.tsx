import React from 'react';
import { useTournament } from '../../hooks/useTournament';
import { QRCodeSVG } from 'qrcode.react';
import { Printer } from 'lucide-react';

export default function Settings() {
  const { tournament } = useTournament();
  const baseUrl = window.location.origin;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 border-l-4 border-indigo-500 pl-4">
            Paramètres
          </h1>
          <p className="text-slate-500 mt-2 pl-4">
            Configurez votre tournoi et imprimez les supports de table.
          </p>
        </div>
        <a
          href="/organizer/print"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-6 py-2.5 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 transition-all shadow-lg"
        >
          <Printer className="w-5 h-5" />
          Imprimer les QR Codes
        </a>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden p-8 mb-12">
        <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
          <div className="w-2 h-6 bg-indigo-500 rounded-full" />
          Configuration Technique
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <label className="block text-sm font-bold text-slate-400 uppercase tracking-widest mb-2">Nombre de tables</label>
            <div className="text-lg font-black text-slate-900">{tournament?.nb_tables || 0} tables physiques</div>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-400 uppercase tracking-widest mb-2">Mode de saisie</label>
            <div className="text-lg font-black text-slate-900">
              {tournament?.score_mode === 'players' ? 'Joueurs direct (Mode Rapide)' : 'Arbitre + Validation'}
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-400 uppercase tracking-widest mb-2">Sets gagnants</label>
            <div className="text-lg font-black text-slate-900">{tournament?.sets_to_win || 2} sets (Best of {((tournament?.sets_to_win || 2) * 2) - 1})</div>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-400 uppercase tracking-widest mb-2">Points par set</label>
            <div className="text-lg font-black text-slate-900">{tournament?.points_per_set || 11} points</div>
          </div>
        </div>
      </div>
    </div>
  );
}
