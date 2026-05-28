# Application Fetch Data Flow

This doc explains what happens when a logged-in user opens the Kanban board and the app fetches their saved internship applications.

The short version:

```text
React App
  -> useApplications hook
  -> api.ts fetch helper
  -> Express /api/applications route
  -> requireAuth middleware
  -> Supabase Auth token check
  -> applicationService database query
  -> Supabase applications table
  -> response back to React
```

## Big Picture

![Application fetch data flow](assets/application-fetch-flow.svg)

## Step 1: App Gets The Logged-In Session

File:

`client/src/App.tsx`

Important code:

```tsx
return (
  <KanbanBoard
    accessToken={session.access_token}
    userEmail={session.user.email ?? ''}
    onLogout={handleLogout}
  />
)
```

What it means:

```text
The user is logged in.
Supabase gave the browser a session.
The session contains access_token.
App.tsx passes that token into KanbanBoard.
```

The access token is important because it proves which user is making the request.

## Step 2: KanbanBoard Starts The Applications Hook

File:

`client/src/features/kanban/components/KanbanBoard.tsx`

Important code:

```tsx
const { applications, loading, error, create } = useApplications(accessToken)
```

What it means:

```text
KanbanBoard does not fetch applications by itself.
It hands the accessToken to useApplications.
useApplications becomes responsible for loading the application data.
```

## Step 3: useApplications Runs refresh Automatically

File:

`client/src/features/applications/hooks/useApplications.ts`

Important code:

```ts
useEffect(() => {
  refresh()
}, [refresh])
```

What it means:

```text
When the hook loads, React runs useEffect.
That calls refresh.
refresh is the function that fetches applications.
```

## Step 4: refresh Calls The API Helper

File:

`client/src/features/applications/hooks/useApplications.ts`

Important code:

```ts
const refresh = useCallback(async () => {
  if (!accessToken) return
  setLoading(true)
  setError(null)
  try {
    const data = await api<{ applications: ApplicationDto[] }>(
      '/api/applications',
      { accessToken }
    )

    setApplications(data.applications.map(toApplication))
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Failed to load applications')
  } finally {
    setLoading(false)
  }
}, [accessToken])
```

What each part does:

```text
if (!accessToken) return
  If there is no logged-in token, do not fetch.

setLoading(true)
  Tell the UI the app is loading.

api('/api/applications', { accessToken })
  Ask the backend server for applications.

setApplications(...)
  Save returned applications into React state.

setError(...)
  If something fails, store the error message.

setLoading(false)
  Stop showing the loading state.
```

At this point, React is not talking directly to the database. It is calling your backend API.

## Step 5: api.ts Builds The Actual HTTP Request

File:

`client/src/lib/api.ts`

Important code:

```ts
const response = await fetch(`${API_URL}${path}`, {
  method,
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  },
  body: body !== undefined ? JSON.stringify(body) : undefined,
})
```

If your `.env.local` contains:

```env
VITE_API_URL=http://localhost:8000
```

Then this:

```ts
api('/api/applications', { accessToken })
```

becomes this real browser request:

```text
GET http://localhost:8000/api/applications
Authorization: Bearer <Supabase access token>
```

The `Authorization` header is how the backend knows which logged-in user is asking for data.

## Step 6: Express Receives The Route

File:

`server/src/app.ts`

Important code:

```ts
app.use("/api/applications", applicationsRouter);
```

What it means:

```text
Any request that starts with /api/applications
gets passed to applicationRoutes.ts.
```

So:

```text
GET /api/applications
```

is handled by:

```text
server/src/modules/applications/applicationRoutes.ts
```

## Step 7: applicationRoutes Requires Authentication

File:

`server/src/modules/applications/applicationRoutes.ts`

Important code:

```ts
applicationsRouter.use(requireAuth);
```

What it means:

```text
Before any application route runs,
the request must pass requireAuth.
```

The actual fetch route is:

```ts
applicationsRouter.get("/", wrap(listHandler));
```

Because this router is mounted at `/api/applications`, this route means:

```text
GET /api/applications
  -> requireAuth
  -> listHandler
```

## Step 8: requireAuth Reads The Bearer Token

File:

`server/src/modules/auth/authMiddleware.ts`

Important code:

```ts
const header = req.headers.authorization;
if (!header || !header.startsWith("Bearer ")) {
  res.status(401).json({ error: "Missing or malformed Authorization header" });
  return;
}

const accessToken = header.slice("Bearer ".length).trim();
```

What it means:

```text
The server looks for this header:
Authorization: Bearer <token>

If it is missing, the request is rejected.
If it exists, the server extracts the token.
```

Then:

```ts
const user = await getUserFromAccessToken(accessToken);

(req as AuthenticatedRequest).user = user;
(req as AuthenticatedRequest).accessToken = accessToken;
next();
```

What it means:

```text
Validate the token with Supabase.
If valid, attach the user to req.user.
Then continue to listHandler.
```

## Step 9: authService Asks Supabase Who The Token Belongs To

File:

`server/src/modules/auth/authService.ts`

Important code:

```ts
const { data, error } = await supabaseAuth.auth.getUser(accessToken);
if (error || !data?.user) {
  throw new Error("Invalid or expired access token");
}

return { id: data.user.id, email: data.user.email ?? null };
```

What it means:

```text
Backend asks Supabase Auth:
"Is this token valid, and which user does it belong to?"

Supabase returns the user id.
The backend stores that user id as req.user.id.
```

This is the key security step. The frontend does not send a user id and ask for that user's data. The frontend sends a token, and the backend uses Supabase to determine the real user id.

## Step 10: listHandler Calls The Service Layer

File:

`server/src/modules/applications/applicationController.ts`

Important code:

```ts
export async function listHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const apps = await listApplications(req.user.id);
    res.json({ applications: apps });
  } catch (err) {
    next(err);
  }
}
```

What it means:

```text
req.user.id came from the validated Supabase token.
listHandler passes that user id to listApplications.
The response shape is:
{ applications: [...] }
```

## Step 11: applicationService Queries The Database

File:

`server/src/modules/applications/applicationService.ts`

Important code:

```ts
export async function listApplications(userId: string): Promise<ApplicationDto[]> {
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ApplicationRow[]).map(toDto);
}
```

What it means:

```text
Go to the applications table.
Select all columns.
Only return rows where user_id equals the logged-in user's id.
Sort newest first.
Convert each database row into an API DTO.
```

This line is what prevents users from seeing each other's applications:

```ts
.eq("user_id", userId)
```

## Step 12: Database Rows Are Converted To API DTOs

File:

`server/src/modules/applications/applicationService.ts`

Important code:

```ts
function toDto(row: ApplicationRow): ApplicationDto {
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    platform: row.platform,
    url: row.url,
    status: row.status,
    notes: row.job_description,
    deadline: row.deadline,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
```

What it means:

```text
Database uses SQL-style names:
job_description
created_at
updated_at

API returns frontend-friendly names:
notes
createdAt
updatedAt
```

## Step 13: React Receives The Response

File:

`client/src/lib/api.ts`

Important code:

```ts
const data = await response.json().catch(() => ({}))

if (!response.ok) {
  const message =
    (data && typeof data === 'object' && 'error' in data
      ? String((data as { error: unknown }).error)
      : null) ?? `Request failed with status ${response.status}`
  throw new Error(message)
}

return data as T
```

What it means:

```text
api.ts parses the JSON response.
If the server returned an error, throw it.
If the server returned success, give the data back to useApplications.
```

The successful response looks like:

```ts
{
  applications: [
    {
      id: "...",
      company: "...",
      role: "...",
      platform: "...",
      status: "wishlist",
      notes: "...",
      createdAt: "...",
      updatedAt: "..."
    }
  ]
}
```

## Step 14: useApplications Converts DTOs To Frontend Objects

File:

`client/src/features/applications/hooks/useApplications.ts`

Important code:

```ts
function toApplication(dto: ApplicationDto): Application {
  return {
    id: dto.id,
    company: dto.company,
    role: dto.role,
    platform: (dto.platform ?? 'Other') as Platform,
    status: dto.status,
    url: dto.url ?? undefined,
    notes: dto.notes ?? undefined,
    deadline: dto.deadline ?? undefined,
    createdAt: dto.createdAt,
  }
}
```

Then:

```ts
setApplications(data.applications.map(toApplication))
```

What it means:

```text
Take the API response.
Convert each item into the exact shape the React UI expects.
Store those applications in React state.
```

## Step 15: KanbanBoard Displays Applications In Columns

File:

`client/src/features/kanban/components/KanbanBoard.tsx`

Important code:

```tsx
{STATUSES.map(status => (
  <KanbanColumn
    key={status}
    status={status}
    applications={applications.filter(a => a.status === status)}
  />
))}
```

What it means:

```text
Loop through every possible status.
For each status, filter applications matching that status.
Pass those applications into a KanbanColumn.
```

Example:

```text
wishlist column gets wishlist apps
applied column gets applied apps
interview column gets interview apps
```

## Sequence Diagram

```text
REQUEST PATH

  React UI
     |
     | 1. KanbanBoard calls useApplications(accessToken)
     v
  useApplications.ts
     |
     | 2. useEffect calls refresh()
     v
  refresh()
     |
     | 3. api('/api/applications', { accessToken })
     v
  api.ts
     |
     | 4. GET /api/applications
     |    Authorization: Bearer <token>
     v
  Express
     |
     | 5. app.ts sends request to applicationsRouter
     v
  applicationRoutes.ts
     |
     | 6. requireAuth runs first
     v
  authMiddleware.ts
     |
     | 7. authService asks Supabase Auth to validate token
     v
  Supabase Auth
     |
     | 8. returns the real user id
     v
  applicationController.ts
     |
     | 9. listHandler calls listApplications(req.user.id)
     v
  applicationService.ts
     |
     | 10. select * from applications where user_id = req.user.id
     v
  Supabase Database


RESPONSE PATH

  Supabase Database
     |
     | 11. returns application rows
     v
  applicationService.ts
     |
     | 12. toDto(row): database row -> API DTO
     v
  applicationController.ts
     |
     | 13. res.json({ applications: apps })
     v
  api.ts
     |
     | 14. parses JSON response
     v
  useApplications.ts
     |
     | 15. toApplication(dto)
     | 16. setApplications(...)
     v
  KanbanBoard.tsx
     |
     | 17. applications.filter(a => a.status === status)
     v
  KanbanColumn.tsx
     |
     | 18. renders ApplicationCard components
     v
  User sees the board
```

## Most Important Mental Model

```text
The frontend does not choose which user's applications to fetch.

The frontend sends the Supabase access token.
The backend validates the token.
The backend gets the real user id from Supabase.
The backend fetches rows where applications.user_id equals that user id.
```

That is the core flow.
