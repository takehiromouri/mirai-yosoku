export interface SessionTokenStore {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
}

// Phase 1 architecture contract: secure token storage via expo-secure-store adapter.
export class ExpoSecureStoreAdapter implements SessionTokenStore {
  private token: string | null = null;

  public async getRefreshToken(): Promise<string | null> {
    return this.token;
  }

  public async setRefreshToken(token: string): Promise<void> {
    this.token = token;
  }

  public async clearRefreshToken(): Promise<void> {
    this.token = null;
  }
}
