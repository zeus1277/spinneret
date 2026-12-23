// The bits of GitHub's web API Spinneret uses: who's signed in, their repos, making a repo, and the
// "enter this code at github.com/login/device" sign-in.

export interface Repo {
  fullName: string;
  name: string;
  private: boolean;
  cloneUrl: string;
  description: string;
  updatedAt: string;
}

export interface GitHubUser {
  login: string;
  name: string;
  email: string;
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
  expiresIn: number;
}

export type DevicePoll = { token: string } | { waiting: true; slowDown?: boolean } | { error: string };

export interface GitHubApi {
  user(token: string): Promise<GitHubUser>;
  repos(token: string): Promise<Repo[]>;
  createRepo(token: string, name: string, isPrivate: boolean): Promise<Repo>;
  deviceStart(clientId: string): Promise<DeviceCode>;
  devicePoll(clientId: string, deviceCode: string): Promise<DevicePoll>;
}

const toRepo = (r: Record<string, unknown>): Repo => ({
  fullName: String(r.full_name),
  name: String(r.name),
  private: !!r.private,
  cloneUrl: String(r.clone_url),
  description: String(r.description ?? ""),
  updatedAt: String(r.pushed_at ?? r.updated_at ?? ""),
});

export function githubApi(fetchFn: typeof fetch = fetch): GitHubApi {
  const api = async (token: string, route: string, init: RequestInit = {}) => {
    const res = await fetchFn(`https://api.github.com${route}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "Spinneret",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (body as { message?: string }).message ?? res.statusText;
      throw new Error(res.status === 401 ? "GitHub didn't accept the sign-in (the token may be wrong or expired)." : `GitHub: ${msg}`);
    }
    return body;
  };
  const form = async (url: string, data: Record<string, string>) => {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "Spinneret" },
      body: JSON.stringify(data),
    });
    return (await res.json()) as Record<string, unknown>;
  };
  return {
    async user(token) {
      const u = await api(token, "/user");
      return { login: u.login, name: u.name || u.login, email: `${u.id}+${u.login}@users.noreply.github.com` };
    },
    async repos(token) {
      const list = (await api(token, "/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator")) as Record<string, unknown>[];
      return list.map(toRepo);
    },
    async createRepo(token, name, isPrivate) {
      return toRepo(await api(token, "/user/repos", { method: "POST", body: JSON.stringify({ name, private: isPrivate }) }));
    },
    async deviceStart(clientId) {
      const d = await form("https://github.com/login/device/code", { client_id: clientId, scope: "repo" });
      if (!d.device_code) throw new Error(`GitHub: ${d.error_description ?? d.error ?? "couldn't start signing in"}`);
      return {
        deviceCode: String(d.device_code),
        userCode: String(d.user_code),
        verificationUri: String(d.verification_uri),
        interval: Number(d.interval ?? 5),
        expiresIn: Number(d.expires_in ?? 900),
      };
    },
    async devicePoll(clientId, deviceCode) {
      const d = await form("https://github.com/login/oauth/access_token", {
        client_id: clientId,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
      if (d.access_token) return { token: String(d.access_token) };
      if (d.error === "authorization_pending") return { waiting: true };
      if (d.error === "slow_down") return { waiting: true, slowDown: true };
      if (d.error === "expired_token") return { error: "The code ran out of time. Start again." };
      if (d.error === "access_denied") return { error: "Signing in was cancelled on GitHub." };
      return { error: String(d.error_description ?? d.error ?? "Signing in didn't work.") };
    },
  };
}
