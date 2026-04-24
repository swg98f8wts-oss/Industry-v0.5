# Expo VK Login

This repository does not contain the Expo app itself, so the mobile client change is documented here as the exact contract for the new backend route:

`POST /api/auth/vk/mobile`

Expected JSON body:

```json
{
  "code": "VK_AUTHORIZATION_CODE",
  "codeVerifier": "PKCE_CODE_VERIFIER",
  "deviceId": "VK_DEVICE_ID",
  "redirectUri": "industry://auth/vk",
  "state": "OPAQUE_RANDOM_STATE"
}
```

The backend exchanges the VK auth code, resolves the VK profile, links or creates the user through the existing `oauth_accounts` flow, and sets the regular `session_token` cookie. After that, the Expo client should call `GET /api/auth/me` with the same cookie jar.

## Client-side flow

1. Build `redirectUri` with your Expo scheme, for example `industry://auth/vk`.
2. Generate PKCE locally on the device:
   - `codeVerifier`
   - `codeChallenge = base64url(sha256(codeVerifier))`
   - `state`
3. Open a browser auth session to VK ID with these query params:

```text
https://id.vk.ru/authorize
  ?app_id=<VK_CLIENT_ID>
  &client_id=<VK_CLIENT_ID>
  &response_type=code
  &redirect_uri=<redirectUri>
  &state=<state>
  &code_challenge=<codeChallenge>
  &code_challenge_method=s256
```

4. Wait for the redirect back into the app. VK returns `code`, `device_id`, and `state`.
5. Verify the returned `state` matches the locally stored one.
6. Send `code`, `deviceId`, `codeVerifier`, `redirectUri`, and `state` to `POST /api/auth/vk/mobile`.
7. Reuse the same cookie jar for `GET /api/auth/me`.

## Expo notes

- Use `expo-auth-session` for the browser redirect loop.
- Keep VK client secrets out of the app. This flow is PKCE-only.
- Add every Expo redirect URI you plan to use to `VK_MOBILE_REDIRECT_URIS` on the backend.
- In dev builds, the redirect URI may differ from production, so the backend allowlist should include both values.

## Backend env

```env
VK_CLIENT_ID=
VK_MOBILE_REDIRECT_URIS=industry://auth/vk,exp://127.0.0.1:8081/--/auth/vk
```

Optional for web callback override:

```env
VK_WEB_REDIRECT_URI=https://your-domain.com/api/auth/vk/callback
```
