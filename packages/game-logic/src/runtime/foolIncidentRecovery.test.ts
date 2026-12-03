import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';
import { configureExForSet } from '../rules/incidentEx';

it.each([
  { incidentId: 'increasing_unease', paranoia: 2, triggered: true, loss: false, removed: 4 },
  { incidentId: 'increasing_unease', paranoia: 1, triggered: false, loss: false, removed: 0 },
  { incidentId: 'bizarre_murder', paranoia: 3, triggered: true, loss: true, removed: 5 },
  { incidentId: 'hospital_incident', paranoia: 2, triggered: true, loss: true, removed: 2 },
] as const)('settles the Fool only after its incident ($incidentId, $paranoia)', ({
  incidentId, paranoia, triggered, loss, removed,
}) => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'mystery_circle';
      G.scriptOpen = { tragedySetId } as NonNullable<typeof G.scriptOpen>;
      G.maxLoops = G.daysPerLoop = 3;
      G.day = 1;
      G.v1.settings.playerCount = 2;
      configureExForSet(G, tragedySetId);
      G.v1.characters = {
        boy_student: { locationId: 'school', alive: true, tokens: { ...createEmptyTokenBag(), paranoia } },
        girl_student: { locationId: 'school', alive: true, tokens: createEmptyTokenBag() },
        doctor: { locationId: 'hospital', alive: true, tokens: createEmptyTokenBag() },
      };
      G.v1.locations.hospital = {
        tokens: { ...createEmptyTokenBag(), intrigue: incidentId === 'hospital_incident' ? 2 : 0 },
      };
      G.v1.scheduledIncidents = [{ day: 1, incidentId }];
      G.v1.incidentCulprits = { [`1_${incidentId}`]: 'boy_student' };
      G.v1.hiddenRoles = { boy_student: 'fool', girl_student: 'key_person' };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2, matchID: incidentId });
  const director = makeClient('0');
  const player = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  player.start();
  try {
    const pending = director.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'incident_resolution')!;
    expect(player.getState()!.ctx.phase).toBe('incidents');
    expect(player.getState()!.G.v1.characters.boy_student.tokens.paranoia).toBe(paranoia);
    const selectedTargets = incidentId === 'increasing_unease' && triggered
      ? { paranoiaTarget: 'boy_student', intrigueTarget: 'girl_student' }
      : incidentId === 'bizarre_murder'
        ? { murderTarget: 'girl_student', paranoiaTarget: 'boy_student', intrigueTarget: 'doctor' }
        : undefined;
    director.moves.resolveIncident(pending.sourceId, triggered, selectedTargets);
    const live = player.getState()!;
    expect(live.ctx.phase).toBe(loss ? 'loop_end_check' : 'incidents');
    if (incidentId === 'bizarre_murder') {
      expect(live.G.v1.characters.girl_student.alive).toBe(false);
      expect(live.G.v1.characters.doctor.tokens.intrigue).toBe(1);
    }
    if (incidentId === 'hospital_incident') {
      expect(live.G.v1.characters.doctor.alive).toBe(false);
      expect(live.G.publicLog).toContain('💀 你们死了，轮回立即结束');
    }
    if (incidentId === 'increasing_unease' && triggered) {
      expect(live.G.v1.characters.girl_student.tokens.intrigue).toBe(1);
    }
    const verifyPublicView = (state: typeof live) => {
      const { G, log } = state;
      expect(G.v1.characters.boy_student.tokens.paranoia).toBe(triggered ? 0 : paranoia);
      const line = `男学生 移除 ${removed} 枚不安`;
      const announcement = G.publicLog.findIndex(entry => entry.includes('事件发生了'));
      const recovery = G.publicLog.findIndex(entry => entry.includes(line));
      const visibleChange = G.v1.timeline.facts.find(fact => fact.source.id === 'incident-aftermath');
      if (triggered) {
        expect(announcement).toBeGreaterThanOrEqual(0);
        expect(recovery).toBeGreaterThan(announcement);
        expect(visibleChange?.payload).toMatchObject({
          changes: [{ targetId: 'boy_student', field: 'paranoia', previousValue: removed, nextValue: 0 }],
        });
      } else {
        expect(visibleChange).toBeUndefined();
      }
      expect(JSON.stringify([G.publicLog, G.v1.timeline.facts, log])).not.toMatch(/愚者|mc_fool|role:fool/);
      expect(G.v1.hiddenRoles.boy_student).toBeUndefined();
    };
    verifyPublicView(live);
    if (triggered) expect(director.getState()!.G.fullLog.join('\n')).toContain('mc_fool_incident_recovery');
    player.stop();
    reconnect.start();
    verifyPublicView(reconnect.getState()!);
  } finally {
    player.stop();
    reconnect.stop();
    director.stop();
  }
});
