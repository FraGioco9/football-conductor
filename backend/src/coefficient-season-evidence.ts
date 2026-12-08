import divisions from '../../data/divisions.json' with { type: 'json' };
import { domesticUnits, internationalUnits, countryUnits, type Fraction } from './domain/qualification/coefficients.ts';
import { rankLeagueTable } from './league-standings.ts';
import type { LineupSeasonReplayV1 } from './lineup-season-replay.ts';
import type { FinalizedSportingMatch } from './knockout-progression.ts';

type CupStage = 0 | 1 | 2 | 3 | 4 | 5;

interface CupProgress {
  wins: number;
  draws: number;
  stage: CupStage;
  directQuarterfinal: boolean;
}

export interface ClubSeasonCoefficient {
  clubId: string;
  countryId: string;
  domesticUnits: number;
  internationalUnits: number;
}

export interface SeasonCoefficientEvidence {
  season: number;
  throughDay: number;
  clubs: ClubSeasonCoefficient[];
  countries: { countryId: string; units: Fraction }[];
}

function coefficientMatchPoints(score: Pick<FinalizedSportingMatch, 'homeGoals' | 'awayGoals'>): [number, number] {
  if (score.homeGoals === score.awayGoals) return [1, 1];
  return score.homeGoals > score.awayGoals ? [2, 0] : [0, 2];
}

/** Projects the active roster from a verified official replay. */
export async function deriveSeasonCoefficientEvidence(
  replay: LineupSeasonReplayV1,
): Promise<SeasonCoefficientEvidence> {
  const { snapshot, schedule, lastDay, results, ties } = replay.progression;
  const clubs = new Map<string, ClubSeasonCoefficient>();
  const countryParticipants = new Map<string, number[]>();

  for (const binding of snapshot.bindings) {
    const domestic = divisions.find(division => division.id === binding.competitionId);
    if (!domestic) continue;
    const { countryId } = domestic;
    const fixtures = schedule.fixtures.filter(fixture => fixture.competitionId === binding.competitionId);
    const coverage = fixtures.some(fixture => fixture.day > lastDay) ? { throughDay: lastDay } : undefined;
    const table = await rankLeagueTable(binding.competitionId, binding.clubIds, fixtures, results, schedule.seed, coverage);
    for (const { clubId, rank } of table) {
      clubs.set(clubId, {
        clubId,
        countryId,
        domesticUnits: domesticUnits(domestic.tier === 1 ? 1 : 2, rank),
        internationalUnits: 0,
      });
    }
  }

  for (const binding of snapshot.bindings) {
    const competition = binding.competitionId;
    if (competition !== 'int-1' && competition !== 'int-2') continue;

    const participants = new Map<string, CupProgress>();
    for (const clubId of binding.clubIds) {
      participants.set(clubId, { wins: 0, draws: 0, stage: 0, directQuarterfinal: false });
    }
    const getParticipant = (clubId: string): CupProgress => {
      const participant = participants.get(clubId);
      if (!participant) throw new Error('Invalid cup participant in coefficient evidence');
      return participant;
    };

    const leagueFixtures = schedule.fixtures.filter(fixture => fixture.competitionId === competition);
    if (leagueFixtures.every(fixture => fixture.day <= lastDay)) {
      const table = await rankLeagueTable(competition, binding.clubIds, leagueFixtures, results, schedule.seed);
      for (const { clubId, rank } of table.slice(0, 12)) {
        const participant = getParticipant(clubId);
        participant.stage = rank <= 4 ? 2 : 1;
        participant.directQuarterfinal = rank <= 4;
      }
    }

    const cupTies = [...ties.values()].filter(tie => tie.competitionId === competition);
    for (const tie of cupTies) {
      const lastLeg = tie.fixtures.at(-1)?.fixture;
      if (!lastLeg) throw new Error('Missing knockout fixture in coefficient evidence');
      const winner = results.get(lastLeg.id)?.winnerClubId;
      if (!winner) continue;

      const advancement: CupStage = tie.phaseId === 'playoffs' ? 2
        : tie.phaseId === 'quarterfinals' ? 3
        : tie.phaseId === 'semifinals' ? 4
        : tie.phaseId === 'final' ? 5 : 0;
      if (!advancement) throw new Error('Unknown knockout phase in coefficient evidence');
      const participant = getParticipant(winner);
      if (advancement > participant.stage) participant.stage = advancement;
    }

    const cupFixtures = [...leagueFixtures, ...cupTies.flatMap(tie => tie.fixtures.map(leg => leg.fixture))];
    for (const fixture of cupFixtures) {
      if (fixture.day > lastDay) continue;
      const score = results.get(fixture.id);
      if (!score) throw new Error('Missing cup score in coefficient evidence');
      const [home, away] = coefficientMatchPoints(score);
      if (home === 2) getParticipant(fixture.homeClubId).wins++;
      if (away === 2) getParticipant(fixture.awayClubId).wins++;
      if (home === 1) {
        getParticipant(fixture.homeClubId).draws++;
        getParticipant(fixture.awayClubId).draws++;
      }
    }

    for (const [clubId, participant] of participants) {
      const club = clubs.get(clubId);
      if (!club) throw new Error('Missing domestic membership in coefficient evidence');
      club.internationalUnits = internationalUnits(
        competition, participant.wins, participant.draws, participant.stage, participant.directQuarterfinal,
      );
      const scores = countryParticipants.get(club.countryId) ?? [];
      scores.push(club.internationalUnits);
      countryParticipants.set(club.countryId, scores);
    }
  }

  const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return {
    season: schedule.season,
    throughDay: lastDay,
    clubs: [...clubs.values()].sort((a, b) => compareIds(a.clubId, b.clubId)),
    countries: [...countryParticipants.keys()].sort(compareIds).map(countryId => ({
      countryId,
      units: countryUnits(countryParticipants.get(countryId)!),
    })),
  };
}
