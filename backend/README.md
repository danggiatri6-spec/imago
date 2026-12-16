# Imago Backend

独立于 InRealm 的 Imago 平台后端。当前目录负责 Imago 自己的用户、平台角色、Creator entitlement、项目/资产元数据与清理任务。

## Run

    cd backend
    cp .env.example .env
    go mod tidy
    go run ./cmd/api

Required environment:
- IMAGO_DATABASE_URL: PostgreSQL connection string
- IMAGO_HTTP_ADDR: optional, defaults to :8080

## Boundary

- This service owns its schema under the imago_ table namespace.
- It does not import, call, migrate, or delete data from InRealm.
- InRealm source code may be used as an implementation reference only.
- An Imago Admin is not an InRealm Admin.
- Creator trial and paid entitlement are evaluated server-side. Browser role flags are never authoritative.

## Initial implementation

The first backend slice establishes the Go service, database readiness, role/entitlement domain rules, and an isolated PostgreSQL schema. Authentication, payment-provider webhook verification, project CRUD, and worker-driven asset cleanup are subsequent slices; they must not be simulated with localStorage or trusted client claims.
