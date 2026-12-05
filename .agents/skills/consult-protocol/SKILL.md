---
name: consult-protocol
description: Decode Nissan CONSULT-I traffic or work on Consult Scan wire framing, ECU commands, register mappings, transports, and simulator behavior.
---

# CONSULT-I protocol

- For wire behavior, consult the [protocol reference](../../../docs/consult-protocol.md), the [command and register quick reference](../../../docs/consult-quick-reference.md), and the [protocol spec](../../../specs/001-consult-protocol/spec.md).
- Read [repository guidelines](../../../AGENTS.md) before changing ECU commands. Check the relevant protocol, transport, or simulator spec before changing behavior.
- For vehicle-specific decoding, identify the ECU and profile. Use [Pathfinder context](../../../CONTEXT.md) for VG33E and the [A32 register corrections](../../../specs/013-a32-register-corrections/spec.md) for VQ30DE. A register response confirms that the address answered. Its meaning and scaling need separate evidence.
- Keep raw bytes available alongside decoded readings and mark provisional interpretations. For switch bit assignments, document sources and vehicle verification in the development notes and follow the [repository display guidelines](../../../AGENTS.md). Verify protocol and register changes with the simulator or relevant recorded fixtures.
