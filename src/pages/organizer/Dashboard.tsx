import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTournament } from '../../hooks/useTournament';
import { Trophy, Users, Play, Clock, CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import { supabase } from '../../supabase';
import toast from 'react-hot-toast';

import { useMatches } from '../../hooks/useMatches';

function LiveMatchesPreview({ tournamentId }: { tournamentId: string }) {
  const { matches, loading } = useMatches(tournamentId);
  const activeMatches = matches.filter(m => m.status === 'in_progress').slice(0, 3);

  if (loading) return <div className="animate-pulse flex gap-6"><div className="h-40 bg-slate-100 rounded-3xl flex-1" /></div>;

  if (activeMatches.length === 0) {
    return (
      <div className="bg-slate-50 p-12 rounded-[2rem] border border-dashed border-slate-200 text-center text-slate-400">
        Aucun match en cours sur les tables.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {activeMatches.map(match => (
        <div key={match.id} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <span className="text-[10px] font-black uppercase bg-slate-900 text-white px-2 py-0.5 rounded">T{match.table_number}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold truncate flex-1 text-right">{match.player1?.last_name}</span>
            <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-xl border border-slate-100 font-black italic text-lg">
              <span>{match.sets?.filter(s => s.score_p1 > s.score_p2).length || 0}</span>
              <span className="text-slate-200">:</span>
              <span>{match.sets?.filter(s => s.score_p2 > s.score_p1).length || 0}</span>
            </div>
            <span className="text-sm font-bold truncate flex-1">{match.player2?.last_name}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { tournament, stats, loading } = useTournament();
  const navigate = useNavigate();

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'registration': return 'Inscriptions';
      case 'pools': return 'Phase de Poules';
      case 'bracket': return 'Tableau Final';
      case 'finished': return 'Terminé';
      default: return status;
    }
  };

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTournament, setNewTournament] = useState({
    name: '',
    date: new Date().toISOString().split('T')[0],
    nb_tables: 8,
    sets_to_win: 2,
    mode: 'players' as const
  });

  const [creating, setCreating] = useState(false);

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const toastId = toast.loading('Création du tournoi...');

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Vous devez être connecté pour créer un tournoi.');

      const { data, error } = await supabase
        .from('tournaments')
        .insert([{
          name: newTournament.name,
          date: newTournament.date,
          nb_tables: newTournament.nb_tables,
          sets_to_win: newTournament.sets_to_win,
          score_mode: newTournament.mode,
          status: 'registration'
        }])
        .select()
        .single();

      if (error) throw error;

      // Créer les tables physiques
      const tableRows = Array.from({ length: newTournament.nb_tables }, (_, i) => ({
        tournament_id: data.id,
        table_number: i + 1
      }));
      
      const { error: tablesError } = await supabase.from('tournament_tables').insert(tableRows);
      if (tablesError) throw tablesError;

      toast.success('Tournoi créé avec succès !', { id: toastId });
      window.location.reload(); 
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Erreur lors de la création du tournoi', { id: toastId });
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <div className="p-8 text-slate-400">Chargement...</div>;

  if (!tournament || tournament.status === 'finished') {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center mt-12">
        <div className="w-20 h-20 bg-indigo-100 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto mb-6">
          <Trophy className="w-10 h-10" />
        </div>
        <h1 className="text-3xl font-bold text-slate-900">
          {tournament?.status === 'finished' ? 'Tournoi Terminé !' : 'Bienvenue sur TournoisTT'}
        </h1>
        <p className="text-slate-500 mt-4 mb-8">
          {tournament?.status === 'finished' 
            ? `Le tournoi "${tournament.name}" est terminé. Vous pouvez consulter les résultats ou lancer un nouvel événement.`
            : "Vous n'avez pas encore de tournoi actif. Commencez par créer votre premier événement pour gérer les inscriptions et les scores."}
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <button 
            onClick={() => setShowCreateModal(true)}
            className="px-8 py-4 bg-indigo-600 text-white font-bold rounded-2xl shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-2"
          >
            <Trophy className="w-5 h-5" />
            {tournament?.status === 'finished' ? 'Lancer un nouveau tournoi' : 'Créer mon premier tournoi'}
          </button>
          {tournament?.status === 'finished' && (
            <button 
              onClick={() => navigate('/organizer/bracket')}
              className="px-8 py-4 bg-white text-slate-700 border border-slate-200 font-bold rounded-2xl hover:bg-slate-50 transition-all"
            >
              Voir les résultats
            </button>
          )}
        </div>

        {showCreateModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl"
            >
              <h2 className="text-2xl font-bold mb-6">Nouveau Tournoi</h2>
              <form onSubmit={handleCreateTournament} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nom du tournoi</label>
                  <input 
                    required 
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    value={newTournament.name}
                    onChange={e => setNewTournament({...newTournament, name: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                  <input 
                    type="date"
                    required 
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    value={newTournament.date}
                    onChange={e => setNewTournament({...newTournament, date: e.target.value})}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nombre de tables</label>
                    <input 
                      type="number"
                      required 
                      min="1"
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                      value={isNaN(newTournament.nb_tables) ? '' : newTournament.nb_tables}
                      onChange={e => {
                        const val = parseInt(e.target.value);
                        setNewTournament({...newTournament, nb_tables: isNaN(val) ? 0 : val});
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Sets gagnants</label>
                    <select 
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                      value={isNaN(newTournament.sets_to_win) ? 2 : newTournament.sets_to_win}
                      onChange={e => {
                        const val = parseInt(e.target.value);
                        setNewTournament({...newTournament, sets_to_win: isNaN(val) ? 2 : val});
                      }}
                    >
                      <option value={2}>2 (Best of 3)</option>
                      <option value={3}>3 (Best of 5)</option>
                    </select>
                  </div>
                </div>
                <div className="pt-4 flex gap-3">
                  <button 
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="flex-1 px-6 py-3 bg-slate-100 text-slate-600 font-bold rounded-xl"
                  >
                    Annuler
                  </button>
                  <button 
                    type="submit"
                    disabled={creating}
                    className="flex-1 px-6 py-3 bg-indigo-600 text-white font-bold rounded-xl shadow-lg shadow-indigo-100 disabled:opacity-50"
                  >
                    {creating ? 'Création...' : 'Créer'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-12 gap-6">
        <div>
          <h1 className="text-4xl font-black tracking-tight text-slate-900">
            {tournament?.name || 'Aucun tournoi actif'}
          </h1>
          <div className="flex items-center gap-4 mt-3">
            <span className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full border border-indigo-100 uppercase tracking-wider">
              <Clock className="w-3 h-3" />
              {getStatusLabel(tournament?.status || '')}
            </span>
            <span className="text-slate-400 text-sm font-medium">
              📅 {tournament?.date ? new Date(tournament.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
            </span>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4 min-w-[200px]">
            <div className="w-12 h-12 bg-green-50 text-green-600 rounded-xl flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Progression</p>
              <p className="text-xl font-black text-slate-900">
                {stats.matchesTotal > 0 ? Math.round((stats.matchesDone / stats.matchesTotal) * 100) : 0}%
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
        <motion.div 
          whileHover={{ y: -4 }}
          className="bg-white p-8 rounded-3xl shadow-sm border border-slate-200 relative overflow-hidden group"
        >
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <Users className="w-24 h-24" />
          </div>
          <h3 className="text-slate-400 text-sm font-bold uppercase tracking-widest">Joueurs inscrits</h3>
          <p className="text-5xl font-black text-slate-900 mt-4 tracking-tighter">{stats.players}</p>
          <div className="h-1.5 w-12 bg-indigo-500 rounded-full mt-6" />
        </motion.div>

        <motion.div 
          whileHover={{ y: -4 }}
          className="bg-white p-8 rounded-3xl shadow-sm border border-slate-200 relative overflow-hidden group"
        >
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <Play className="w-24 h-24" />
          </div>
          <h3 className="text-slate-400 text-sm font-bold uppercase tracking-widest">Matchs terminés</h3>
          <p className="text-5xl font-black text-slate-900 mt-4 tracking-tighter">
            {stats.matchesDone} <span className="text-2xl text-slate-200 italic">/ {stats.matchesTotal}</span>
          </p>
          <div className="h-1.5 w-12 bg-green-500 rounded-full mt-6" />
        </motion.div>

        <motion.div 
          whileHover={{ y: -4 }}
          className="bg-white p-8 rounded-3xl shadow-sm border border-slate-200 relative overflow-hidden group"
        >
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <Trophy className="w-24 h-24" />
          </div>
          <h3 className="text-slate-400 text-sm font-bold uppercase tracking-widest">Tables en salle</h3>
          <p className="text-5xl font-black text-slate-900 mt-4 tracking-tighter">{tournament?.nb_tables || 0}</p>
          <div className="h-1.5 w-12 bg-amber-500 rounded-full mt-6" />
        </motion.div>
      </div>

      {tournament?.status !== 'registration' && (
        <div className="mb-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold flex items-center gap-3">
              <span className="w-3 h-3 bg-red-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.5)]" />
              Direct Tables
            </h2>
            <button 
              onClick={() => navigate('/organizer/scores')}
              className="text-indigo-600 text-sm font-bold hover:underline"
            >
              Voir tout →
            </button>
          </div>
          <LiveMatchesPreview tournamentId={tournament.id} />
        </div>
      )}

      <div className="bg-slate-900 p-8 rounded-[2rem] text-white overflow-hidden relative shadow-2xl shadow-indigo-500/20">
        <div className="relative z-10">
          <h2 className="text-2xl font-bold mb-2">Tournoi en cours</h2>
          <p className="text-slate-400 mb-8 max-w-md">Gérez vos poules et les affectations de tables en temps réel.</p>
          <div className="flex gap-4">
            <button 
              onClick={() => navigate('/organizer/scores')}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-600/20 active:scale-95"
            >
              Superviser les tables
            </button>
            <a 
              href="/organizer/print"
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl transition-all border border-slate-700 text-center flex items-center justify-center"
            >
              Imprimer les QR
            </a>
          </div>
        </div>
        <div className="absolute -bottom-12 -right-12 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl" />
      </div>
    </div>
  );
}
