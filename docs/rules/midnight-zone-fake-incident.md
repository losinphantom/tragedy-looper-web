# Midnight Zone: Fake Incident

[Publisher handbook, p. 8](https://tesera.ru/images/items/1237964/zm7471_tragedy_looper_midnight_circle_rules.pdf#page=8) separates the open card’s advertised event from the Fake Incident on the secret card. The real effect checks the culprit’s **starting** location, not their current location or the place implied by the advertised event.

- A typed script names the real event in `incidentId: "forged_incident"` and can give the open name in `publicIncidentId`. The collection converter reads `publicIncident` alongside the actual `incident` (or `event` in `scheduledEvents`). Omitting the open name leaves the real name printed. The importer does not infer a disguise from unrelated entries or prose.
- A ruling uses the script’s private occurrence and real effect. The protagonist receives the printed name in the schedule, pending ruling, announcement, and occurrence history. Matching is per occurrence, so two events with the same day and printed name remain separate. A missed or ineffective event does not announce the hidden cause. Visible effects such as protagonist death still happen and are announced under the [base ruling guidance, pp. 24–25](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=25).
- A.I. borrows the printed effect, not the underlying ruling. The [archived BakaFire answer](https://w.atwiki.jp/rooper/pages/20.html) specifies no effect for names outside Midnight Zone.

The regression fixtures are synthetic, not an import or full playthrough of a published scenario. Keep the deployment of any privately authored scenario corpus separate from this runtime change.
