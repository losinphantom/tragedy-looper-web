import type { LocalizedText } from './dictionary';

export type ScriptChoice<T> = {
  recommended: T;
  options: T[];
};

export type SpecialRuleRecord = {
  id: string;
  label: LocalizedText;
  summary: LocalizedText;
};

export type OpenSpecialRuleView = {
  id: string;
  label: LocalizedText;
};

export type OpenScriptView<
  TTitle = string,
  TLoops = number,
  TSpecialRule = string,
> = {
  title?: TTitle;
  moduleId?: string;
  tragedySetId: string;
  loops: TLoops;
  daysPerLoop: number;
  specialRules: TSpecialRule[];
  scriptSpecialRules?: TSpecialRule[];
  moduleSpecialRules?: string[];
  incidentSchedule: Array<{
    day: number;
    incidentId: string;
  }>;
};

export type ScheduledIncident = {
  day: number;
  incidentId: string;
  /** Midnight Zone Fake Incident's printed name on the open sheet. */
  publicIncidentId?: string;
};

export function projectOpenIncident(incident: ScheduledIncident): { day: number; incidentId: string } {
  return { day: incident.day, incidentId: incident.publicIncidentId ?? incident.incidentId };
}

export type SecretScriptView = {
  mainPlotId: string;
  /** Authored alternate main plot; never included in the open script view. */
  alternateMainPlotId?: string;
  subplotIds: string[];
  cast: Array<{
    characterId: string;
    roleId: string | null;
    backRoleId?: string | null;
    appearsFromLoop?: number;
    /** Authored day when this character enters the board in each eligible loop. */
    appearsOnDay?: number;
    /** Scenario exception: place this character when Final Guess starts, even if not yet due. */
    appearsInFinalGuess?: boolean;
  }>;
  incidents: Array<ScheduledIncident & { culpritCharacterId: string }>;
};

export type ScriptDef<
  TTitle = string,
  TLoops = number,
  TSpecialRule = string,
> = {
  id?: string;
  title: TTitle;
  moduleId?: string;
  tragedySetId: string;
  loops: TLoops;
  daysPerLoop: number;
  specialRules: TSpecialRule[];
  scriptSpecialRules?: TSpecialRule[];
  mainPlotId: string;
  /** Authored alternate main plot; never included in the open script view. */
  alternateMainPlotId?: string;
  subplotIds: string[];
  cast: Array<{
    characterId: string;
    roleId: string | null;
    backRoleId?: string | null;
    appearsFromLoop?: number;
    /** Authored day when this character enters the board in each eligible loop. */
    appearsOnDay?: number;
    /** Scenario exception: place this character when Final Guess starts, even if not yet due. */
    appearsInFinalGuess?: boolean;
  }>;
  incidents: Array<ScheduledIncident & { culpritCharacterId: string }>;
};

export type ScriptContentRecord = {
  scriptId: string;
  specifics?: LocalizedText;
  story?: LocalizedText;
  mastermindHints?: LocalizedText;
  mastermindVictoryNotes?: LocalizedText[];
  creator?: string;
  difficulty?: number | null;
  source?: string;
};

export type LocalizedOpenScriptView = OpenScriptView<
  LocalizedText,
  ScriptChoice<number>,
  OpenSpecialRuleView
>;

export type LocalizedScriptDef = ScriptDef<
  LocalizedText,
  ScriptChoice<number>,
  SpecialRuleRecord
>;
