ALTER TABLE "workspaces" ADD COLUMN "personal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_personal" ON "workspaces" ("owner_id") WHERE "personal";
