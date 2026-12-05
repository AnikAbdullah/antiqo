# 0004. Socket.IO for chat and notifications, SSE for the assistant

Status: accepted

## Context

Buyers and sellers chat, admins answer support tickets, and everyone gets live notifications. Messages need delivery acknowledgements, rooms per conversation, typing and presence, and a way to refuse a socket whose token has expired. The AI assistant also streams its answers, but that is one-way and lasts for a single answer.

## Decision

- **Socket.IO** through Nest's WebSocket gateways, with two namespaces: `/chat` and `/notifications`.
  - Rooms map to conversations and to users, so a message or notification goes to exactly the people who should see it.
  - Acknowledgements mirror the REST envelope: `{ success: true, data }`, or `{ success: false, statusCode, code, message }` with the same error codes, so clients handle failures in one way.
  - The access token is checked in connection middleware, before the connection opens, so the first event never races the login check. A socket is cut off when its token expires or its sessions are revoked.
- REST stays the source of truth: history, unread counts and sending are also available over HTTP, and the chat rate limit is shared between the two.
- The assistant streams over **server-sent events** (`POST /assistant/chat/stream`). A plain HTTP response is enough for one-way streaming and works through any proxy.

## Consequences

- Socket.IO brings reconnection and fallbacks for free, but clients need its library (a plain WebSocket client will not do).
- One process holds all sockets. Running several API instances would need the Socket.IO Redis adapter; that is noted as out of scope for the demo.
- Events and payloads are documented in [docs/realtime.md](../realtime.md), and the realtime e2e tests cover two people chatting and an outsider being refused.
