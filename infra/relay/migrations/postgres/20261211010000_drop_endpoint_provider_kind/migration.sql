-- Every environment is reached over its own public origin; a link carries no
-- endpoint provider kind.
ALTER TABLE "relay_environment_links" DROP COLUMN "endpoint_provider_kind";
