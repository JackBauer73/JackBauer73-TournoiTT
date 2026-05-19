import { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { Player } from '../types';
import toast from 'react-hot-toast';

export function usePlayers(tournamentId?: string) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchPlayers = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('players')
        .select('*')
        .order('registered_at', { ascending: false });

      if (tournamentId) {
        query = query.eq('tournament_id', tournamentId);
      }

      const { data, error } = await query;

      if (error) throw error;
      setPlayers(data || []);
    } catch (error: any) {
      toast.error('Erreur lors du chargement des joueurs');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const addPlayer = async (player: Omit<Player, 'id' | 'registered_at'>) => {
    try {
      // Vérifier doublon nom + prénom
      const { data: existing } = await supabase
        .from('players')
        .select('id')
        .eq('tournament_id', player.tournament_id)
        .ilike('last_name', player.last_name)
        .ilike('first_name', player.first_name);

      if (existing && existing.length > 0) {
        toast.error(`⚠️ ${player.first_name} ${player.last_name} est déjà inscrit(e) !`);
        return null;
      }

      const { data, error } = await supabase
        .from('players')
        .insert([player])
        .select();

      if (error) throw error;
      setPlayers(prev => [data[0], ...prev]);
      toast.success('Joueur ajouté avec succès');
      return data[0];
    } catch (error: any) {
      toast.error('Erreur lors de l’ajout du joueur');
      console.error(error);
      return null;
    }
  };

  const deletePlayer = async (id: string) => {
    try {
      const { error } = await supabase
        .from('players')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setPlayers(prev => prev.filter(p => p.id !== id));
      toast.success('Joueur supprimé');
    } catch (error: any) {
      toast.error('Erreur lors de la suppression');
      console.error(error);
    }
  };

  useEffect(() => {
    fetchPlayers();
  }, [tournamentId]);

  return {
    players,
    loading,
    addPlayer,
    deletePlayer,
    refresh: fetchPlayers
  };
}
