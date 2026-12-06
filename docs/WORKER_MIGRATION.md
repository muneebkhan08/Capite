# Capite media worker migration

## Repository audit

| Existing surface | Finding | Migration |
| --- | --- | --- |
| Flask `backend/app.py` | Public upload, status, transcript, render, export and download routes share a process with the job threads. Restarting loses active threads. | The worker images omit Flask and its local job store. Fastify owns these operations in the new stack. |
| `backend/job_storage.py` | Memory and a JSON file represent job state. Files live next to the API. | PostgreSQL records jobs and attempts. Redis carries the live lease and progress. Private R2 holds inputs, revisions and outputs. |
| `backend/caption_job.py`, `subtitles.py`, `subtitle_utils.py` | ASS styling and animations are separable from job storage. Existing transcription constructs a model per invocation. | Reuse the ASS generator, style manifest and subtitle exporters. New processors warm-cache the configured Whisper model, extract bounded PCM, and carry language metadata. |
| Next.js actions and Prisma SQLite | The original development flow calls Flask and duplicates job state in SQLite. The browser opens Flask video URLs. | Set `CREATOR_API_URL` to use the Fastify flow. Existing editor and overlay consume the compatible transcript shape. The browser uploads multipart chunks to R2 directly. |
| Existing Compose and tests | The original application remains useful as a migration fallback and render regression reference. | Keep the legacy stack available until cutover. Deploy only `compose.worker.yml` or the new provider images for the new stack. |

## Migration order

1. Provision a PostgreSQL database and apply the Prisma migrations. Provision Redis with no eviction and RabbitMQ with durable storage. Provision a private R2 bucket and separate service credentials. Configure the Creator identity provider and provision organization UUIDs in `Organization`.
2. Run Fastify and the orchestrator. Expose the public API through the API gateway. Route `/internal/attempts/*` to the same Fastify service from workers, using TLS, rate limits and network restrictions where the provider permits.
3. Deploy a CPU worker first. Exercise the authenticated upload, transcription, editing, render and export flow in a separate organization. Verify cancellation, duplicate dispatch, lease expiration and a killed provider launch. Repeat against each production provider with its intended image.
4. For historical jobs, inventory SQLite rows, Flask job records and local files. Map them to explicit organizations and projects. Upload available media and transcripts, create revision and output records, and verify lengths and checksums before retiring source storage. The repository does not contain enough tenant identifiers for automatic assignment.
5. Connect Studio to the new API using the identity session and `CREATOR_API_URL`. Validate editor, playback, exports and data isolation. Drain the older service and remove its ingress at cutover. Keep an export and a rollback plan until imported records have been reconciled.

## Boundaries

- Fastify verifies OIDC access tokens and scopes public reads and writes by the trusted `org_id` UUID claim. The token issuer must only mint this claim for authorized members. The sample Studio integration expects the host application's sign-in session to set an HTTP-only, Secure, SameSite `__Host-capite-access` cookie containing that access token. It does not implement a sign-in provider.
- Browser uploads go to signed R2 part URLs. Configure CORS for the exact Studio origins, `PUT`, `GET`, and `HEAD`, allow required request headers and expose `ETag`. Upload completion checks count and size before marking media ready.
- Render, preview render, export and transliteration consume an immutable revision. Fastify writes edited transcript and settings objects and saves the corresponding PostgreSQL record. Editing and browser overlay preview are local interactive operations and do not invoke FFmpeg.
- Transcription and re-transcription accept the Whisper source-language code or auto-detect it. Manual selection leaves confidence null. Whisper translation uses audio and produces English with segment-level timing. Hindi romanization uses Uroman and keeps original word intervals; transliterated spelling is phonetic and may differ from a preferred Roman Hindi convention. Re-render uses stored text and never transcribes.
- Preserve private storage. Assets are under `orgs/{org}/projects/{project}/media/{asset}/source`. Revisions are under `revisions/{revision}/` relative to the project. Outputs are under `jobs/{job}/attempts/{attempt}/{name}`. Use lifecycle policies for incomplete uploads and a reconciled cleanup process for unreferenced attempts and revisions. Only PostgreSQL-accepted outputs should be retained as customer artifacts.
- The usage consumer records successful execution duration and accepted output bytes in PostgreSQL. Pricing, invoicing, plan limits, and payment-provider settlement must be connected to the Creator SaaS billing system before billing customers.

## HTTP contract

All customer routes under `/v1` require the Creator bearer token. Use UUIDs, a project-specific idempotency key for job submission, and the strict settings and transcript contracts in `api/src/contracts.ts`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/v1/projects` | List and create projects |
| GET, DELETE | `/v1/projects/{project}` | Read and archive a project |
| GET | `/v1/styles` | Existing Capite style definitions |
| POST | `/v1/projects/{project}/uploads` | Start multipart upload with byte count and video content type |
| GET, POST | `/v1/projects/{project}/uploads/{asset}/parts` | Get all or one signed part URL |
| POST | `/v1/projects/{project}/uploads/{asset}/complete` | Verify and finalize upload |
| DELETE | `/v1/projects/{project}/uploads/{asset}` | Abort an unfinished upload |
| GET | `/v1/projects/{project}/media/{asset}` | Sign original media playback |
| GET, POST | `/v1/projects/{project}/revisions` | List or save immutable transcript plus settings revision |
| GET | `/v1/projects/{project}/revisions/{revision}` | Read transcript and caption settings |
| POST | `/v1/projects/{project}/jobs` | Queue one of the eleven worker operations |
| GET | `/v1/projects/{project}/jobs/{job}` | Authoritative status and current Redis progress |
| GET | `/v1/projects/{project}/jobs/{job}/transcript` | Read accepted transcript JSON |
| GET | `/v1/projects/{project}/jobs/{job}/outputs/{output}` | Sign accepted artifact |
| POST | `/v1/projects/{project}/jobs/{job}/cancel` or `/retry` | Cancel active work or requeue a failed job |

Worker routes are POST `/internal/attempts/{attemptId}/{claim,progress,heartbeat,complete,fail}`. The one-time claim returns the manifest. Other requests require that attempt's fence. The bearer token is derived from attempt ID plus fence with the control-plane signing key. It is usable only for this attempt while starting or running, apart from idempotent repeats of its accepted terminal call. Workers never receive the signing key, database credentials or R2 account credentials.

## Redis and RabbitMQ

| Redis key | Contents | Lifetime |
| --- | --- | --- |
| `capite:lease:{attemptId}` | Hash with `status`, `fence`, monotonic `progress` and `heartbeat` in Unix milliseconds | 45 seconds after claim or last renewal |
| `capite:cancel:{jobId}` | Cancellation hint | Job execution window |

PostgreSQL owns terminal state. The dispatcher reserves a durable attempt before calling any provider. A lost provider response leaves the attempt claimable until its startup deadline. If the provider never claims it, or a running worker loses its lease, the reconciler fences it off and writes a delayed retry outbox row in the same transaction. Provider executions that arrive late cannot overwrite results. Provider cancellation is cooperative. Reconciliation can reclaim logical capacity before a stalled provider container has physically stopped.

The durable direct exchange `capite.media` routes by queue name. The orchestrator declares and confirms publications before acknowledging handoff or marking the outbox row published.

| Queue | Envelope |
| --- | --- |
| `media.dispatch` | `{id, topic, payload: {jobId, generation}}` |
| `media.result` | `{id, topic, payload: {jobId, status}}` |
| `media.selfhosted` | `{attemptId, token}` only |
| `media.failed` | `{id, topic, payload: {jobId, attemptId, code}}` when attempts are exhausted |

Rejected broker messages route through `capite.media.dead` to queue-specific `.dead` queues. Restrict the worker to its own consumer queue and never expose a broker UI publicly. Dispatch and result use manual acknowledgements. Outbox redelivery is expected. Attempt generation, the unique attempt fence, and `ProcessedEvent` handle duplicates. File contents never traverse the broker. Enforce retention on dead-letter queues, especially the self-hosted execution queue.

## Local development

Copy `.env.worker.example` to `.env.worker` and supply the values through local environment settings. Use a dedicated private R2 test bucket, a development OIDC issuer, and a random execution signing key of at least 32 bytes. The local stack initializes a fresh PostgreSQL volume from the SQL migrations. Preserve the additional tenant and attempt foreign keys when reviewing future migration diffs. Existing databases should apply migrations with `npx prisma migrate deploy` from `api/` in a release job with access to Prisma's engine registry.

```sh
docker compose --env-file .env.worker -f compose.worker.yml up --build
```

The worker boots without inbound HTTP. The orchestrator and API are separate processes from the worker. Studio runs from `frontend/` with `CREATOR_API_URL=http://localhost:4000` and a valid Creator session. The legacy SQLite/Flask development path remains the default if the variable is omitted.

## Deployments

| Target | Configuration | Execution |
| --- | --- | --- |
| Cloudflare | `deploy/cloudflare/wrangler.jsonc` and `worker.ts` | Set the dispatcher and private container tokens with Wrangler secrets. Set the Fastify URL and R2 account hostname. The Worker holds a streaming request while the per-attempt container handles the internal call. The idle window exceeds the default job budget and the Worker requests stop when the call ends. Preserve the HTTP stream through intervening proxies. |
| Cloud Run Jobs | `deploy/cloud-run/job.yaml` | Build and publish the desired image. Substitute the region, project, registry, account hostname and API URL. Apply with `gcloud run jobs replace`. The dispatcher identity needs permission to run this job with overrides. The job has one task and zero provider retries; Fastify handles retries. |
| Modal | `deploy/modal/app.py` | Set the runtime secret and optional `CAPITE_MODAL_GPU`, then run `modal deploy deploy/modal/app.py`. Configure the proxy key and secret for the execution endpoint. The endpoint spawns a bounded batch function. |
| Docker | `compose.worker.yml` and `backend/Dockerfile.worker{,.gpu}` | Use the CPU image by default or the CUDA image with a compatible NVIDIA runtime. Render uses software FFmpeg in either image. Workers can consume RabbitMQ continuously or run once with a trusted execution envelope. |

### Environment variables

| Component | Variables |
| --- | --- |
| Fastify | `DATABASE_URL`, `REDIS_URL`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `OIDC_JWKS_URL`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `EXECUTION_SIGNING_KEY`, `COMPUTE_PROVIDER`, `PORT` |
| Orchestrator | The shared database, Redis, R2, and signing settings plus `AMQP_URL`, `STARTUP_MAX_SECONDS` (180), `JOB_MAX_SECONDS` (1800), `TENANT_CONCURRENCY` (2), `PROVIDER_CONCURRENCY` (8), or a provider-specific `PROVIDER_CONCURRENCY_CLOUD_RUN`, `_CLOUDFLARE`, `_MODAL`, or `_RABBITMQ` override |
| Cloudflare dispatcher | `CLOUDFLARE_EXECUTE_URL`, `CLOUDFLARE_DISPATCH_TOKEN`; launcher also holds `WORKER_INTERNAL_TOKEN` |
| Cloud Run dispatcher | Application Default Credentials, `CLOUD_RUN_JOB` in `projects/{project}/locations/{region}/jobs/{name}` format and `CLOUD_RUN_CONTAINER` |
| Modal dispatcher | `MODAL_EXECUTE_URL`, `MODAL_PROXY_KEY`, `MODAL_PROXY_SECRET` |
| Python worker | `CONTROL_PLANE_URL`, `ARTIFACT_HOST`, `MEDIA_EXECUTION` for batch, `AMQP_URL` for RabbitMQ, `WHISPER_MODEL` (base), `WHISPER_DEVICE` (cpu), `WHISPER_COMPUTE_TYPE` (int8), `HF_HOME`, `JOB_MAX_SECONDS`, `MEDIA_MAX_SECONDS`, `MEDIA_MAX_FILE_BYTES`, `MEDIA_MAX_DISK_BYTES` |
| Studio | `CREATOR_API_URL` and the external identity integration described above |

Docker builds accept an optional BuildKit secret named `proxy_ca` containing the approved trust bundle for intercepted HTTPS. This secret is available only during package installation. For containers, allow outbound HTTPS to Fastify, the account-specific R2 hostname and the model registry or pre-stage the model. Use local model directories for pinned releases. Job timeout plus startup window must fit the provider limit. Configure the provider's disk quota in addition to the worker's periodic file budget check. For production, isolate container networking and filesystem access, roll out image revisions in a test tenant, and alert on outbox lag, startup expiry, lease expiry and dead-letter counts.

## Validation

- `cd backend && .venv/bin/python -m pytest -q` exercises the legacy suite, worker contracts, cancellation of FFmpeg-like subprocesses, Hindi edits, romanization, ASS render and four subtitle formats. Install `requirements-worker.txt` into the backend environment for the worker tests. Set `CAPITE_TEST_MULTILINGUAL_VIDEO` to a Hindi speech fixture to run real Whisper inference.
- `cd api && npm ci && npm run generate && npm run check && npm test` checks the API and orchestration code. Set `CAPITE_TEST_DATABASE=1` with dedicated PostgreSQL and Redis test services to exercise real relational state and Redis lease recovery.
- Set `CAPITE_TEST_BROKER=1` with dedicated PostgreSQL, Redis and RabbitMQ test services to exercise publisher confirms, durable handoff and replay-safe usage materialization.
- Set `CAPITE_E2E_API`, `CAPITE_E2E_HINDI_MP4`, and `CAPITE_E2E_ACCESS_TOKEN` securely to run the opt-in real storage and compute test from `api/`. It creates a test project, runs multipart upload and actual language detection and transcription, edits the immutable revision, then checks romanization, render and exports. It archives the project at the end.
- Before production, run each provider with real credentials and verify service lifecycles, R2 CORS, multilingual fonts, GPU compatibility, cancellation and duplicate callbacks. Unit tests and compilation cannot establish those deployment properties.

Provider references are the Cloudflare Containers lifecycle API, Cloud Run v2 Jobs API, and Modal image and endpoint documentation. [Cloudflare Containers](https://github.com/cloudflare/containers) · [Cloud Run Jobs](https://cloud.google.com/run/docs/execute/jobs) · [Modal documentation](https://modal.com/docs)
