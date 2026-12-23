# Requirements

Tool to view and drill-down into every block that consumes the context window of an AI interaction.

## Functional Requirements 

`functional` requirements = "what a system does"

Users should be able to:
- View context being filled LIVE whilst the conversation happens
- Clearly distinguish between, system prompt, user prompt, assistant_response, tool_results, skills, cache_hits, global context, project context, memory and any other blocks visually that consume the context window that is sent to AI
- Drill down on each block individually to see what's in it. How much % the current block attributes to the total available context window of the conversation
- Tool results and/or other JSON message blocks and components in the window should be rendred neatly for easy consumption.
- Filter on blocks like tool_results, user_prompts, assistant_responses, skills etc.,
- View the largest contenders that consume context


## Non Functional Requirements

`non-functional` = "how well it must do it"

### Performance

- Context view updates within 200 ms of each conversation event.
- Drill-down render completes in ≤ 100 ms for blocks up to 256 KB.
- Full context view remains interactive (no > 1 s jank) even near the model's max token limit.

### Scalability

- Handles 10,000+ blocks without degradation in filter or drill-down response time.
- Percentage calculations accurate to ± 0.1 % regardless of total window size.

### Usability

- Each block type distinguishable by at least two visual channels (color + icon/label).
- JSON/tool results rendered with syntax highlighting, collapsible nesting, and line wrapping at 120 chars.
- "Largest consumers" view shows top 5 by default, expandable to top 20.

### Reliability / Data Integrity

- Displayed token counts match the actual tokenizer output, not a heuristic.
- Live view shows a "stale" indicator if the backend stream is interrupted for > 2 s.

### Security & Privacy

- Context contents not persisted to disk or logged in a form accessible to other tenants.
- Sensitive fields (API keys, tokens) redacted by default with explicit opt-in to reveal.

### Maintainability / Extensibility

- Recognized block types are configurable/extensible via a manifest without a code release.
- Tokenizer is swappable per-model without changing the UI layer.
