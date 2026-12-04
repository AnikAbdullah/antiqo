# Realtime events

Antiqo uses [Socket.IO](https://socket.io/) for live chat and notifications. REST still does the reading and the admin actions; sockets push changes as they happen.

## Connecting

Send the same access token you use for REST in the handshake:

```js
import { io } from 'socket.io-client';

const chat = io('http://localhost:3000/chat', { auth: { token: accessToken } });
const notifications = io('http://localhost:3000/notifications', { auth: { token: accessToken } });
```

An `Authorization: Bearer <token>` header works too. A missing, invalid or revoked token (after a password change or "log out everywhere") gets an `error` event with `{ statusCode: 401 }` and the socket is closed.

A socket does not outlive its token. When the access token expires, the next event is refused with `401`, the server emits `auth:expired` and disconnects. Refresh the token (`POST /auth/refresh`) and connect again.

Browsers must come from an origin in `CORS_ORIGINS`.

## `/chat`

Every client event takes an acknowledgement callback. The reply has the same shape as a REST response:

```js
chat.emit('message:send', { conversationId: 1, body: 'Is this still available?' }, (ack) => {
  // { success: true, data: { id, body, senderId, ... } }
  // { success: false, statusCode: 404, message: 'Conversation not found.' }
});
```

### Client → server

| Event | Payload | Reply `data` |
|---|---|---|
| `conversation:join` | `{ conversationId }` | `{ conversationId, online: number[] }`: the other participants who are online |
| `conversation:leave` | `{ conversationId }` | `{ conversationId }` |
| `message:send` | `{ conversationId, body }` | the saved message |
| `message:read` | `{ conversationId }` | `{ conversationId, updated, readAt }` |
| `typing` | `{ conversationId, typing: boolean }` | `{ conversationId }` (join the room first) |

Joining checks access the same way REST does. A shop chat is visible only to its buyer and the shop's seller, and a support ticket only to the person who opened it and the admins. Everyone else gets `404`, as if it did not exist.

### Server → client

| Event | Sent to | Payload |
|---|---|---|
| `message:new` | the conversation room | `{ id, conversationId, senderId, senderName, fromRequester, body, readAt, createdAt }` |
| `message:read` | the conversation room | `{ conversationId, readerId, side, readAt }`: everything the other side wrote up to now is read |
| `typing` | the room, except the typist | `{ conversationId, userId, name, typing }` |
| `presence` | the room | `{ conversationId, userId, online }` |
| `ticket:status` | the room | `{ conversationId, status }` (`open`, `pending`, `closed`) |
| `conversation:updated` | each recipient, even outside the room | `{ conversationId, lastMessage, unread }`, for unread badges in a chat list |

### Limits

- Messages are 1 to 2,000 characters of plain text. HTML tags are removed.
- Each user may send 20 messages a minute (`CHAT_MESSAGE_LIMIT`), counted across sockets and `POST /conversations/:id/messages` together. Over the limit the reply is `429`.
- A closed support ticket is read-only until its owner reopens it (`PATCH /support/tickets/:id/reopen`).

## `/notifications`

Push only. Mark notifications read through REST (`PATCH /notifications/:id/read`, `PATCH /notifications/read-all`).

| Event | Payload |
|---|---|
| `notification:unread` | `{ count }`: sent on connect and whenever the count changes |
| `notification:new` | `{ id, type, title, body, link, data, readAt, createdAt }` |

The notification types are:

- `order.placed`, `order.status`, `order.cancelled`
- `payment.confirmed`
- `offer.new`, `offer.answered`
- `return.requested`, `return.update`
- `chat.message`, `support.ticket`, `support.update`
- `comment.question`, `comment.reply`

Chat notifications collapse: while one is unread, a new message in the same conversation updates it instead of adding another.

## Scaling note

Presence and the chat rate limit are kept in memory, which is right for one API process. Running several would need the Socket.IO Redis adapter and a shared limiter.
