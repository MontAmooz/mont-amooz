-- P56/F4 follow-up: sessionVersion on User. Tokens embed the version at
-- issue; any bump (password/role change, deactivation) invalidates them.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
