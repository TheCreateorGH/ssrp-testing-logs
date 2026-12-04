# Edit synchronization

The server is the single source of truth for log, facility-event, and
control-state edits. Every committed mutation receives a monotonically
increasing revision and an immutable entry in `data/change_history.jsonl`.
The current revision is stored in `data/sync_state.json`.

Connected browsers receive the committed revision on the existing SSE stream
(and WebSocket channel). After connecting or reconnecting, a client requests:

```text
GET /api/sync?since=<last-known-revision>
```

The response contains the current revision and all visible changes after the
cursor. Changes include the resource, operation, record ID, actor, commit
time, and full before/after values so an operator can inspect or replay a
Git-like diff. Permission and clearance filtering is applied before history is
returned.

The server's commit order is the last-write-wins order. Clients must not
silently queue edits while disconnected; a failed mutation is reported to the
operator and can be retried after the connection is restored. Keep the
`data/sync_state.json` and `data/change_history.jsonl` files together when
backing up or restoring the application.
