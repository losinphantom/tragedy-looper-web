import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { getGoodwillNinjaClaimChoices, getNinjaClaimChoices, recordRevealedRole } from '../revealTracker';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

type Route = 'office' | 'miko' | 'confession' | 'final';

function open({
  role = 'ninja', route = 'office', automatic = false, alternate = 'factor', paranoia = 2,
}: { role?: string; route?: Route; automatic?: boolean; alternate?: string; paranoia?: number } = {}) {
  const start = route === 'confession' ? 'incidents' : route === 'final' ? 'final_guess' : 'goodwill_window';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === start },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.maxLoops = 2;
      G.day = G.daysPerLoop = 1;
      G.v1.settings.autoResolve = automatic;
      G.v1.settings.playerCount = 2;
      G.v1.scheduledIncidents = [{ day: 1, incidentId: 'confession' }];
      G.v1.incidentCulprits = { '1_confession': 'office_worker' };
      G.scriptOpen = {
        tragedySetId: 'midnight_zone', loops: 2, daysPerLoop: 1, specialRules: [],
        incidentSchedule: G.v1.scheduledIncidents,
      };
      G.v1.characters = {
        office_worker: { alive: true, locationId: 'city', tokens: { ...createEmptyTokenBag(), goodwill: route === 'office' ? 3 : 0, paranoia } },
        shrine_maiden: { alive: true, locationId: 'city', tokens: { ...createEmptyTokenBag(), goodwill: route === 'miko' ? 5 : 0 } },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      G.v1.hiddenRoles = { office_worker: role, doctor: alternate };
      G.v1.activePlots = ['top_secret_report'];
      G.v1.activeRuleDefinitions = buildActiveRules('midnight_zone', G.v1.activePlots, G.v1.hiddenRoles, G.v1.scheduledIncidents);
      if (route === 'final') recordRevealedRole(G, 'office_worker', 'ninja', 'factor');
      return G;
    },
  };

  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  let leader = connect('1');
  director.start();
  leader.start();

  return {
    director,
    leader: () => leader,
    mm: () => director.getState()!,
    state: () => leader.getState()!,
    snapshot: () => {
      const { G, ctx, _stateID, log } = leader.getState()!;
      return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
        /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
      ));
    },
    reconnect: () => { leader.stop(); leader = connect('1'); leader.start(); },
    stop: () => { director.stop(); leader.stop(); },
  };
}

it.each<Route>(['office', 'miko', 'confession'])('keeps real and claimed Factor public states identical in %s', route => {
  const truthful = open({ role: 'factor', route, automatic: true });
  const masked = open({ route, automatic: true });
  try {
    expect(masked.snapshot()).toEqual(truthful.snapshot());
    if (route !== 'confession') {
      for (const room of [masked, truthful]) {
        if (route === 'office') room.leader().moves.declareAbility('office_worker', 'office_worker_gw3');
        else room.leader().moves.declareAbility('shrine_maiden', 'miko_gw5', { target: 'office_worker' });
        expect(room.state().G.v1.goodwillInteraction.phase).toBe('mastermind_resolving');
      }
      const G = masked.mm().G;
      expect(getGoodwillNinjaClaimChoices(G, G.v1.goodwillInteraction.currentDeclaration!).map(c => c.id))
        .toEqual(['ninja', 'factor']);
    } else {
      expect(masked.mm().G.v1.pendingIncidents[0].targetSlots[0].eligibleChoices?.map(c => c.id))
        .toEqual(['ninja', 'factor']);
      expect(masked.state().G.v1.pendingInteractions[0]).toMatchObject({ targetSlots: [] });
    }
    expect(masked.snapshot()).toEqual(truthful.snapshot());
    masked.reconnect();
    expect(masked.snapshot()).toEqual(truthful.snapshot());
    const before = masked.mm()._stateID;
    if (route === 'confession') {
      for (const roleClaim of [undefined, 'person', 'serial_killer']) {
        masked.director.moves.resolveIncident('1_confession', true, roleClaim ? { roleClaim } : undefined);
      }
      masked.leader().moves.resolveIncident('1_confession', true, { roleClaim: 'factor' });
      expect(masked.mm()._stateID).toBe(before);
      masked.director.moves.resolveIncident('1_confession', true, { roleClaim: 'factor' });
      truthful.director.moves.resolveIncident('1_confession', true);
    } else {
      for (const role of [undefined, 'person', 'serial_killer']) masked.director.moves.resolveAbility(true, role);
      masked.leader().moves.resolveAbility(true, 'factor');
      expect(masked.mm()._stateID).toBe(before);
      masked.director.moves.resolveAbility(true, 'factor');
      truthful.director.moves.resolveAbility(true);
    }

    expect(masked.state().G.v1.loopState.revealedRoles.office_worker).toBe('factor');
    expect(masked.mm().G.v1.hiddenRoles.office_worker).toBe('ninja');
    expect(JSON.stringify(masked.snapshot())).not.toMatch(/ninja|忍者/u);
    expect(masked.snapshot()).toEqual(truthful.snapshot());
    masked.reconnect();
    expect(masked.snapshot()).toEqual(truthful.snapshot());
  } finally { masked.stop(); truthful.stop(); }
});

it.each([true, false])('keeps an earlier Factor claim for Secret Record after a truthful Confession (auto %s)', automatic => {
  const room = open({ automatic });
  try {
    room.leader().moves.declareAbility('office_worker', 'office_worker_gw3');
    room.director.moves.resolveAbility(true, 'factor');
    room.leader().moves.advancePhase();
    expect(room.state().ctx.phase).toBe('incidents');
    room.director.moves.resolveIncident('1_confession', true, { roleClaim: 'ninja' });
    expect(room.state().G.v1.loopState.revealedRoles.office_worker).toBe('ninja');
    expect(room.mm().G.v1.loopState.declaredRoleIds).toEqual(['factor', 'ninja']);
    room.director.moves.confirmIncidentsComplete();
    expect(room.state().ctx.phase).toBe('day_end');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.v1.winner).toBeUndefined();
    expect(room.state().G.loopIndex).toBe(1);
    expect(room.mm().G.publicLog).toContain('─── 第 1 轮回失败 ───');
  } finally { room.stop(); }
});

it('does not require a choice on a missed Confession, or when there is no other non-Person claim', () => {
  const missed = open({ route: 'confession', paranoia: 1 });
  const only = open({ route: 'confession', alternate: 'person' });
  try {
    missed.director.moves.resolveIncident('1_confession', false);
    expect(missed.state().G.v1.loopState.revealedRoles).toEqual({});
    expect(missed.state().G.v1.pendingInteractions).toEqual([]);
    expect(getNinjaClaimChoices(only.mm().G, 'office_worker').map(c => c.id)).toEqual(['ninja']);
    only.director.moves.resolveIncident('1_confession', true);
    expect(only.state().G.v1.loopState.revealedRoles.office_worker).toBe('ninja');
  } finally { missed.stop(); only.stop(); }
});

it('does not change which identity is correct in Final Guess', () => {
  const room = open({ route: 'final' });
  try {
    expect(room.state().G.v1.loopState.revealedRoles.office_worker).toBe('factor');
    room.leader().moves.submitGuess('office_worker', 'ninja');
    expect(room.state().G.v1.finalGuess?.guesses).toContainEqual({ charId: 'office_worker', guessedRole: 'ninja', correct: true });
  } finally { room.stop(); }
});

it('does not count a refused ability or a truthful Ninja as a qualifying Secret Record reveal', () => {
  const room = open();
  try {
    room.leader().moves.declareAbility('office_worker', 'office_worker_gw3');
    room.director.moves.resolveAbility(false, 'factor');
    expect(room.mm().G.v1.goodwillInteraction.phase).toBe('mastermind_resolving');
    room.director.moves.resolveAbility(false);
    expect(room.state().G.v1.loopState.revealedRoles).toEqual({});
    room.leader().moves.advancePhase();
    room.director.moves.resolveIncident('1_confession', true, { roleClaim: 'ninja' });
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    expect(room.state().G.v1.winner).toBe('protagonist');
  } finally { room.stop(); }
});
