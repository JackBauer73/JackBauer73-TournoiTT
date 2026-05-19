import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTournament } from '../../hooks/useTournament';
import { usePlayers } from '../../hooks/usePlayers';
import { usePools } from '../../hooks/usePools';
import { generatePools } from '../../utils/generatePools';
import { generatePoolMatches } from '../../utils/generateMatches';
import { generateBracket } from '../../utils/generateBracket';
import { supabase } from '../../supabase';
import toast from 'react-hot-toast';
import { Play, Grid3X3, Trophy, ChevronRight } from 'lucide-react';

export default function Pools() {
  const navigate = useNavigate();
  const { tournament, refresh: refreshTournament } = useTournament();
  const { players } = usePlayers(tournament?.id);
  const { pools, matches, standings, loading, refresh: refreshPools } = usePools(tournament?.id);
  const [generating, setGenerating] = useState(false);

  const handleGeneratePools = async () => {
    if (!tournament || players.length < 3) {
      toast.error('Il faut au moins 3 joueurs pour générer des poules.');
      return;
    }

    setGenerating(true);
    try {
      const poolsData = generatePools(players);
      
      // 1. Créer les poules
      const { data: createdPools, error: poolError } = await supabase
        .from('pools')
        .insert(poolsData.map((_, i) => ({
          tournament_id: tournament.id,
          name: `Poule ${String.fromCharCode(65 + i)}`
        })))
        .select();

      if (poolError) throw poolError;

      // 2. Créer les liaisons pool_players
      const poolPlayersRows = createdPools.flatMap((pool, i) =>
        poolsData[i].map(player => ({ pool_id: pool.id, player_id: player.id }))
      );
      const { error: ppError } = await supabase.from('pool_players').insert(poolPlayersRows);
      if (ppError) throw ppError;

      // 3. Générer les matchs round-robin
      const allMatches = createdPools.flatMap((pool, i) =>
        generatePoolMatches(poolsData[i].map(p => p.id), pool.id, tournament.id)
      );
      const { error: matchError } = await supabase.from('matches').insert(allMatches);
      if (matchError) throw matchError;

      // 4. Passer le tournoi en statut 'pools'
      await supabase.from('tournaments')
        .update({ status: 'pools' })
        .eq('id', tournament.id);

      toast.success('✅ Poules générées avec succès !');
    } catch (error) {
      console.error(error);
      toast.error('Erreur lors de la génération des poules');
    } finally {
      setGenerating(false);
    }
  };

  const handleLaunchPool = async (poolId: string) => {
    if (!tournament) return;

    try {
      // 1. Trouver les matchs en attente de cette poule
      const pendingPoolMatches = matches
        .filter(m => m.pool_id === poolId && m.status === 'pending');

      if (pendingPoolMatches.length === 0) {
        toast('Tous les matchs de cette poule sont déjà lancés ou terminés.');
        return;
      }

      // 2. Trouver les tables occupées
      const { data: busyMatches } = await supabase
        .from('matches')
        .select('table_number')
        .eq('tournament_id', tournament.id)
        .eq('status', 'in_progress');

      const busyTableNumbers = busyMatches?.map(m => m.table_number).filter(Boolean) || [];
      
      // 3. Identifier les tables libres
      const freeTables = Array.from({ length: tournament.nb_tables }, (_, i) => i + 1)
        .filter(n => !busyTableNumbers.includes(n));

      if (freeTables.length === 0) {
        toast.error('Aucune table libre pour le moment.');
        return;
      }

      // 4. Assigner les tables aux matchs
      const matchesToLaunch = pendingPoolMatches.slice(0, freeTables.length);
      const updates = matchesToLaunch.map((match, i) => 
        supabase.from('matches').update({
          table_number: freeTables[i],
          status: 'in_progress',
          started_at: new Date().toISOString()
        }).eq('id', match.id)
      );

      await Promise.all(updates);
      
      // 5. Mettre à jour le statut de la poule
      await supabase.from('pools').update({ status: 'in_progress' }).eq('id', poolId);

      toast.success(`🏓 ${matchesToLaunch.length} match(s) lancé(s) sur les tables libres !`);
      // Use refresh from usePools/useTournament
      refreshPools();
    } catch (error) {
      console.error(error);
      toast.error('Erreur lors du lancement de la poule');
    }
  };

  const handleLaunchSingleMatch = async (matchId: string) => {
    if (!tournament) return;

    try {
      const { data: busyMatches } = await supabase
        .from('matches')
        .select('table_number')
        .eq('tournament_id', tournament.id)
        .eq('status', 'in_progress');

      const busyTableNumbers = busyMatches?.map(m => m.table_number).filter(Boolean) || [];
      const freeTables = Array.from({ length: tournament.nb_tables }, (_, i) => i + 1)
        .filter(n => !busyTableNumbers.includes(n));

      if (freeTables.length === 0) {
        toast.error('Veuillez attendre qu’une table se libère.');
        return;
      }

      await supabase.from('matches').update({
        table_number: freeTables[0],
        status: 'in_progress',
        started_at: new Date().toISOString()
      }).eq('id', matchId);

      toast.success(`Match lancé sur la table ${freeTables[0]}`);
      refreshPools();
    } catch (error) {
      console.error(error);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-400">Chargement...</div>;

  if (tournament?.status === 'registration') {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center">
        <div className="mb-8">
          <div className="w-20 h-20 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-6">
            <Grid3X3 className="w-10 h-10" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Génération des Poules</h1>
          <p className="text-slate-500 mt-4 max-w-md mx-auto">
            Une fois tous les joueurs inscrits, vous pouvez générer les poules automatiquement. 
            Le système équilibrera les niveaux en utilisant une répartition en serpentin.
          </p>
        </div>

        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm mb-8">
          <div className="flex items-center justify-center gap-12 text-center">
            <div>
              <p className="text-sm text-slate-400 font-medium uppercase tracking-wider">Joueurs</p>
              <p className="text-4xl font-black text-slate-900 mt-1">{players.length}</p>
            </div>
            <div className="w-px h-12 bg-slate-100" />
            <div>
              <p className="text-sm text-slate-400 font-medium uppercase tracking-wider">Poules</p>
              <p className="text-4xl font-black text-slate-900 mt-1">{Math.ceil(players.length / 4)}</p>
            </div>
          </div>
        </div>

        <button
          onClick={handleGeneratePools}
          disabled={generating || players.length < 3}
          className="inline-flex items-center gap-3 px-8 py-4 bg-indigo-600 text-white rounded-2xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-200 disabled:opacity-50 disabled:shadow-none"
        >
          {generating ? 'Génération en cours...' : 'Générer les Poules'}
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 border-l-4 border-indigo-500 pl-4">
            Phase de Poules
          </h1>
          <p className="text-slate-500 mt-2 pl-4">
            Suivez les matchs et les classements en direct.
          </p>
        </div>
        {matches.length > 0 && tournament?.status === 'pools' && (
          <button
            onClick={async () => {
              const allFinished = matches.every(m => m.status === 'finished');
              if (!allFinished) {
                if (!confirm('Attention: Tous les matchs ne sont pas terminés. Voulez-vous quand même clore la phase de poules et générer le tableau final ?')) return;
              } else {
                if (!confirm('Voulez-vous clore la phase de poules et générer le tableau final ?')) return;
              }
              
              setGenerating(true);
              try {
                // Call the unified generation function
                await generateBracket(tournament.id);
                toast.success('Phase de poules terminée ! Direction le tableau.');
                await refreshTournament();
                navigate('/organizer/bracket');
              } catch (err: any) {
                console.error(err);
                toast.error(err.message || 'Erreur lors de la validation');
              } finally {
                setGenerating(false);
              }
            }}
            disabled={generating}
            className="flex items-center gap-2 px-6 py-3 bg-green-600 text-white rounded-2xl font-bold hover:bg-green-700 transition-all shadow-xl shadow-green-100 disabled:opacity-50"
          >
            <Trophy className="w-5 h-5" />
            {generating ? 'Génération...' : 'Créer le Tableau Final'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        {pools.map((pool) => (
          <div key={pool.id} className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden border-t-4 border-t-indigo-500">
            <div className="p-6 bg-slate-50/50 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{pool.name}</h2>
                <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  pool.status === 'finished' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                }`}>
                  {pool.status === 'finished' ? 'Terminée' : 'En cours'}
                </span>
              </div>
              {pool.status !== 'finished' && (
                <button
                  onClick={() => handleLaunchPool(pool.id)}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800 transition-all shadow-md"
                >
                  <Play className="w-4 h-4" />
                  Lancer les matchs
                </button>
              )}
            </div>

            <div className="p-6">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Classement</h3>
              <div className="overflow-x-auto mb-8">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-400 italic">
                      <th className="pb-3 font-medium">Pos</th>
                      <th className="pb-3 font-medium">Joueur</th>
                      <th className="pb-3 font-medium text-center">Pts</th>
                      <th className="pb-3 font-medium text-center">Sets</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {(() => {
                      const poolMatches = matches.filter(m => m.pool_id === pool.id);
                      const playerIdsInPool = new Set(poolMatches.flatMap(m => [m.player1_id, m.player2_id]));
                      const poolStandings = standings
                        .filter(s => s.pool_id === pool.id || playerIdsInPool.has(s.player_id))
                        .sort((a, b) => a.standing_rank - b.standing_rank);

                      if (poolStandings.length === 0) {
                        return (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-slate-400 italic">
                              En attente des premiers résultats...
                            </td>
                          </tr>
                        );
                      }
                      
                      return poolStandings.map((s) => {
                        const isTargetRank = s.standing_rank <= 2;
                        const isComplete = poolMatches.length > 0 && poolMatches.every(m => m.status === 'finished');
                        
                        return (
                          <tr key={s.player_id} className={`group transition-colors ${isTargetRank && isComplete ? 'bg-green-50/40' : ''}`}>
                            <td className="py-3 px-2">
                              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${
                                isTargetRank && isComplete 
                                  ? 'bg-green-600 text-white shadow-lg shadow-green-200 scale-110' 
                                  : 'bg-slate-100 text-slate-400'
                              }`}>
                                {s.standing_rank}
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-2">
                                <div className="font-semibold text-slate-900">{s.first_name} {s.last_name}</div>
                                {isTargetRank && isComplete && (
                                  <Trophy className="w-3 h-3 text-amber-500 animate-bounce" />
                                )}
                              </div>
                              <div className="text-xs text-slate-400 italic">{s.club || 'Sans club'}</div>
                            </td>
                            <td className="py-3 text-center font-bold text-slate-700 px-2">
                              <span className={s.points > 0 ? 'text-indigo-600' : ''}>{s.points}</span>
                            </td>
                            <td className="py-3 text-center font-medium text-slate-500 tabular-nums text-xs">
                              <span className="text-green-600">{s.sets_won}</span>
                              <span className="mx-1 text-slate-300">/</span>
                              <span className="text-red-500">{s.sets_lost}</span>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>

              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Matchs</h3>
              <div className="space-y-3">
                {matches.filter(m => m.pool_id === pool.id).map((match) => (
                  <div key={match.id} className="flex flex-col p-3 rounded-xl border border-slate-100 bg-slate-50/10 group hover:border-indigo-200 transition-colors">
                    <div className="flex items-center justify-between mb-2">
                       <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                         match.status === 'in_progress' ? 'bg-blue-100 text-blue-700' : 
                         match.status === 'finished' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-400'
                       }`}>
                         {match.status === 'in_progress' ? `Table ${match.table_number}` : 
                          match.status === 'finished' ? 'Terminé' : 'En attente'}
                       </span>
                       {match.status === 'pending' && (
                         <button 
                           onClick={() => handleLaunchSingleMatch(match.id)}
                           className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-900 transition-colors"
                         >
                           <Play className="w-3 h-3" />
                         </button>
                       )}
                    </div>
                    
                    <div className="flex items-center gap-4">
                      <div className="flex-1 text-right font-semibold text-slate-700 truncate">
                        {match.player1?.last_name}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded bg-white border border-slate-200 flex items-center justify-center font-black text-slate-900 tabular-nums">
                          {match.sets?.filter(s => s.score_p1 > s.score_p2).length || 0}
                        </div>
                        <div className="text-slate-300 font-bold">:</div>
                        <div className="w-8 h-8 rounded bg-white border border-slate-200 flex items-center justify-center font-black text-slate-900 tabular-nums">
                          {match.sets?.filter(s => s.score_p2 > s.score_p1).length || 0}
                        </div>
                      </div>
                      <div className="flex-1 text-left font-semibold text-slate-700 truncate">
                        {match.player2?.last_name}
                      </div>
                    </div>

                    {match.sets && match.sets.length > 0 && (
                      <div className="mt-2 flex justify-center gap-3 text-[10px] tabular-nums font-medium">
                        {match.sets.map((s, idx) => (
                          <div key={s.id || idx} className="bg-white px-1.5 py-0.5 rounded border border-slate-100 shadow-sm text-slate-500">
                            {s.score_p1}-{s.score_p2}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {matches.length > 0 && matches.every(m => m.status === 'finished') && (
        <div className="mt-12 bg-slate-900 rounded-[2.5rem] p-10 text-white shadow-2xl shadow-indigo-500/20 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl -mr-32 -mt-32" />
          <div className="relative z-10 text-center max-w-2xl mx-auto">
            <Trophy className="w-16 h-16 text-amber-400 mx-auto mb-6 drop-shadow-[0_0_15px_rgba(251,191,36,0.3)]" />
            <h2 className="text-3xl font-black mb-4 tracking-tight">Phase de Poules Terminée</h2>
            <p className="text-slate-400 mb-8">
              Le classement final a été calculé. Voici la liste des joueurs qualifiés pour le tableau final.
            </p>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-left mb-8">
              {pools.map(pool => {
                const poolMatches = matches.filter(m => m.pool_id === pool.id);
                const playerIdsInPool = new Set(poolMatches.flatMap(m => [m.player1_id, m.player2_id]));

                const poolQualified = standings
                  .filter(s => (s.pool_id === pool.id || playerIdsInPool.has(s.player_id)) && (s.standing_rank <= 2))
                  .sort((a, b) => a.standing_rank - b.standing_rank);
                  
                return (
                  <div key={pool.id} className="bg-white/5 border border-white/10 rounded-2xl p-5 backdrop-blur-sm">
                    <h3 className="text-indigo-400 font-bold mb-3 flex items-center gap-2">
                      <ChevronRight className="w-4 h-4" />
                      {pool.name}
                    </h3>
                    <div className="space-y-2">
                      {poolQualified.map((q) => (
                        <div key={q.player_id} className="flex justify-between items-center bg-white/5 px-3 py-2 rounded-xl">
                          <span className="font-semibold text-sm">
                            <span className="text-slate-500 mr-2">#{q.standing_rank}</span>
                            {q.last_name.toUpperCase()} {q.first_name[0]}.
                          </span>
                          <span className="text-[10px] bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full font-bold">QUALIFIÉ</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={async () => {
                const allFinished = matches.every(m => m.status === 'finished');
                if (!allFinished) {
                  if (!confirm('Attention: Tous les matchs ne sont pas terminés. Voulez-vous quand même clore la phase de poules et générer le tableau final ?')) return;
                } else {
                  if (!confirm('Voulez-vous clore la phase de poules et générer le tableau final ?')) return;
                }
                
                setGenerating(true);
                try {
                  await generateBracket(tournament.id);
                  toast.success('Phase de poules terminée ! Direction le tableau.');
                  await refreshTournament();
                  navigate('/organizer/bracket');
                } catch (err: any) {
                  console.error(err);
                  toast.error(err.message || 'Erreur lors de la validation');
                } finally {
                  setGenerating(false);
                }
              }}
              disabled={generating}
              className="px-10 py-5 bg-green-500 text-white rounded-[2rem] font-black text-xl hover:bg-green-600 transition-all shadow-2xl shadow-green-500/20 disabled:opacity-50 flex items-center gap-3 mx-auto"
            >
              <Trophy className="w-8 h-8" />
              {generating ? 'Génération...' : 'Créer le Tableau Final'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
