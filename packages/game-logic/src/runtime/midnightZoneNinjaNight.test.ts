import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper, type TragedyGameState } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { getProcessor } from '../ruleEngine';
import { createEmptyTokenBag } from '../utils/tokenHelpers';
import { MZ_NINJA_ASSASSINATE_RULE_ID as assassinate } from '../rules/midnightZoneNinja';

const actor = 'police_officer';
const first = 'boy_student';
const second = 'girl_student';
const id = assassinate + ':' + actor;
const mandatoryId = 'serial_killer_day_end_kill:doctor';

type Options = {
  automatic?: boolean;
  noNinja?: boolean;
  secondRole?: 'factor' | 'immortal' | 'friend';
  cityIntrigue?: number;
  guard?: boolean;
  onlySelf?: boolean;
  mandatory?: boolean;
};
function setup(G: TragedyGameState, {
  automatic = true, noNinja = false, secondRole = 'factor', cityIntrigue = 2,
  guard = false, onlySelf = false, mandatory = false,
}: Options = {}) {
  G.day = 1;
  G.daysPerLoop = mandatory ? 1 : 2;
  G.maxLoops = 2;
  G.v1.settings.autoResolve = automatic;
  G.v1.settings.playerCount = 2;
  G.scriptOpen = { tragedySetId: 'midnight_zone', loops: 2, daysPerLoop: G.daysPerLoop, specialRules: [], incidentSchedule: [] };
  G.v1.locations = Object.fromEntries(['hospital', 'city', 'school', 'shrine']
    .map(location => [location, { tokens: { ...createEmptyTokenBag(), intrigue: location === 'city' ? cityIntrigue : 0 } }]));
  const character = (locationId: string, intrigue: number, alive = true, guardTokens = 0) => ({
    locationId, alive, tokens: { ...createEmptyTokenBag(), intrigue, guard: guardTokens },
  });
  G.v1.characters = {
    [actor]: character('school', onlySelf ? 2 : 0),
    [first]: character('school', onlySelf ? 1 : 2),
    [second]: character('school', onlySelf ? 1 : 3, true, guard ? 1 : 0),
    class_rep: character('school', 1),
    rich_mans_daughter: character('school', 4, false),
    transfer_student: character('school', 4),
    office_worker: character('city', 3),
    doctor: character('hospital', 0),
    nurse: character('hospital', 2),
  };
  G.v1.loopState.abilityUsage.__removed_from_board_transfer_student = { usedToday: false, usedThisLoop: true };
  G.v1.hiddenRoles = { [second]: secondRole };
  if (!noNinja) G.v1.hiddenRoles[actor] = 'ninja';
  if (mandatory) G.v1.hiddenRoles.doctor = 'serial_killer';
  G.v1.activeRuleDefinitions = buildActiveRules('midnight_zone', [], G.v1.hiddenRoles, []);
  return G;
}

function room(options: Options = {}) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([phaseId, phase]) => [
      phaseId, { ...phase, start: phaseId === 'day_end' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => setup(TragedyLooper.setup!(...args), options),
  };
  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  let leader = connect('1');
  director.start();
  leader.start();
  const mm = () => director.getState()!;
  const player = () => leader.getState()!;
  return {
    director, leader: () => leader, mm, player,
    slots: () => mm().G.v1.pendingAbilities.find(ability => ability.id === id)?.targetSlots[0]?.eligibleCharacterIds,
    snapshot: () => {
      const { G, ctx, _stateID, log } = player();
      return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
        /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
      ));
    },
    reconnect: () => { leader.stop(); leader = connect('1'); leader.start(); },
    close: () => { director.stop(); leader.stop(); },
  };
}

it.each([true, false])('picks the second eligible target and ends the loop for an active Factor (auto %s)', automatic => {
  const r = room({ automatic });
  try {
    expect(r.slots()).toEqual([first, second]);
    expect(r.player().G.v1.pendingInteractions).toEqual([]);
    const before = r.mm()._stateID;
    for (const target of [undefined, 'class_rep', 'rich_mans_daughter', 'transfer_student', 'office_worker', actor]) {
      r.director.moves.confirmAbility(id, target ? { target } : undefined);
    }
    r.leader().moves.confirmAbility(id, { target: second });
    expect(r.mm()._stateID).toBe(before);
    r.director.moves.confirmAbility(id, { target: second });
    expect(r.player().ctx.phase).toBe('loop_end_check');
    expect(r.player().G.loopIndex).toBe(1);
    expect(r.player().G.v1.characters[second].locationId).toBe('school');
    expect(r.player().G.v1.characters[second].alive).toBe(false);
    expect(r.player().G.v1.characters[first].alive).toBe(true);
    expect(r.mm().G.v1.hiddenRoles[second]).toBe('factor');
    const losses = r.player().G.v1.timeline.facts.filter(fact =>
      fact.payload.family === 'resolution' && fact.payload.outcome === 'immediate_loss');
    expect(losses).toHaveLength(1);
    expect(JSON.stringify(r.snapshot())).not.toMatch(/mz_ninja|忍者|不安定因子/u);
    const after = r.snapshot();
    r.reconnect();
    expect(r.snapshot()).toEqual(after);
  } finally { r.close(); }
});

it('rechecks a stale target; the legal alternative still works and an inactive Factor causes no immediate loss', () => {
  const r = room({ cityIntrigue: 1 });
  try {
    r.director.moves.moveCharacter(first, 'shrine');
    const before = r.mm()._stateID;
    r.director.moves.confirmAbility(id, { target: first });
    expect(r.mm()._stateID).toBe(before);
    r.director.moves.confirmAbility(id, { target: second });
    expect(r.player().G.v1.characters[second].alive).toBe(false);
    expect(r.player().G.v1.characters[first].alive).toBe(true);
    expect(r.player().ctx.phase).toBe('day_end');
  } finally { r.close(); }
});

it.each(['guard', 'immortal'])('respects %s protection without allowing a retry', protection => {
  const r = room(protection === 'guard' ? { guard: true } : { secondRole: 'immortal' });
  try {
    expect(r.slots()).toEqual([first, second]);
    r.director.moves.confirmAbility(id, { target: second });
    expect(r.player().G.v1.characters[second].alive).toBe(true);
    expect(r.player().G.v1.characters[second].tokens.guard).toBe(0);
    expect(r.player().ctx.phase).toBe('day_end');
    expect(r.slots()).toBeUndefined();
    const before = r.mm()._stateID;
    r.director.moves.confirmAbility(id, { target: first });
    expect(r.mm()._stateID).toBe(before);
    expect(r.player().G.v1.characters[first].alive).toBe(true);
  } finally { r.close(); }
});

it('opens optional choice after the mandatory night effect and reveals a dead Friend only at loop end', () => {
  const r = room({ mandatory: true, secondRole: 'friend' });
  try {
    expect(r.slots()).toBeUndefined();
    expect(r.mm().G.v1.pendingAbilities.map(entry => entry.id)).toEqual([mandatoryId]);
    const before = r.mm()._stateID;
    r.director.moves.confirmAbility(id, { target: second });
    r.director.moves.advancePhase();
    expect(r.mm()._stateID).toBe(before);
    r.director.moves.confirmAbility(mandatoryId);
    expect(r.player().G.v1.characters.nurse.alive).toBe(false);
    expect(r.slots()).toEqual([first, second]);
    r.director.moves.confirmAbility(id, { target: second });
    expect(r.player().G.v1.characters[second].alive).toBe(false);
    expect(r.player().G.v1.loopState.revealedRoles[second]).toBeUndefined();
    expect(r.player().ctx.phase).toBe('day_end');
    r.director.moves.advancePhase();
    expect(r.player().ctx.phase).toBe('loop_end_check');
    expect(r.player().G.v1.loopState.revealedRoles[second]).toBe('friend');
    expect(r.player().G.loopIndex).toBe(1);
  } finally { r.close(); }
});

it('allows the Ninja to be the single eligible target without assuming the choice', () => {
  const r = room({ onlySelf: true });
  try {
    expect(r.slots()).toEqual([actor]);
    const before = r.mm()._stateID;
    r.director.moves.confirmAbility(id);
    expect(r.mm()._stateID).toBe(before);
    r.director.moves.confirmAbility(id, { target: actor });
    expect(r.player().G.v1.characters[actor].alive).toBe(false);
    expect(r.player().G.v1.characters[first].alive).toBe(true);
  } finally { r.close(); }
});

it.each([true, false])('has identical public pass/absence state before and after reconnect (auto %s)', automatic => {
  const optional = room({ automatic });
  const absent = room({ automatic, noNinja: true });
  try {
    expect(optional.snapshot()).toEqual(absent.snapshot());
    optional.director.moves.advancePhase();
    absent.director.moves.advancePhase();
    expect(optional.player().ctx.phase).toBe('day_start');
    expect(optional.snapshot()).toEqual(absent.snapshot());
    optional.reconnect();
    expect(optional.snapshot()).toEqual(absent.snapshot());
  } finally { optional.close(); absent.close(); }
});

it('does not silently choose a target through the processor without a queued move', () => {
  const G = setup(TragedyLooper.setup!({} as never));
  const processor = getProcessor(assassinate)!;
  processor.execute({ G, timing: 'day_end', characterId: actor });
  processor.execute({ G, timing: 'day_end', characterId: actor, selectedTargets: { target: 'office_worker' } });
  expect(G.v1.characters[first].alive && G.v1.characters[second].alive).toBe(true);
});
