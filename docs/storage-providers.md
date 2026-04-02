## Storage Providers

`/Industry` stores media as public URLs in Postgres. The database does not store file blobs, so moving from one storage provider to another does not add new database load and does not require a schema change.

### Supported providers

- `STORAGE_PROVIDER=vercel-blob`
- `STORAGE_PROVIDER=s3-compatible`

The `s3-compatible` adapter is intended to cover:

- Cloudflare R2
- Yandex Object Storage
- Backblaze B2
- Supabase S3
- other S3-compatible services

### Required env for `s3-compatible`

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=auto
STORAGE_ENDPOINT=https://example-s3-endpoint.com
STORAGE_ACCESS_KEY_ID=...
STORAGE_SECRET_ACCESS_KEY=...
STORAGE_PUBLIC_BASE_URL=https://cdn.example.com/
STORAGE_FORCE_PATH_STYLE=true
```

Notes:

- `STORAGE_ENDPOINT` is the write API endpoint used for signed uploads.
- `STORAGE_ENDPOINT` must be the root S3 API host only, without the bucket in the path. Good: `https://s3.cloud.ru`. Bad: `https://s3.cloud.ru/my-bucket`.
- `STORAGE_PUBLIC_BASE_URL` is the public URL prefix used by the app and stored in the database.
- If the provider uses a different public host than its S3 API host, you can use the structured public envs instead of one hand-built base URL:

```env
STORAGE_PUBLIC_ENDPOINT=https://public-storage.example.com
STORAGE_PUBLIC_BUCKET=industry-media
STORAGE_PUBLIC_FORCE_PATH_STYLE=true
```

- `STORAGE_FORCE_PATH_STYLE=true` is the safest default across providers. If your provider expects virtual-hosted style, set it to `false`.

### Provider examples

#### Cloudflare R2

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=auto
STORAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
STORAGE_ACCESS_KEY_ID=...
STORAGE_SECRET_ACCESS_KEY=...
STORAGE_PUBLIC_BASE_URL=https://pub-<hash>.r2.dev/
STORAGE_FORCE_PATH_STYLE=true
```

#### Yandex Object Storage

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=ru-central1
STORAGE_ENDPOINT=https://storage.yandexcloud.net
STORAGE_ACCESS_KEY_ID=...
STORAGE_SECRET_ACCESS_KEY=...
STORAGE_PUBLIC_BASE_URL=https://storage.yandexcloud.net/industry-media/
STORAGE_FORCE_PATH_STYLE=true
```

#### Backblaze B2

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=us-east-005
STORAGE_ENDPOINT=https://s3.us-east-005.backblazeb2.com
STORAGE_ACCESS_KEY_ID=...
STORAGE_SECRET_ACCESS_KEY=...
STORAGE_PUBLIC_BASE_URL=https://f005.backblazeb2.com/file/industry-media/
STORAGE_FORCE_PATH_STYLE=true
```

#### Supabase S3

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=post-media
STORAGE_REGION=project-ref
STORAGE_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3
STORAGE_ACCESS_KEY_ID=...
STORAGE_SECRET_ACCESS_KEY=...
STORAGE_PUBLIC_BASE_URL=https://<project-ref>.supabase.co/storage/v1/object/public/post-media/
STORAGE_FORCE_PATH_STYLE=true
```

#### Cloud.ru Object Storage

Path-style public URL with global bucket name:

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=ru-central-1
STORAGE_ENDPOINT=https://s3.cloud.ru
STORAGE_ACCESS_KEY_ID=<tenant_id>:<key_id>
STORAGE_SECRET_ACCESS_KEY=<key_secret>
STORAGE_PUBLIC_ENDPOINT=https://global.s3.cloud.ru
STORAGE_PUBLIC_BUCKET=<global_bucket_name>
STORAGE_PUBLIC_FORCE_PATH_STYLE=true
STORAGE_FORCE_PATH_STYLE=true
```

Virtual-hosted public URL with bucket domain name:

```env
STORAGE_PROVIDER=s3-compatible
STORAGE_BUCKET=industry-media
STORAGE_REGION=ru-central-1
STORAGE_ENDPOINT=https://s3.cloud.ru
STORAGE_ACCESS_KEY_ID=<tenant_id>:<key_id>
STORAGE_SECRET_ACCESS_KEY=<key_secret>
STORAGE_PUBLIC_ENDPOINT=https://<bucket_domain_name>.s3.cloud.ru
STORAGE_PUBLIC_FORCE_PATH_STYLE=false
STORAGE_FORCE_PATH_STYLE=true
```

### Switching providers later

After this adapter is in place, switching from one S3-compatible provider to another is mostly:

1. create a new bucket/provider
2. update the storage env vars
3. redeploy

That is enough for all new uploads.

Existing media URLs already stored in Postgres will keep pointing to the old provider until you migrate them. The easiest low-risk rollout is:

1. switch env for new uploads
2. keep old URLs serving from the old provider
3. later run a background migration for older files if needed

### Current app behavior

- uploads still go through `/api/upload`
- the app stores the returned public URL only
- media delivery comes from the storage provider, not from Postgres
