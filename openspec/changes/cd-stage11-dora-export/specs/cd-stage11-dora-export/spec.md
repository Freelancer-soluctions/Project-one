# Spec - cd-stage11-dora-export

## ADDED Requirements

### Requirement: DORA Metrics export of the five current metrics

Stage 11 MUST export the five current DORA metrics (change lead time, deployment frequency, failed deployment recovery time, change fail rate, deployment rework rate), removing the "(AI/ML/LLM only)" note.

#### Scenario: Five metrics exported

- WHEN the export job runs
- THEN all five metrics are present in the export.
