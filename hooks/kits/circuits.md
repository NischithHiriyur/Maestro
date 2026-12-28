# The circuits kit

A `build` board with `"kit": "circuits"`. Parts sit between neighbouring points on a `grid` of `[columns, rows]`: A1, B1, C1 across the top, A2, B2, C2 below.

```json
{"kit": "circuits", "grid": [3, 2], "edit": false,
 "start": {"links": [{"type": "battery", "from": "A1", "to": "A2", "value": 9}, {"type": "wire", "from": "A1", "to": "B1"}, {"type": "bulb", "from": "B1", "to": "B2", "value": 10},
   {"type": "switch", "from": "B1", "to": "C1"}, {"type": "bulb", "from": "C1", "to": "C2", "value": 10}, {"type": "wire", "from": "C2", "to": "B2"}, {"type": "wire", "from": "B2", "to": "A2"}]},
 "checks": [{"part": "B1", "value": 0.9, "unit": "A"}, {"part": "B2", "value": 0, "unit": "A"}],
 "alt": "A battery with one bulb and a second on a switch"}
```

- **Every part shows its own voltage and current** once they've answered, so leave out meters unless the question is about using one.
- Each part joins two points that are side by side, and only one part fits between two points. Go round the outside for a loop. Three parts in series: battery A1-A2, then A1-B1, B1-B2, and B2-A2 for the last one. Four or five: battery A1-A2, then A1-B1, B1-C1, C1-C2, with wires C2-B2 and B2-A2. Branches in parallel: one per column (B1-B2, C1-C2), with wires along the top and bottom.
- A `start` with parts needs `checks`: the voltage (V) or current (A) you expect across or through some parts at the beginning (when a capacitor still has its starting voltage and an inductor its starting current, 0 unless you give `start`), **worked out from the message, not from your wiring**. Write them in plain V or A: 0.002 for 2 mA. A circuit that disagrees by more than 2% is refused, and a `value` of 0 must really be 0.
- A short circuit has no readings, so it's refused unless the lesson is about one. Then use `"checks": [{"warning": "Short circuit"}]`, which passes only if the circuit gives that warning.
- Parts: `battery` (V, `from` is the plus end), `resistor` and `bulb` (Ω), `switch` (1 closed, 0 open), `wire`, `ammeter`, `voltmeter`, `capacitor` (F), `inductor` (H). Values are in plain units: 0.001 for 1 mF.
- Give each part the name the message uses: `"name": "A"` for "bulb A". Unnamed parts become V1, R1, B1, S1 and so on.
- `start` on a capacitor or inductor is its voltage or current at the beginning. `until` is how many seconds to show. `"watch": [{"part": "C1", "unit": "V"}]` draws a graph; the part must be in `start`, or be the name a part they add will get, such as C1, and the unit is `V` or `A`.
- `"open_parts": ["S1"]` lets them use that part before answering. Readings, glow and current stay hidden.
- In a `goal`, wires don't matter and neither does the order of parts in a row. Leave a `value` out to accept any.
