import type {
  AppId, Attachment, ChangePasswordInput, PasswordResetLink, ResetPasswordInput, TripExport, TripPhoto, TripPlan, TripSyncRequest, TripSyncResponse, AuthResponse, CounterSyncRequest, CounterSyncResponse, CreateGroupInput, InvitePreview, JoinGroupInput, Credentials, EvaluateFavorInput, ExpenseSyncRequest, ExpenseSyncResponse, FavorEvaluation, FavorSyncRequest, FavorSyncResponse, Group, ListSyncRequest, ListSyncResponse, NoteSyncRequest, NoteSyncResponse, Invite, LlmConfigInput, LlmConfigStatus, Member, NotificationPrefs, PushSubscriptionInput, RegisterInput, SignupInvite, SyncRequest, SyncResponse,
} from "@colegasco/shared";

const TOKEN_KEY = "colegasco:session";
export interface Session { token: string; user: { id: string; username: string } }

export const getSession = (): Session | null => {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null"); } catch { return null; }
};
export const setSession = (s: Session | null) =>
  s ? localStorage.setItem(TOKEN_KEY, JSON.stringify(s)) : localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
/** Error de red (offline / servidor caído), distinto de una respuesta HTTP de error. */
export const isNetworkError = (e: unknown) => !(e instanceof ApiError);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getSession()?.token;
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event("colegasco:unauthorized"));
    throw new ApiError(res.status, (data as { error?: string }).error ?? res.statusText);
  }
  return data as T;
}

async function upload<T>(path: string, file: File): Promise<T> {
  const token = getSession()?.token;
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": file.type, ...(token && { Authorization: `Bearer ${token}` }) },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? res.statusText);
  return data as T;
}

async function download(path: string): Promise<Blob> {
  const token = getSession()?.token;
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return res.blob();
}

export const api = {
  register: (c: RegisterInput) => request<AuthResponse>("POST", "/auth/register", c),
  resetInfo: (code: string) => request<{ username: string }>("GET", `/auth/reset/${encodeURIComponent(code)}`),
  resetPassword: (b: ResetPasswordInput) => request<AuthResponse>("POST", "/auth/reset", b),
  changePassword: (b: ChangePasswordInput) => request<{ ok: true }>("POST", "/me/password", b),
  resetMemberPassword: (id: string, memberId: string) => request<PasswordResetLink>("POST", `/groups/${id}/members/${memberId}/reset-password`),
  signupInvites: () => request<SignupInvite[]>("GET", "/signup-invites"),
  createSignupInvite: () => request<SignupInvite>("POST", "/signup-invites"),
  login: (c: Credentials) => request<AuthResponse>("POST", "/auth/login", c),
  logout: () => request<{ ok: true }>("POST", "/auth/logout"),
  pushKey: () => request<{ publicKey: string }>("GET", "/push/key"),
  savePush: (s: PushSubscriptionInput) => request<{ ok: true }>("PUT", "/me/push", s),
  deletePush: () => request<{ ok: true }>("DELETE", "/me/push"),
  notificationPrefs: () => request<NotificationPrefs>("GET", "/me/notifications"),
  saveNotificationPrefs: (p: NotificationPrefs) => request<NotificationPrefs>("PUT", "/me/notifications", p),
  groups: () => request<Group[]>("GET", "/groups"),
  orderGroups: (ids: string[]) => request<{ ok: true }>("PUT", "/me/groups-order", { ids }),
  archiveGroup: (id: string, archived: boolean) => request<{ ok: true }>("PUT", `/groups/${id}/archived`, { archived }),
  createGroup: (g: CreateGroupInput) => request<Group>("POST", "/groups", g),
  updateGroup: (id: string, g: { name: string; emoji: string; apps?: AppId[] }) => request<Group>("PATCH", `/groups/${id}`, g),
  removeMember: (id: string, memberId: string) => request<{ ok: true }>("DELETE", `/groups/${id}/members/${memberId}`),
  addMember: (id: string, m: { id: string; name: string }) => request<Member>("POST", `/groups/${id}/members`, m),
  members: (id: string) => request<Member[]>("GET", `/groups/${id}/members`),
  leaveGroup: (id: string) => request<{ ok: true }>("DELETE", `/groups/${id}/membership`),
  createInvite: (id: string) => request<Invite>("POST", `/groups/${id}/invites`),
  invitePreview: (code: string) => request<InvitePreview>("GET", `/invites/${encodeURIComponent(code)}`),
  join: (code: string, choice: JoinGroupInput) => request<Group>("POST", `/invites/${encodeURIComponent(code)}/join`, choice),
  syncLists: (id: string, body: ListSyncRequest) => request<ListSyncResponse>("POST", `/groups/${id}/lists/sync`, body),
  syncNotes: (id: string, body: NoteSyncRequest) => request<NoteSyncResponse>("POST", `/groups/${id}/notes/sync`, body),
  syncFavors: (id: string, body: FavorSyncRequest) => request<FavorSyncResponse>("POST", `/groups/${id}/favors/sync`, body),
  llmConfig: (id: string) => request<LlmConfigStatus>("GET", `/groups/${id}/llm`),
  saveLlmConfig: (id: string, c: LlmConfigInput) => request<LlmConfigStatus>("PUT", `/groups/${id}/llm`, c),
  deleteLlmConfig: (id: string) => request<{ ok: true }>("DELETE", `/groups/${id}/llm`),
  planTrip: (id: string, b: TripExport) => request<TripPlan>("POST", `/groups/${id}/trips/plan`, b),
  evaluateFavor: (id: string, b: EvaluateFavorInput) => request<FavorEvaluation>("POST", `/groups/${id}/favors/evaluate`, b),
  syncExpenses: (id: string, body: ExpenseSyncRequest) => request<ExpenseSyncResponse>("POST", `/groups/${id}/expenses/sync`, body),
  syncCounters: (id: string, body: CounterSyncRequest) => request<CounterSyncResponse>("POST", `/groups/${id}/counters/sync`, body),
  syncTrips: (id: string, body: TripSyncRequest) => request<TripSyncResponse>("POST", `/groups/${id}/trips/sync`, body),
  tripPhotos: (id: string, q: string) => request<TripPhoto[]>("GET", `/groups/${id}/trip-photos?q=${encodeURIComponent(q)}`),
  trackTripPhoto: (id: string, downloadLocation: string) => request<{ ok: true }>("POST", `/groups/${id}/trip-photos/track`, { downloadLocation }),
  uploadTripFile: (id: string, file: File) => upload<Attachment>(`/groups/${id}/trip-files?name=${encodeURIComponent(file.name)}`, file),
  tripFile: (id: string, fileId: string) => download(`/groups/${id}/trip-files/${fileId}`),
  sync: (id: string, body: SyncRequest) => request<SyncResponse>("POST", `/groups/${id}/sync`, body),
};
