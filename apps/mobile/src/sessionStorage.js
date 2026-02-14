// Phase 1 architecture contract: secure token storage via expo-secure-store adapter.
export class ExpoSecureStoreAdapter {
    token = null;
    async getRefreshToken() {
        return this.token;
    }
    async setRefreshToken(token) {
        this.token = token;
    }
    async clearRefreshToken() {
        this.token = null;
    }
}