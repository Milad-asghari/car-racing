# Security Spec: Alpenglow Pass Firestore Rules

## 1. Data Invariants
1. **PII Isolation**: User email addresses live strictly under `/users/{userId}/private/account` and are readable/writable only by `request.auth.uid == userId`. Public `/users/{userId}` holds only gamer handle, friend code, XP, level, wins, unlocked cars, and map best times.
2. **Owner-Scoped Writes**: Every profile, friend request sender, and multiplayer racer state write verifies that the entity's UID field strictly equals `request.auth.uid`.
3. **No Blanket Listing**: `users`, `friendCodes`, and `raceCodes` forbid unrestricted `list` scraping. Friend and room discovery uses exact point-lookups (`get`) by code. `friendRequests`, `friendships`, and `races` list queries enforce `resource.data` membership checks.
4. **Master Gate on Subcollections**: `/races/{raceId}/racers/{racerId}` verifies `request.auth.uid` is currently in parent `/races/{raceId}` `memberUids` and bounds `memberUids.size() <= 4`.
5. **Immutable & Terminal State Protection**: `createdAt`, `hostUid`, `fromUid`, `toUid`, and `inviteCode` are immutable after creation. Resolved `friendRequests` (`accepted`/`declined`) and finished `races` (`finished`) cannot be reopened or mutated.
6. **Temporal & Schema Integrity**: Every create validates required + allowed keys and `createdAt == request.time`. Every update validates `isValid[Entity](incoming())`, `updatedAt == request.time`, and strict `affectedKeys().hasOnly(...)` per action.

## 2. Dirty Dozen Attack Payloads
1. Read another user's `/users/{victim}/private/account` -> DENIED.
2. Create `/users/{victim}` profile with `uid: attacker` -> DENIED.
3. Inject shadow field `isAdmin: true` into `/users/{me}` -> DENIED.
4. List `/users` without filter -> DENIED.
5. Forge `/friendRequests` with `fromUid: victim` -> DENIED.
6. Accept a `/friendRequests` doc addressed to someone else -> DENIED.
7. Mutate an already `declined` `/friendRequests` doc back to `accepted` -> DENIED.
8. Inject 1MB string into `displayName` or doc ID `{raceId}` -> DENIED.
9. Overwrite someone else's `/races/{room}/racers/{victim}` telemetry -> DENIED.
10. Write racer state to a room where attacker is not in `memberUids` -> DENIED.
11. Reopen a `finished` race room back to `waiting` -> DENIED.
12. Fake `createdAt` or `updatedAt` timestamp instead of `serverTimestamp()` -> DENIED.
