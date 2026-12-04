import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { ScriptDef } from '@tragedy/domain';
import { convertRawScript } from '../../../domain/src/modules/scriptConverter';
import { expect, it } from 'vitest';
import { getPlotsByKind } from '@tragedy/domain';
import { getInformerAnswerChoices } from '../rules/informerGoodwill';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules, getScriptValidationIssues, loadScript } from '../scriptLoader';

const original = 'king_in_yellow';
const alternate = 'bloody_ritual_y';

it.each([
  ['BLOODY_RITES', alternate], ['BOMB_Y', 'giant_time_bomb_y'],
  ['CHOIR', 'chorus_of_the_outer_gods'], ['DAGON', 'gospel_of_dagon'],
  ['YELLOW_KING', original],
])('retains archive alternate %s in both subplot positions', (suffix, plot) => {
  const encoded = `RULE_TWISTED_TRUTH_${suffix}`;
  const other = 'RULE_WHISPERS_FROM_THE_DEEP';
  const raw = { module: 'MOD_COSMIC_MYTHOLOGY', mainPlot: 'RULE_THE_KING_IN_YELLOW' };
  expect(convertRawScript({ ...raw, subplot1: encoded, subplot2: other }, 'alt-1')).toMatchObject({
    subplotIds: ['truth_of_madness', 'whisper_of_the_abyss'], alternateMainPlotId: plot,
  });
  expect(convertRawScript({ ...raw, subplot1Id: other, subplot2: encoded }, 'alt-2')).toMatchObject({
    subplotIds: ['whisper_of_the_abyss', 'truth_of_madness'], alternateMainPlotId: plot,
  });
});

function scripted(incidentId = 'discovery'): ScriptDef {
  return {
    title: 'Twisted Truth regression',
    tragedySetId: 'weird_mythology',
    loops: 4,
    // A shortened loop testing the published pairing, not an import of Bella Stellarum.
    daysPerLoop: 1,
    specialRules: [],
    mainPlotId: original,
    alternateMainPlotId: alternate,
    subplotIds: ['truth_of_madness', 'whisper_of_the_abyss'],
    cast: [
      { characterId: 'informer', roleId: 'paranoiac' },
      { characterId: 'girl_student', roleId: 'sacrifice' },
      { characterId: 'boy_student', roleId: 'cultist' },
      { characterId: 'shrine_maiden', roleId: 'deep_one' },
      { characterId: 'doctor', roleId: null },
      { characterId: 'patient', roleId: null },
    ],
    incidents: [{ day: 1, incidentId, culpritCharacterId: 'girl_student' }],
  };
}

it('keeps ambiguous and unsuffixed alternates unresolved; validates the alternate and Informer', () => {
  const source = { module: 'MOD_COSMIC_MYTHOLOGY' };
  expect(convertRawScript({ ...source, subplot1: 'RULE_TWISTED_TRUTH' }, 'plain')).not.toHaveProperty('alternateMainPlotId');
  expect(convertRawScript({
    ...source, subplot1: 'RULE_TWISTED_TRUTH_DAGON', subplot2: 'RULE_TWISTED_TRUTH_CHOIR',
  }, 'conflicting')).not.toHaveProperty('alternateMainPlotId');
  const script = scripted();
  expect(getScriptValidationIssues(script)).toEqual([]);
  for (const bad of [undefined, original, 'truth_of_madness', 'a_place_to_protect', 'made_up']) {
    expect(getScriptValidationIssues({ ...script, alternateMainPlotId: bad }))
      .toContain('wm_truth_of_madness_alternate_required');
  }
  expect(getScriptValidationIssues({ ...script, cast: script.cast.filter(entry => entry.characterId !== 'informer') }))
    .toContain('wm_truth_of_madness_informer_required');
  const loaded = loadScript(script);
  expect(loaded.scriptSecret.alternateMainPlotId).toBe(alternate);
  expect(loaded.scriptOpen).not.toHaveProperty('alternateMainPlotId');
});

function openMatch(ex: number, automatic: boolean, incidentId = 'discovery', missingAlternate = false) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'time_spiral' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const authored = scripted(incidentId);
      if (missingAlternate) delete authored.alternateMainPlotId;
      const script = loadScript(authored);
      G.scriptOpen = script.scriptOpen;
      G.scriptSecret = script.scriptSecret;
      G.day = 0;
      G.loopIndex = 1;
      G.maxLoops = script.maxLoops;
      G.daysPerLoop = script.daysPerLoop;
      G.seatHands = script.seatHands;
      G.leaderSeat = G.v1.leader = '1';
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = automatic;
      G.v1.characters = script.characters;
      G.v1.locations = script.locations;
      G.v1.scheduledIncidents = script.scheduledIncidents;
      G.v1.hiddenRoles = script.hiddenRoles;
      G.v1.incidentCulprits = script.incidentCulprits;
      G.v1.activePlots = script.activePlots;
      G.v1.loopState = script.loopState;
      G.v1.castDefinitions = script.castDefinitions;
      G.v1.activeRuleDefinitions = buildActiveRules(
        authored.tragedySetId, script.activePlots, script.hiddenRoles, script.scheduledIncidents, {}, script.manifestResourceScope,
      );
      configureExForSet(G, authored.tragedySetId);
      G.v1.ex.gauge = ex;
      return G;
    },
  };

  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  const state = () => leader.getState()!;
  const privateG = () => director.getState()!.G;
  const beginLoop = () => {
    expect(state().ctx.phase).toBe('time_spiral');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('day_start');
    const option = state().G.v1.pendingInteractions.find(item => item.kind === 'spell_of_sympathy');
    if (option) leader.moves.chooseSpellOfSympathy(option.id, null);
  };

  const enterGoodwill = () => {
    director.moves.modifyToken('girl_student', 'paranoia', 4);
    if (incidentId === 'collective_suicide') {
      director.moves.moveCharacter('girl_student', 'hospital');
      director.moves.modifyToken('girl_student', 'intrigue', 1);
    }
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('mastermind_plan');
    director.moves.playCard('mastermind_unease_plus_1', 'character', 'boy_student');
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'school');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('protagonist_plan');
    leader.moves.playCard('protagonist_goodwill_plus_1', 'character', 'doctor', '1');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'school', '3');
    leader.moves.advancePhase();
    expect(state().ctx.phase).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('mastermind_abilities');
    if (privateG().v1.pendingAbilities.length) director.moves.finishAbilities();
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('goodwill_window');
  };
  return {
    director, leader, reconnect, state, privateG, beginLoop, enterGoodwill,
    settle: () => {
      enterGoodwill();
      if (state().G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
      leader.moves.advancePhase();
      expect(state().ctx.phase).toBe('incidents');
      director.moves.resolveIncident(`1_${incidentId}`, true);
      director.moves.confirmIncidentsComplete();
      expect(state().ctx.phase).toBe('day_end');
    },
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicState(client: ReturnType<typeof openMatch>['leader']) {
  const { G, ctx, log } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

function expectPlot(room: ReturnType<typeof openMatch>, plot: string) {
  expect(room.privateG().v1.activePlots).toEqual([plot, 'truth_of_madness', 'whisper_of_the_abyss']);
  const mainRules = room.privateG().v1.activeRuleDefinitions
    .filter(rule => rule.source === `plot:${original}` || rule.source === `plot:${alternate}`);
  expect(mainRules.map(rule => rule.source)).toEqual([`plot:${plot}`]);
}

it.each([false, true])('keeps King for a loop starting at 1 and switches only next loop (auto: %s)', auto => {
  const room = openMatch(1, auto);
  try {
    const roles = { ...room.privateG().v1.hiddenRoles };
    room.beginLoop();
    expectPlot(room, original);
    room.settle();
    expect(room.state().G.v1.ex.gauge).toBe(2);
    expectPlot(room, original);
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.loopIndex).toBe(2);
    room.director.moves.confirmLoopResult(undefined, 'next_loop');
    room.director.moves.advancePhase();
    room.beginLoop();
    expectPlot(room, alternate);
    expect(room.privateG().scriptSecret?.mainPlotId).toBe(original);
    expect(room.privateG().v1.hiddenRoles).toEqual(roles);
    expect(room.privateG().v1.castDefinitions.map(({ characterId, roleId }) => [characterId, roleId]))
      .toEqual(scripted().cast.map(({ characterId, roleId }) => [characterId, roleId]));
    room.director.moves.setHiddenRole('informer', 'paranoiac');
    expectPlot(room, alternate);

    const before = publicState(room.leader);
    // Ancestral Memory legitimately gives the protagonists X1 at Ex 2, not either main plot.
    expect(before.G.publicLog).toContain('📜 先祖记忆（Ex≥2）：规则X1 = truth_of_madness');
    expect(JSON.stringify(before)).not.toMatch(/alternateMainPlotId|king_in_yellow|bloody_ritual_y/);
    room.leader.stop();
    room.reconnect.start();
    expect(publicState(room.reconnect)).toEqual(before);
  } finally {
    room.stop();
  }
});

it.each(['discovery', 'collective_suicide'])('uses only Bloody Rites in a loop that starts at 2 (%s)', incident => {
  const room = openMatch(2, true, incident);
  try {
    room.beginLoop();
    expectPlot(room, alternate);
    room.settle();
    const deaths = Object.values(room.state().G.v1.characters).filter(c => !c.alive);
    const loses = incident === 'collective_suicide';
    expect(deaths.length).toBe(loses ? 2 : 0);
    expect(room.state().G.v1.ex.gauge).toBe(loses ? 2 : 3);
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.v1.winner).toBe(loses ? undefined : 'protagonist');
    expect(room.state().G.loopIndex).toBe(loses ? 2 : 1);
    expect(JSON.stringify(publicState(room.leader))).not.toMatch(/alternateMainPlotId|king_in_yellow|bloody_ritual_y/);
  } finally {
    room.stop();
  }
});

it('does not invent an alternate or falsely announce a swap for an old unresolved script', () => {
  const room = openMatch(2, false, 'discovery', true);
  try {
    room.beginLoop();
    expectPlot(room, original);
    expect(room.privateG().fullLog.join('\n')).not.toMatch(/疯狂的真相/);
  } finally {
    room.stop();
  }
});

const knownSubplot = 'truth_of_madness';
const otherSubplot = 'whisper_of_the_abyss';
const inactiveSubplot = 'spreading_rumors';

it.each([
  [1, false, inactiveSubplot, knownSubplot],
  [2, true, inactiveSubplot, knownSubplot],
  [2, false, inactiveSubplot, otherSubplot],
  [2, true, knownSubplot, otherSubplot],
] as const)('lets the Informer name a public subplot at Ex %s (auto %s, question %s, answer %s)',
  (ex, auto, rule, answer) => {
    const room = openMatch(ex, auto, ex === 2 ? 'collective_suicide' : 'discovery');
    const { director, leader, reconnect, state, privateG } = room;
    try {
      room.beginLoop();
      if (ex === 2) {
        room.settle();
        director.moves.advancePhase();
        expect(state().ctx.phase).toBe('loop_end_check');
        director.moves.confirmLoopResult(undefined, 'next_loop');
        director.moves.advancePhase();
        room.beginLoop();
      }
      expectPlot(room, ex === 1 ? original : alternate);
      director.moves.setHiddenRole('informer', null);
      director.moves.modifyToken('informer', 'goodwill', 5);
      room.enterGoodwill();

      const ask = state().G.v1.goodwillInteraction.eligibleAbilities.find(a => a.abilityId === 'informant_gw5');
      expect(ask?.targetSlots?.[0]?.eligibleChoices?.map(c => c.id).sort()).toEqual(
        getPlotsByKind('weird_mythology', 'subplot').map(plot => plot.id).sort(),
      );
      leader.moves.declareAbility('informer', 'informant_gw5', { rule: original });
      leader.moves.declareAbility('informer', 'informant_gw5', { rule, answer: otherSubplot });
      expect(state().G.v1.goodwillInteraction.phase).toBe('leader_choosing');

      leader.moves.declareAbility('informer', 'informant_gw5', { rule });
      expect(state().G.v1.goodwillInteraction.currentDeclaration?.selectedTargets).toEqual({ rule });
      const before = publicState(leader);
      expect(JSON.stringify(before)).not.toMatch(/alternateMainPlotId|king_in_yellow|bloody_ritual_y/);
      expect(getInformerAnswerChoices(before.G, rule)).toEqual([]);
      expect(getInformerAnswerChoices(privateG(), rule).map(c => c.id).sort()).toEqual(
        [knownSubplot, otherSubplot].filter(id => id !== rule).sort(),
      );
      if (ex === 2) expect(before.G.publicLog).toContain('📜 先祖记忆（Ex≥2）：规则X1 = truth_of_madness');
      leader.stop();
      reconnect.start();
      expect(publicState(reconnect)).toEqual(before);
      reconnect.stop();
      leader.start();

      leader.moves.resolveAbility(true, answer);
      director.moves.resolveAbility(true);
      director.moves.resolveAbility(false);
      director.moves.resolveAbility(true, original);
      director.moves.resolveAbility(true, alternate);
      director.moves.resolveAbility(true, rule);
      expect(publicState(leader)).toEqual(before);
      expect(privateG().v1.loopState.abilityUsage.informer_informant_gw5).toBeUndefined();

      director.moves.resolveAbility(true, answer);
      expect(state().G.v1.loopState.revealedRules.filter(r => r === answer)).toEqual([answer]);
      if (answer === knownSubplot) expect(state().G.v1.loopState.revealedRules).not.toContain(otherSubplot);
      expect(privateG().v1.loopState.abilityUsage.informer_informant_gw5.usedThisLoop).toBe(true);
      const settled = publicState(leader);
      expect(JSON.stringify(settled)).not.toMatch(/alternateMainPlotId|king_in_yellow|bloody_ritual_y/);
      expect(settled.G.publicLog).toContain(
        answer === knownSubplot ? '📋 情报商：疯狂的真相' : '📋 情报商：深渊之都的私语',
      );
      leader.moves.declareAbility('informer', 'informant_gw5', { rule: inactiveSubplot });
      expect(publicState(leader)).toEqual(settled);
      leader.stop();
      reconnect.start();
      expect(publicState(reconnect)).toEqual(settled);
    } finally {
      room.stop();
    }
  });

it('keeps ordinary mandatory refusal and Ex when the Informer is a Paranoiac', () => {
  const room = openMatch(1, false);
  try {
    room.beginLoop();
    room.director.moves.modifyToken('informer', 'goodwill', 5);
    room.enterGoodwill();
    room.leader.moves.declareAbility('informer', 'informant_gw5', { rule: inactiveSubplot });
    room.director.moves.resolveAbility(true, otherSubplot);
    expect(room.state().G.v1.goodwillInteraction.phase).toBe('mastermind_resolving');
    room.director.moves.resolveAbility(false);
    expect(room.state().G.v1.loopState.revealedRules).toEqual([]);
    expect(room.state().G.v1.ex.gauge).toBe(2);
    expect(room.state().G.publicLog.join(' ')).not.toMatch(/疯狂的真相|深渊之都的私语|黄衣之王|染血的仪式/);
  } finally {
    room.stop();
  }
});

it('projects the same Informer exchange under either private main plot', () => {
  const swapped = openMatch(2, false);
  const unchanged = openMatch(2, false, 'discovery', true);
  try {
    for (const room of [swapped, unchanged]) {
      room.beginLoop();
      room.director.moves.setHiddenRole('informer', null);
      room.director.moves.modifyToken('informer', 'goodwill', 5);
      room.enterGoodwill();
      room.leader.moves.declareAbility('informer', 'informant_gw5', { rule: inactiveSubplot });
    }
    expectPlot(swapped, alternate);
    expectPlot(unchanged, original);
    expect(publicState(swapped.leader)).toEqual(publicState(unchanged.leader));
    for (const room of [swapped, unchanged]) {
      room.director.moves.resolveAbility(true, otherSubplot);
      room.leader.stop();
      room.reconnect.start();
    }
    expect(publicState(swapped.reconnect)).toEqual(publicState(unchanged.reconnect));
  } finally {
    swapped.stop();
    unchanged.stop();
  }
});
