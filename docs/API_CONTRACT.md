# REST API Contract Specification (`/api/*`)

All endpoints (except `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/health`) require:
`Authorization: Bearer <jwt>`

## 1. Standard Envelopes & Error Format

### Success Envelope
```json
{
  "success": true,
  "data": {}
}
```

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_SEATS",
    "message": "Requested 5 tickets, but only 2 seats remain available.",
    "details": []
  },
  "requestId": "9f8c2a6b-2f5c-414b-9e6a-0c7a5f9d8e21"
}
```

### Monetary & Timestamp Conventions
- **Monetary fields (`ticketPrice`, `unitPrice`, `totalPrice`):** Stored as `DECIMAL(10, 2)` in PostgreSQL and serialized in JSON responses as fixed two-decimal strings (e.g., `"49.99"`, `"100.00"`) to eliminate floating-point drift across the wire. Inputs accept non-negative numbers or decimal strings with at most 2 fractional digits.
- **Timestamps (`dateTime`, `bookedAt`, `cancelledAt`, `createdAt`, `updatedAt`):** Serialized as ISO-8601 UTC strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).

---

## 2. Endpoint Summary (11 Domain Endpoints + Health Probe)

| # | Method & Path | Auth / Role | Success | Primary Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| 0 | `GET /api/health` | Public | `200` | `503` (`DATABASE_UNAVAILABLE`) |
| 1 | `POST /api/auth/register` | Public | `201` | `400` (`VALIDATION_ERROR`), `409` (`EMAIL_ALREADY_EXISTS`), `429` (`RATE_LIMITED`) |
| 2 | `POST /api/auth/login` | Public | `200` | `400` (`VALIDATION_ERROR`), `401` (`INVALID_CREDENTIALS`), `429` (`RATE_LIMITED`) |
| 3 | `POST /api/events` | JWT + `ADMIN` | `201` | `400`, `401`, `403`, `409` (`DUPLICATE_EVENT_CODE`) |
| 4 | `GET /api/events` | JWT | `200` | `401` |
| 5 | `GET /api/events/search` | JWT | `200` | `400` (`INVALID_SEARCH_RANGE`), `401` |
| 6 | `PUT /api/events/:id` | JWT + `ADMIN` | `200` | `400`, `401`, `403`, `404` (`EVENT_NOT_FOUND`), `409` (`DUPLICATE_EVENT_CODE`) |
| 7 | `DELETE /api/events/:id` | JWT + `ADMIN` | `200` | `400`, `401`, `403`, `404` (`EVENT_NOT_FOUND`) |
| 8 | `POST /api/events/:id/book` | JWT | `201` | `400`, `401`, `404`, `409` (`EVENT_ALREADY_STARTED`, `INSUFFICIENT_SEATS`) |
| 9 | `POST /api/events/:id/add-seats` | JWT + `ADMIN` | `200` | `400`, `401`, `403`, `404` |
| 10 | `GET /api/bookings/me` | JWT | `200` | `401` |
| 11 | `POST /api/bookings/:id/cancel` | JWT (Owner only) | `200` | `400`, `401`, `403` (`FORBIDDEN`), `404` (`BOOKING_NOT_FOUND`), `409` (`BOOKING_ALREADY_CANCELLED`, `EVENT_ALREADY_STARTED`) |

---

## 3. Authentication Endpoints

### 3.1 `POST /api/auth/register`
- **Access:** Public.
- **Request Body:**
```json
{
  "name": "Aarav Sharma",
  "email": "Aarav@Example.com",
  "password": "StrongPassword123!"
}
```
- **Validation & Security Rules:**
  - `name`: trimmed non-empty string (2–100 chars).
  - `email`: valid email, trimmed and normalized to lowercase (`aarav@example.com`).
  - `password`: minimum 8 characters (max 128).
  - **Mass-assignment protection:** Any client-supplied `role` field is ignored/stripped; persisted `role` is unconditionally `USER`.
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "token": "<jwt>",
    "user": {
      "id": "uuid",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "USER",
      "createdAt": "2026-12-10T17:00:00.000Z"
    }
  }
}
```
- **Errors:** `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMITED` (includes `Retry-After` and `X-RateLimit-*` headers).

### 3.2 `POST /api/auth/login`
- **Access:** Public.
- **Request Body:**
```json
{
  "email": "aarav@example.com",
  "password": "StrongPassword123!"
}
```
- **Response `200 OK`:** Same `{ token, user }` shape as register (`passwordHash` is never serialized).
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (identical message `"Invalid email or password"` for both missing email and wrong password), `429 RATE_LIMITED` (includes `Retry-After` and `X-RateLimit-*` headers).

---

## 4. Events Endpoints (Protected)

### 4.1 `POST /api/events` (Admin Only)
- **Request Body:**
```json
{
  "eventCode": "EVT-2026-ROCK",
  "name": "Midnight Symphony Live",
  "venue": "Indiranagar Arena, Bengaluru",
  "category": "concert",
  "dateTime": "2026-12-25T19:30:00.000Z",
  "ticketPrice": 79.50,
  "seatsAvailable": 250
}
```
- **Rules:**
  - `eventCode`: normalized trimmed uppercase (`EVT-2026-ROCK`). Must be unique (`409 DUPLICATE_EVENT_CODE`).
  - `category`: non-empty normalized lowercase string (e.g., `concert`, `conference`, `sports`, `theatre`, or custom validated category 2–50 chars).
  - `ticketPrice`: `>= 0`, up to 2 decimal places.
  - `seatsAvailable`: whole integer `>= 0`.
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "eventCode": "EVT-2026-ROCK",
    "name": "Midnight Symphony Live",
    "venue": "Indiranagar Arena, Bengaluru",
    "category": "concert",
    "dateTime": "2026-12-25T19:30:00.000Z",
    "ticketPrice": "79.50",
    "seatsAvailable": 250,
    "createdAt": "2026-12-10T17:05:00.000Z",
    "updatedAt": "2026-12-10T17:05:00.000Z"
  }
}
```

### 4.2 `GET /api/events` (Protected)
- **Behavior:** Returns all **upcoming** events (`dateTime > NOW()`), sorted ascending by `dateTime ASC`.
- **Response `200 OK`:** `{ "success": true, "data": [ ...EventDTO ] }`.

### 4.3 `GET /api/events/search` (Protected)
- **Query Params (all optional, combinable):**
  - `name` (case-insensitive substring match)
  - `venue` (case-insensitive substring match)
  - `category` (case-insensitive exact match)
  - `startDate` (ISO-8601 date `YYYY-MM-DD` or full timestamp; date-only resolves to `00:00:00.000Z`)
  - `endDate` (ISO-8601 date `YYYY-MM-DD` or full timestamp; date-only resolves to `23:59:59.999Z`)
  - `minPrice` (number `>= 0`)
  - `maxPrice` (number `>= 0`)
- **Validation:**
  - Rejects `minPrice > maxPrice` with `400 INVALID_SEARCH_RANGE`.
  - Rejects `startDate > endDate` with `400 INVALID_SEARCH_RANGE`.
  - Rejects malformed dates or negative prices with `400 VALIDATION_ERROR`.
- **Behavior:** Filters across events matching all supplied criteria, ordered by `dateTime ASC`. (Allows searching historical date ranges and exposes started events so the UI can display `"Event Started"` with a disabled Book action.)
- **Response `200 OK`:** `{ "success": true, "data": [ ...EventDTO ] }`.

### 4.4 `PUT /api/events/:id` (Admin Only)
- **Path Param:** `:id` must be a valid UUID (`400` otherwise).
- **Request Body:** Full or partial update of event fields (`eventCode`, `name`, `venue`, `category`, `dateTime`, `ticketPrice`, `seatsAvailable`; requires at least one field).
- **Rules:**
  - Returns `404 EVENT_NOT_FOUND` if `:id` does not exist.
  - Allows keeping the event's own `eventCode`; rejects with `409 DUPLICATE_EVENT_CODE` if the normalized `eventCode` belongs to a *different* event.
- **Response `200 OK`:** Updated `EventDTO`.

### 4.5 `DELETE /api/events/:id` (Admin Only)
- **Path Param:** `:id` must be a valid UUID.
- **Behavior:** Deletes the event cleanly (`ON DELETE CASCADE` removes associated booking records via indexed `event_id` FK, documented in ADR-002).
- **Response `200 OK`:** `{ "success": true, "data": { "deleted": true, "id": "uuid" } }`.
- **Errors:** `404 EVENT_NOT_FOUND`.

---

## 5. Bookings & Seat Management Endpoints (Protected)

### 5.1 `POST /api/events/:id/book` (Protected)
- **Request Body:**
```json
{
  "tickets": 2
}
```
- **Rules:**
  - `tickets` must be a finite whole integer `>= 1` (`0`, negative, `1.5`, strings, or missing rejected with `400 VALIDATION_ERROR` before DB mutation).
  - Returns `404 EVENT_NOT_FOUND` if event does not exist.
  - Returns `409 EVENT_ALREADY_STARTED` if `event.dateTime <= NOW()`.
  - Returns `409 INSUFFICIENT_SEATS` if `tickets > event.seatsAvailable` (evaluated under `SELECT ... FOR UPDATE` row lock; seats remain unchanged).
  - Atomically decrements `seatsAvailable` by `tickets`, snapshots `unitPrice = event.ticketPrice` and `totalPrice = unitPrice * tickets`, sets `status = "CONFIRMED"`.
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "userId": "uuid",
    "eventId": "uuid",
    "tickets": 2,
    "unitPrice": "79.50",
    "totalPrice": "159.00",
    "bookedAt": "2026-12-10T17:10:00.000Z",
    "status": "CONFIRMED",
    "cancelledAt": null,
    "event": {
      "id": "uuid",
      "eventCode": "EVT-2026-ROCK",
      "name": "Midnight Symphony Live",
      "venue": "Indiranagar Arena, Bengaluru",
      "category": "concert",
      "dateTime": "2026-12-25T19:30:00.000Z"
    }
  }
}
```

### 5.2 `POST /api/events/:id/add-seats` (Admin Only)
- **Request Body:**
```json
{
  "seats": 50
}
```
- **Rules:** `seats` must be a whole integer `>= 1` (`400` otherwise). Returns `404` if event not found; `403` for non-admin.
- **Response `200 OK`:** Updated `EventDTO` with incremented `seatsAvailable`.

### 5.3 `GET /api/bookings/me` (Protected)
- **Behavior:** Returns only the authenticated user's bookings (`userId === req.user.id`), ordered newest first (`bookedAt DESC`), joined with event metadata (`id`, `eventCode`, `name`, `venue`, `category`, `dateTime`).
- **Response `200 OK`:** `{ "success": true, "data": [ ...BookingWithEventDTO ] }`.

### 5.4 `POST /api/bookings/:id/cancel` (Protected, Owner Only)
- **Behavior (inside ACID transaction with `events -> bookings` lock order):**
  - Returns `404 BOOKING_NOT_FOUND` if `:id` does not exist.
  - Returns `403 FORBIDDEN` if `booking.userId !== req.user.id` (strictly enforced even if caller has `ADMIN` role).
  - Returns `409 BOOKING_ALREADY_CANCELLED` if `booking.status === "CANCELLED"`.
  - Returns `409 EVENT_ALREADY_STARTED` if `event.dateTime <= NOW()`.
  - Atomically updates `status = "CANCELLED"`, `cancelledAt = NOW()`, and restores `booking.tickets` to `event.seatsAvailable`.
- **Response `200 OK`:** Updated `BookingWithEventDTO`.
