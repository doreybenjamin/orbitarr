-- Orbitarr Phase 1 schema. Apply on a dedicated Orbitarr Supabase project only.

CREATE TYPE "public"."arr_type" AS ENUM('radarr', 'sonarr');
CREATE TYPE "public"."credit_type" AS ENUM('cast', 'crew');
CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');
CREATE TYPE "public"."job_type" AS ENUM('sync_talent', 'sync_media', 'sync_radarr', 'sync_sonarr', 'discover_projects', 'calculate_recommendations', 'apply_follow_preferences', 'add_to_radarr', 'add_to_sonarr');
CREATE TYPE "public"."media_type" AS ENUM('movie', 'series');
CREATE TYPE "public"."talent_role_type" AS ENUM('actor', 'director', 'cinematographer', 'writer', 'producer', 'composer', 'editor', 'creator', 'crew');

CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "api_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"request_count" bigint DEFAULT 0 NOT NULL,
	"rate_limited_count" bigint DEFAULT 0 NOT NULL,
	"last_request_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "arr_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "arr_type" NOT NULL,
	"name" text NOT NULL,
	"base_url" text NOT NULL,
	"encrypted_api_key" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"default_root_folder_path" text,
	"last_tested_at" timestamp with time zone,
	"last_test_ok" boolean,
	"last_test_error" text,
	"version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "arr_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" uuid NOT NULL,
	"arr_instance_id" uuid NOT NULL,
	"external_id" integer NOT NULL,
	"quality_profile_id" uuid,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"monitored" boolean DEFAULT true NOT NULL,
	"status" text,
	"has_file" boolean DEFAULT false NOT NULL,
	"quality_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone
);

CREATE TABLE "arr_quality_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"arr_instance_id" uuid NOT NULL,
	"external_id" integer NOT NULL,
	"name" text NOT NULL,
	"type" "arr_type" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "arr_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"arr_instance_id" uuid NOT NULL,
	"external_id" integer NOT NULL,
	"label" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "media_type" NOT NULL,
	"tmdb_id" integer NOT NULL,
	"imdb_id" text,
	"tvdb_id" integer,
	"title" text NOT NULL,
	"original_title" text,
	"overview" text,
	"poster_path" text,
	"backdrop_path" text,
	"release_date" text,
	"first_air_date" text,
	"status" text,
	"runtime" integer,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "media_credits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" uuid NOT NULL,
	"talent_id" uuid NOT NULL,
	"credit_type" "credit_type" NOT NULL,
	"department" text,
	"job" text,
	"character" text,
	"order" integer
);

CREATE TABLE "sync_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_type" "job_type" NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"scheduled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "talent_follows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"talent_id" uuid NOT NULL,
	"follow_movies" boolean DEFAULT true NOT NULL,
	"follow_series" boolean DEFAULT true NOT NULL,
	"automation_enabled" boolean DEFAULT true NOT NULL,
	"recommended_movie_quality_profile_id" uuid,
	"recommended_series_quality_profile_id" uuid,
	"selected_movie_quality_profile_id" uuid,
	"selected_series_quality_profile_id" uuid,
	"recommended_movie_tag_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recommended_series_tag_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"selected_movie_tag_ids" jsonb,
	"selected_series_tag_ids" jsonb,
	"recommendation_counts" jsonb,
	"recommendation_is_tie_movie" boolean DEFAULT false NOT NULL,
	"recommendation_is_tie_series" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "talent_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"talent_id" uuid NOT NULL,
	"role_type" "talent_role_type" NOT NULL
);

CREATE TABLE "talents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"name" text NOT NULL,
	"biography" text,
	"profile_path" text,
	"known_for_department" text,
	"birthday" text,
	"deathday" text,
	"place_of_birth" text,
	"last_synced_at" timestamp with time zone,
	"next_sync_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "arr_media" ADD CONSTRAINT "arr_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "arr_media" ADD CONSTRAINT "arr_media_arr_instance_id_arr_instances_id_fk" FOREIGN KEY ("arr_instance_id") REFERENCES "public"."arr_instances"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "arr_media" ADD CONSTRAINT "arr_media_quality_profile_id_arr_quality_profiles_id_fk" FOREIGN KEY ("quality_profile_id") REFERENCES "public"."arr_quality_profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arr_quality_profiles" ADD CONSTRAINT "arr_quality_profiles_arr_instance_id_arr_instances_id_fk" FOREIGN KEY ("arr_instance_id") REFERENCES "public"."arr_instances"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "arr_tags" ADD CONSTRAINT "arr_tags_arr_instance_id_arr_instances_id_fk" FOREIGN KEY ("arr_instance_id") REFERENCES "public"."arr_instances"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "media_credits" ADD CONSTRAINT "media_credits_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "media_credits" ADD CONSTRAINT "media_credits_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "talent_follows" ADD CONSTRAINT "talent_follows_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "talent_roles" ADD CONSTRAINT "talent_roles_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX "activity_events_created_at_idx" ON "activity_events" USING btree ("created_at");
CREATE UNIQUE INDEX "arr_instances_type_idx" ON "arr_instances" USING btree ("type");
CREATE UNIQUE INDEX "arr_media_instance_external_idx" ON "arr_media" USING btree ("arr_instance_id","external_id");
CREATE UNIQUE INDEX "arr_media_media_instance_idx" ON "arr_media" USING btree ("media_id","arr_instance_id");
CREATE UNIQUE INDEX "arr_quality_profiles_instance_external_idx" ON "arr_quality_profiles" USING btree ("arr_instance_id","external_id");
CREATE UNIQUE INDEX "arr_tags_instance_external_idx" ON "arr_tags" USING btree ("arr_instance_id","external_id");
CREATE UNIQUE INDEX "media_type_tmdb_id_idx" ON "media" USING btree ("type","tmdb_id");
CREATE INDEX "media_credits_talent_id_idx" ON "media_credits" USING btree ("talent_id");
CREATE INDEX "media_credits_media_id_idx" ON "media_credits" USING btree ("media_id");
CREATE INDEX "sync_jobs_status_scheduled_idx" ON "sync_jobs" USING btree ("status","scheduled_at");
CREATE UNIQUE INDEX "talent_follows_talent_id_idx" ON "talent_follows" USING btree ("talent_id");
CREATE UNIQUE INDEX "talent_roles_talent_role_idx" ON "talent_roles" USING btree ("talent_id","role_type");
CREATE UNIQUE INDEX "talents_tmdb_id_idx" ON "talents" USING btree ("tmdb_id");
CREATE INDEX "talents_next_sync_at_idx" ON "talents" USING btree ("next_sync_at");

-- Server uses the direct Postgres connection (bypasses RLS).
-- anon/authenticated must not read Orbitarr tables via the publishable key.
ALTER TABLE "activity_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_metrics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "arr_instances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "arr_media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "arr_quality_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "arr_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_credits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sync_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "talent_follows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "talent_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "talents" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "activity_events", "api_metrics", "arr_instances", "arr_media", "arr_quality_profiles", "arr_tags", "media", "media_credits", "sync_jobs", "talent_follows", "talent_roles", "talents" FROM anon, authenticated;
