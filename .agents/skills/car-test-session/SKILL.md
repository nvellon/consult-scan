---
name: car-test-session
description: Prepare a Consult Scan vehicle test or analyze a real ECU traffic log, CSV recording, or screenshot from a Pathfinder R50 or Maxima A32.
---

# Real-car test sessions

- Identify the vehicle profile, ECU part number, connection type, and recording conditions from the available evidence. Note any unknowns that affect interpretation.
- For a Pathfinder VG33E, read [vehicle context](../../../CONTEXT.md) and use the profile-specific register notes. For a Maxima A32, use the [Maxima test-session guide](../../../docs/car-test-session.md) for collection and replay.
- Compare decoded readings with the source bytes when both are available. Keep inferred bytes and provisional scales distinct from captured data. For split USB traffic, reconstruct frames before interpreting samples.
- When reporting results, separate observations from candidate explanations and record what evidence would distinguish them. For a requested code change, use a simulator or relevant ECU fixture to reproduce the reading.
- Use unattended recording or a passenger for data collection while moving.
