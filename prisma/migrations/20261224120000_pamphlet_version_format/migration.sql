-- ADR-0023 (P93.4): content format per pamphlet version; existing rows stay markdown.
ALTER TABLE "PamphletVersion" ADD COLUMN "format" TEXT NOT NULL DEFAULT 'markdown';
