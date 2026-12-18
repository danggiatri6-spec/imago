package main

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/danggiatri6-spec/imago/backend/migrations"
)

func main() {
	dsn := os.Getenv("IMAGO_DATABASE_URL")
	if dsn == "" {
		log.Fatal("IMAGO_DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatalf("create database pool: %v", err)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		log.Fatalf("connect to database: %v", err)
	}
	if err := migrations.Apply(ctx, pool); err != nil {
		log.Fatalf("apply Imago migrations: %v", err)
	}
	log.Print("Imago database migrations are up to date")
}
