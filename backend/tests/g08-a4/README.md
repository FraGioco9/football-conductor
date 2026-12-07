# G08-A4 local workerd integration

This test-only Wrangler config binds three separate SQLite Durable Object classes. It is not imported by the application Worker or remote deployment configuration. The Vitest Cloudflare plugin executes the production G08 authority, ECDSA verifier and managed-key modules against real local workerd Durable Object storage, without D1, remote credentials, secrets or public routes.

Run: `npm run test:g08-a4` from `backend/`.

The verifier's test-only registration/evidence endpoints and the key-budget test endpoints exist only in this isolated test Worker. They are not exported by the application Worker. Key material is generated ephemerally in the test runtime.

This is local workerd/SQLite integration evidence, not proof of the separately provisioned Cloudflare account's remote Durable Object runtime or operational restore controls.
