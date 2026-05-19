import { supabase } from '../supabase';
import { RoundType } from '../types';

export async function generateBracket(tournamentId: string) {
  console.log('Generating bracket for tournament:', tournamentId);
  // 1. Fetch all necessary data
  const [poolsRes, matchesRes, playersRes] = await Promise.all([
    supabase.from('pools').select('*').eq('tournament_id', tournamentId).order('name'),
    supabase.from('matches').select('*, sets(*)').eq('tournament_id', tournamentId).eq('round', 'pool'),
    supabase.from('players').select('*').eq('tournament_id', tournamentId)
  ]);

  if (poolsRes.error) throw poolsRes.error;
  if (matchesRes.error) throw matchesRes.error;
  if (playersRes.error) throw playersRes.error;

  const pools = poolsRes.data || [];
  const poolIds = pools.map(p => p.id);
  
  const { data: poolPlayers, error: ppError } = await supabase
    .from('pool_players')
    .select('*')
    .in('pool_id', poolIds);

  if (ppError) throw ppError;

  const matches = matchesRes.data || [];
  const allPlayers = playersRes.data || [];
  const playersById = new Map(allPlayers.map(p => [p.id, p]));

  // 2. Calculate standings client-side (Mirroring usePools.ts logic)
  const qualifiedPlayers: any[] = [];

  for (const pool of pools) {
    const poolMatches = matches.filter(m => m.pool_id === pool.id);
    const playersInPool = (poolPlayers || []).filter(pp => pp.pool_id === pool.id);
    const playersMap = new Map<string, any>();

    playersInPool.forEach(pp => {
      const p = playersById.get(pp.player_id);
      if (p) {
        playersMap.set(p.id, {
          player_id: p.id,
          first_name: p.first_name,
          last_name: p.last_name,
          points: 0,
          sets_won: 0,
          sets_lost: 0,
          points_scored: 0,
          points_conceded: 0,
          matches_played: 0
        });
      }
    });

    poolMatches.forEach(m => {
      if (m.status === 'finished') {
        const sets = (m.sets as any[]) || [];
        const p1Sets = sets.filter(s => s.score_p1 > s.score_p2).length;
        const p2Sets = sets.filter(s => s.score_p2 > s.score_p1).length;
        
        const p1 = playersMap.get(m.player1_id || '');
        const p2 = playersMap.get(m.player2_id || '');

        if (p1) {
          p1.matches_played += 1;
          p1.sets_won += p1Sets;
          p1.sets_lost += p2Sets;
          p1.points_scored += sets.reduce((acc, s) => acc + (s.score_p1 || 0), 0);
          p1.points_conceded += sets.reduce((acc, s) => acc + (s.score_p2 || 0), 0);
          if (p1Sets > p2Sets) p1.points += 2;
          else if (p2Sets > p1Sets) p1.points += 0;
          else p1.points += 1; // Draw
        }
        if (p2) {
          p2.matches_played += 1;
          p2.sets_won += p2Sets;
          p2.sets_lost += p1Sets;
          p2.points_scored += sets.reduce((acc, s) => acc + (s.score_p2 || 0), 0);
          p2.points_conceded += sets.reduce((acc, s) => acc + (s.score_p1 || 0), 0);
          if (p2Sets > p1Sets) p2.points += 2;
          else if (p1Sets > p2Sets) p2.points += 0;
          else p2.points += 1; // Draw
        }
      }
    });

    const poolSorted = Array.from(playersMap.values()).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const diffA = a.sets_won - a.sets_lost;
      const diffB = b.sets_won - b.sets_lost;
      if (diffB !== diffA) return diffB - diffA;
      if (b.sets_won !== a.sets_won) return b.sets_won - a.sets_won;
      return (b.points_scored - b.points_conceded) - (a.points_scored - a.points_conceded);
    });

    poolSorted.slice(0, 2).forEach((s, idx) => {
      qualifiedPlayers.push({
        ...s,
        standing_rank: idx + 1,
        pool_id: pool.id
      });
    });
  }

  console.log('Qualified players found:', qualifiedPlayers.length);

  if (qualifiedPlayers.length < 2) {
    throw new Error('Pas assez de joueurs qualifiés (au moins 2 requis).');
  }

  // 3. Pairing logic and full tree generation
  const firsts = qualifiedPlayers.filter(p => p.standing_rank === 1);
  const seconds = qualifiedPlayers.filter(p => p.standing_rank === 2);
  const allBracketMatches: any[] = [];

  // Determine rounds needed based on number of participants
  const numQualifiers = qualifiedPlayers.length;
  let roundsToCreate: RoundType[] = [];

  if (numQualifiers <= 2) {
    roundsToCreate = ['final'];
  } else if (numQualifiers <= 4) {
    roundsToCreate = ['semifinal', 'final'];
  } else if (numQualifiers <= 8) {
    roundsToCreate = ['quarterfinal', 'semifinal', 'final'];
  } else {
    roundsToCreate = ['eighthfinal', 'quarterfinal', 'semifinal', 'final'];
  }

  // Always add 3rd place if we have more than 2 qualifiers
  if (numQualifiers > 2) {
    roundsToCreate.push('3rd_place');
  }

  const firstRound = roundsToCreate[0];
  const numFirstRoundMatches = Math.pow(2, (
    firstRound === 'eighthfinal' ? 4 : 
    firstRound === 'quarterfinal' ? 3 : 
    firstRound === 'semifinal' ? 2 : 1
  ) - 1);

  // 1. Initial round with players
  for (let i = 0; i < numFirstRoundMatches; i++) {
    const p1 = firsts[i];
    const p2 = seconds.length > i ? seconds[i] : null;
    
    allBracketMatches.push({
      tournament_id: tournamentId,
      player1_id: p1?.player_id || null,
      player2_id: p2?.player_id || null,
      round: firstRound,
      status: 'pending'
    });
  }

  // 2. Pre-create empty matches for all subsequent rounds INCLUDING FINAL & 3rd Place
  const subsequentRounds = ['eighthfinal', 'quarterfinal', 'semifinal', 'final']
    .filter(r => roundsToCreate.includes(r as RoundType) && r !== firstRound);

  for (const round of subsequentRounds) {
    const roundIdx = ['eighthfinal', 'quarterfinal', 'semifinal', 'final'].indexOf(round);
    const numMatchesInRound = Math.pow(2, (['eighthfinal', 'quarterfinal', 'semifinal', 'final'].length - 1) - roundIdx);
    
    for (let i = 0; i < numMatchesInRound; i++) {
      allBracketMatches.push({
        tournament_id: tournamentId,
        player1_id: null,
        player2_id: null,
        round: round as RoundType,
        status: 'pending'
      });
    }
  }

  // Explicitly add 3rd place match if needed (not part of the standard power-of-2 tree)
  if (roundsToCreate.includes('3rd_place')) {
    allBracketMatches.push({
      tournament_id: tournamentId,
      player1_id: null,
      player2_id: null,
      round: '3rd_place',
      status: 'pending'
    });
  }

  // 4. Update Database
  const { data: existingMatches } = await supabase
    .from('matches')
    .select('id')
    .eq('tournament_id', tournamentId)
    .neq('round', 'pool');

  if (existingMatches && existingMatches.length > 0) {
    const matchIds = existingMatches.map(m => m.id);
    await supabase.from('sets').delete().in('match_id', matchIds);
    await supabase.from('matches').delete().in('id', matchIds);
  }

  // Insert matches one by one to ensure distinct created_at for stable ordering in bracket progression
  for (const match of allBracketMatches) {
    const { error: insertError } = await supabase.from('matches').insert(match);
    if (insertError) throw insertError;
    // Small pause to ensure clear timestamp separation
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  await supabase.from('tournaments').update({ status: 'bracket' }).eq('id', tournamentId);
}
