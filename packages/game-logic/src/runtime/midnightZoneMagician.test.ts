import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper, type TragedyGameState } from '../game';
import { getProcessor } from '../ruleEngine';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';
import { lockCharacterMovementOnDay } from './movementRestrictions';
import {
  getMidnightZoneMagicianMoves,
  MZ_MAGICIAN_TELEPORT_RULE_ID as teleport,
  MZ_MAGICIAN_TELEPORT_USAGE_KEY as spent,
} from '../rules/midnightZoneMagician';

const doctor = teleport + ':doctor';
const police = teleport + ':police_officer';

function fixture(G: TragedyGameState, withMagicians: boolean, automatic: boolean, release: boolean) {
  G.maxLoops = 2;
  G.day = 1;
  G.daysPerLoop = 2;
  G.v1.settings.playerCount = 2;
  G.v1.settings.autoResolve = automatic;
  G.scriptOpen = { tragedySetId: 'midnight_zone', loops: 2, daysPerLoop: 2, specialRules: [], incidentSchedule: [] };
  G.v1.locations = Object.fromEntries(['hospital', 'city', 'school', 'shrine']
    .map(id => [id, { tokens: createEmptyTokenBag() }]));
  const character = (locationId: string, paranoia: number, alive = true, goodwill = 0) =>
    ({ locationId, alive, tokens: { ...createEmptyTokenBag(), paranoia, goodwill } });
  G.v1.characters = {
    doctor: character('hospital', 1, true, release ? 3 : 0),
    nurse: character('hospital', 1),
    shrine_maiden: character('hospital', 1),
    patient: character('hospital', 1),
    boy_student: character('hospital', 0),
    girl_student: character('hospital', 2, false),
    police_officer: character('city', 0),
    office_worker: character('city', 1),
  };
  G.v1.hiddenRoles = withMagicians ? { doctor: 'magician', police_officer: 'magician' } : {};
  G.v1.activeRuleDefinitions = buildActiveRules('midnight_zone', [], G.v1.hiddenRoles, []);
  return G;
}

function open({
  withMagicians = true, automatic = false, release = false, movedBeforeConfirm = false,
}: { withMagicians?: boolean; automatic?: boolean; release?: boolean; movedBeforeConfirm?: boolean } = {}) {
  const initial = release ? 'goodwill_window' : 'mastermind_abilities';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, {
        ...phase,
        start: id === initial,
        ...(id === 'day_start' ? {
          next: 'mastermind_abilities',
          onBegin: (context: Parameters<NonNullable<typeof phase.onBegin>>[0]) => {
            phase.onBegin?.(context);
            if (context.G.loopIndex > 0) context.G.v1.characters.doctor.tokens.paranoia = 1;
          },
        } : {}),
      },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = fixture(TragedyLooper.setup!(...args), withMagicians, automatic, release);
      if (movedBeforeConfirm) lockCharacterMovementOnDay(G, 'nurse', G.day);
      return G;
    },
  };

  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  let leader = connect('1');
  director.start();
  leader.start();

  const mm = () => director.getState()!;
  const state = () => leader.getState()!;
  return {
    director, leader: () => leader, mm, state,
    snapshot: () => {
      const { G, ctx, _stateID, log } = state();
      return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
        /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
      ));
    },
    options: (id: string) => mm().G.v1.pendingAbilities.find(ability => ability.id === id)?.targetSlots[1]?.eligibleLocationIdsByTarget,
    reconnect: () => { leader.stop(); leader = connect('1'); leader.start(); },
    stop: () => { director.stop(); leader.stop(); },
  };
}

it.each([true, false])('requires the exact legal pair and spends the two Magicians’ shared use only once (auto %s)', automatic => {
  const room = open({ automatic });
  try {
    expect(room.options(doctor)).toEqual({ doctor: ['city', 'shrine'], nurse: ['city', 'shrine'], shrine_maiden: ['shrine'] });
    expect(room.options(police)).toEqual({ office_worker: ['hospital'] });
    expect(room.state().G.v1.pendingInteractions).toEqual([]);

    const before = room.mm()._stateID;
    for (const input of [
      {}, { target: 'nurse' }, { location: 'shrine' }, { target: 'nurse', location: 'school' },
      { target: 'shrine_maiden', location: 'city' }, { target: 'patient', location: 'city' },
      { target: 'girl_student', location: 'shrine' }, { target: 'boy_student', location: 'shrine' },
      { target: 'office_worker', location: 'shrine' }, { target: 'nurse', location: 'shrine', other: 'city' },
    ]) room.director.moves.confirmAbility(doctor, input);
    room.leader().moves.confirmAbility(doctor, { target: 'nurse', location: 'shrine' });
    expect(room.mm()._stateID).toBe(before);
    expect(room.mm().G.v1.loopState.abilityUsage[spent]).toBeUndefined();

    room.director.moves.confirmAbility(doctor, { target: 'nurse', location: 'shrine' });
    expect(room.state().G.v1.characters.nurse.locationId).toBe('shrine');
    expect(room.state().G.v1.characters.doctor.locationId).toBe('hospital');
    expect(room.mm().G.v1.loopState.abilityUsage[spent]?.usedThisLoop).toBe(true);
    expect(room.mm().G.v1.pendingAbilities).toEqual([]);
    const after = room.mm()._stateID;
    room.director.moves.confirmAbility(police, { target: 'office_worker', location: 'hospital' });
    expect(room.mm()._stateID).toBe(after);
    expect(room.state().G.v1.characters.office_worker.locationId).toBe('city');
    expect(room.state().G.v1.timeline.facts.filter(fact => fact.payload.family === 'resolution'
      && fact.payload.outcome === 'ability_move_applied')).toHaveLength(1);
    const snapshot = room.snapshot();
    expect(JSON.stringify(snapshot)).not.toMatch(/mz_magician|魔术师/u);
    room.reconnect();
    expect(room.snapshot()).toEqual(snapshot);
  } finally { room.stop(); }
});

it('rechecks the live board and respects a temporary movement lock', () => {
  const room = open({ movedBeforeConfirm: true });
  try {
    expect(room.options(doctor)).not.toHaveProperty('nurse');
    expect(room.options(doctor)).toHaveProperty('shrine_maiden');
    room.director.moves.moveCharacter('shrine_maiden', 'shrine');
    const before = room.mm()._stateID;
    room.director.moves.confirmAbility(doctor, { target: 'shrine_maiden', location: 'shrine' });
    expect(room.mm()._stateID).toBe(before);
    expect(room.mm().G.v1.loopState.abilityUsage[spent]).toBeUndefined();
    room.director.moves.confirmAbility(doctor, { target: 'doctor', location: 'city' });
    expect(room.state().G.v1.characters.doctor.locationId).toBe('city');
  } finally { room.stop(); }
});

it.each([true, false])('does not disclose whether the Mastermind declined a movement (auto %s)', automatic => {
  const choice = open({ automatic });
  const absent = open({ withMagicians: false, automatic });
  try {
    expect(choice.snapshot()).toEqual(absent.snapshot());
    choice.director.moves.skipAbility(doctor);
    choice.director.moves.finishAbilities();
    expect(choice.snapshot()).toEqual(absent.snapshot());
    choice.director.moves.advancePhase();
    absent.director.moves.advancePhase();
    expect(choice.state().ctx.phase).toBe('goodwill_window');
    expect(choice.snapshot()).toEqual(absent.snapshot());
    choice.reconnect();
    expect(choice.snapshot()).toEqual(absent.snapshot());
  } finally { choice.stop(); absent.stop(); }
});

it('honors actual Doctor discharge; both the permission and shared use reset next loop', () => {
  const room = open({ release: true });
  try {
    expect(room.state().ctx.phase).toBe('goodwill_window');
    room.leader().moves.declareAbility('doctor', 'doctor_gw3');
    room.director.moves.resolveAbility(true);
    if (room.state().G.v1.goodwillInteraction.phase === 'leader_choosing') room.leader().moves.skipAllAbilities();
    room.leader().moves.advancePhase();
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('mastermind_abilities');
    expect(room.state().G.day).toBe(2);
    expect(room.options(doctor)?.patient).toEqual(['city', 'shrine']);
    room.director.moves.confirmAbility(doctor, { target: 'patient', location: 'shrine' });
    expect(room.state().G.v1.characters.patient.locationId).toBe('shrine');
    expect(room.mm().G.v1.loopState.abilityUsage[spent]?.usedThisLoop).toBe(true);

    room.director.moves.declareLoopLoss();
    room.director.moves.confirmLoopResult(undefined, 'next_loop');
    if (room.state().ctx.phase === 'loop_end_check') room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('time_spiral');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('day_start');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('mastermind_abilities');
    expect(room.state().G.loopIndex).toBe(1);
    expect(room.state().G.v1.characters.patient.locationId).toBe('hospital');
    expect(room.mm().G.v1.loopState.abilityUsage[spent]).toBeUndefined();
    expect(room.mm().G.v1.loopState.abilityUsage.__doctor_patient_can_leave_hospital).toBeUndefined();
    expect(room.options(doctor)).not.toHaveProperty('patient');
    room.director.moves.confirmAbility(doctor, { target: 'doctor', location: 'city' });
    expect(room.state().G.v1.characters.doctor.locationId).toBe('city');
  } finally { room.stop(); }
});

it('does not move unavailable targets even if a stale processor is invoked', () => {
  const G = fixture(TragedyLooper.setup!({} as never), true, false, false);
  const processor = getProcessor(teleport)!;
  processor.execute({ G, characterId: 'doctor', timing: 'mastermind_ability', selectedTargets: { target: 'nurse', location: 'shrine' } });
  expect(G.v1.characters.nurse.locationId).toBe('shrine');
  expect(getMidnightZoneMagicianMoves(G, 'police_officer')).toEqual({});
  processor.execute({ G, characterId: 'police_officer', timing: 'mastermind_ability', selectedTargets: { target: 'office_worker', location: 'hospital' } });
  expect(G.v1.characters.office_worker.locationId).toBe('city');
});
